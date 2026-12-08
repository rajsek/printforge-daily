/** Idea flow: propose (text only) -> owner edits -> evaluate -> owner approves -> generate. Nothing is generated before approval. */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as history from "./history.ts";
import { loadPrinted, printedPath } from "./printed.ts";
import { loadTemplates, type Template } from "./templates.ts";
import type { Config } from "./types.ts";
import type { JsonCall } from "./llm.ts";
import { stateDir } from "../api/_lib/usage.ts";

export type IdeaStatus = "proposed" | "evaluated" | "approved" | "generated" | "rejected";
export interface Evaluation {
  usefulness: { score: number; note: string };
  printability: { score: number; supports: "none" | "minimal" | "yes"; note: string };
  template_fit: { template: string | null; note: string };
  licence_risk: { level: "low" | "medium" | "high"; note: string };
  duplicates: { level: "none" | "similar" | "same"; matches: string[] };
  verdict: "go" | "revise" | "stop";
  summary: string;
  ai_used: boolean;
}
export interface Idea { id: string; created: string; source: "ai" | "owner"; status: IdeaStatus; title: string; what: string; why: string; template: string | null; evaluation?: Evaluation; approved_at?: string; result?: string }
export type JsonFn = <T>(c: JsonCall) => Promise<T>;

export const ideasDir = (root: string) => join(stateDir(root), "ideas");
const file = (root: string, id: string) => join(ideasDir(root), `${id}.json`);
export function listIdeas(root: string): Idea[] {
  const d = ideasDir(root);
  return existsSync(d) ? readdirSync(d).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(join(d, f), "utf8")) as Idea).sort((a, b) => b.created.localeCompare(a.created)) : [];
}
export const getIdea = (root: string, id: string): Idea => {
  if (!/^[a-z0-9-]+$/.test(id) || !existsSync(file(root, id))) throw new Error(`no idea '${id}'`);
  return JSON.parse(readFileSync(file(root, id), "utf8")) as Idea;
};
const save = (root: string, i: Idea) => { mkdirSync(ideasDir(root), { recursive: true }); writeFileSync(file(root, i.id), JSON.stringify(i, null, 2) + "\n"); return i; };
const newId = (now: Date) => `idea-${now.toISOString().slice(0, 19).replace(/[-:T]/g, "")}`;

const IDEA_SYSTEM = "You suggest one useful, plain, 3D-printable household or workshop item for a hobbyist with a Bambu P1S (0.4 mm nozzle). " +
  'Reply with JSON only: {"title": str, "what": str, "why": str, "template": str|null}. what = 1 to 2 plain sentences describing the object; why = 1 sentence on why it is useful. ' +
  "template = the name of the best fitting parametric template from the list, or null if none fits. No brand, team, character or product-line names. Supports are allowed, but prefer designs that print without them (soft preference).";

const describeTemplates = (ts: Map<string, Template>) => [...ts.values()].map((t) => `- ${t.name}: ${t.schema.summary}`).join("\n");

/** Step 1: the idea as text only. An owner idea is taken as written; AI is only asked when he gives none. */
export async function proposeIdea(cfg: Config, root: string, llm: JsonFn, o: { ownerText?: string; now?: Date } = {}): Promise<Idea> {
  const now = o.now ?? new Date(), ts = loadTemplates(join(root, cfg.paths.templates));
  const printed = loadPrinted(printedPath(root)).map((p) => p.title), staged = history.load(join(root, cfg.paths.history)).map((e) => e.title);
  const prompt = [`Templates available:\n${describeTemplates(ts)}`, printed.length ? `Already printed by the owner (do not repeat): ${printed.join("; ")}` : "", staged.length ? `Already staged: ${staged.join("; ")}` : "",
    o.ownerText ? `The owner wrote this idea; tidy it into the JSON fields without changing its intent: ${o.ownerText}` : "Suggest a new idea."].filter(Boolean).join("\n\n");
  const r = await llm<{ title: string; what: string; why: string; template: string | null }>({ system: IDEA_SYSTEM, prompt, models: cfg.gemini.manual_models, purpose: "idea-propose" });
  const template = r.template && ts.has(r.template) ? r.template : null;
  return save(root, { id: newId(now), created: now.toISOString(), source: o.ownerText ? "owner" : "ai", status: "proposed", title: String(r.title).slice(0, 80), what: String(r.what).slice(0, 400), why: String(r.why).slice(0, 300), template });
}

/** Owner typed the idea himself and AI is not needed or not available. */
export function ownerIdea(root: string, o: { title: string; what: string; why: string; template?: string | null; now?: Date }): Idea {
  const now = o.now ?? new Date();
  return save(root, { id: newId(now), created: now.toISOString(), source: "owner", status: "proposed", title: o.title, what: o.what, why: o.why, template: o.template ?? null });
}

export function editIdea(root: string, id: string, patch: Partial<Pick<Idea, "title" | "what" | "why" | "template">>): Idea {
  const i = getIdea(root, id);
  if (i.status === "generated" || i.status === "approved") throw new Error(`idea is ${i.status}, it can no longer be edited`);
  const next: Idea = { ...i, ...patch, status: "proposed", evaluation: undefined }; // any edit voids an earlier evaluation
  return save(root, next);
}

const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !["for", "the", "and", "with", "holder", "organizer"].includes(w)));
export const similarity = (a: string, b: string) => { const A = words(a), B = words(b); const inter = [...A].filter((x) => B.has(x)).length; return inter / Math.max(1, Math.min(A.size, B.size)); };

export function duplicateCheck(cfg: Config, root: string, idea: Pick<Idea, "title">): Evaluation["duplicates"] {
  const known = [...loadPrinted(printedPath(root)).map((p) => p.title), ...history.load(join(root, cfg.paths.history)).map((e) => e.title)];
  const scored = known.map((t) => ({ t, s: similarity(idea.title, t) })).filter((x) => x.s >= 0.6).sort((a, b) => b.s - a.s);
  return { level: scored.some((x) => x.s >= 0.99) ? "same" : scored.length ? "similar" : "none", matches: scored.slice(0, 3).map((x) => x.t) };
}

const COPY_WORDS = ["replica", "official", "licensed", "fan art", "fanart", "knockoff", "clone of", "logo", "trademark"];
export function licenceCheck(cfg: Config, idea: Pick<Idea, "title" | "what" | "why">): Evaluation["licence_risk"] {
  const text = `${idea.title} ${idea.what} ${idea.why}`.toLowerCase();
  const hits = [...cfg.content.blocked_terms.filter((t) => new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(text)), ...COPY_WORDS.filter((w) => text.includes(w))];
  return hits.length ? { level: "high", note: `Mentions ${hits.join(", ")}: brand or copy risk. Rewrite as a generic object.` } : { level: "low", note: "No brand or copy words found (keyword check only: this does not prove the shape is original)." };
}

const EVAL_SYSTEM = "You judge a proposed 3D-printable item for a hobbyist. Reply with JSON only: " +
  '{"usefulness_score": 1-5, "usefulness_note": str, "printability_score": 1-5, "supports": "none"|"minimal"|"yes", "printability_note": str, "summary": str}. ' +
  "Be critical and short. Printability: FDM, 0.4 mm nozzle, walls at least 2 mm, overhangs under 45 degrees, bridges under 5 mm, flat face on the bed. Supports are allowed: report the level honestly, but a design that avoids them scores higher.";

/** Step 2: evaluation. Duplicate and licence checks are plain code; usefulness and printability come from the model and are marked as AI opinion. */
export async function evaluateIdea(cfg: Config, root: string, id: string, llm: JsonFn): Promise<Idea> {
  const i = getIdea(root, id);
  if (i.status === "approved" || i.status === "generated") throw new Error(`idea is already ${i.status}`);
  const ts = loadTemplates(join(root, cfg.paths.templates));
  const duplicates = duplicateCheck(cfg, root, i), licence_risk = licenceCheck(cfg, i);
  const fit = i.template && ts.has(i.template) ? { template: i.template, note: `Fits the ${i.template} template (${ts.get(i.template)!.schema.summary})` } : { template: null, note: "No existing template fits. Generating needs a new template, which is not automatic." };
  let ai: { usefulness_score: number; usefulness_note: string; printability_score: number; supports: "none" | "minimal" | "yes"; printability_note: string; summary: string } | null = null;
  try { ai = await llm({ system: EVAL_SYSTEM, prompt: `Idea: ${i.title}\nWhat: ${i.what}\nWhy: ${i.why}\nTemplate: ${fit.template ?? "none"}`, models: cfg.gemini.manual_models, purpose: "idea-evaluate", temperature: 0.2 }); } catch { ai = null; }
  const usefulness = ai ? { score: clamp(ai.usefulness_score), note: String(ai.usefulness_note) } : { score: 0, note: "AI judgement unavailable (quota or outage). Not scored." };
  const printability = ai ? { score: clamp(ai.printability_score), supports: ai.supports, note: String(ai.printability_note) } : { score: 0, supports: "minimal" as const, note: "AI judgement unavailable. Template rules and the mesh checks still apply when generating." };
  let verdict: Evaluation["verdict"] = "go";
  const why: string[] = [];
  if (licence_risk.level === "high") { verdict = "stop"; why.push("licence or copy risk"); }
  else if (duplicates.level === "same") { verdict = "stop"; why.push("same as something already made"); }
  else if (!fit.template) { verdict = "revise"; why.push("no matching template"); }
  else if (duplicates.level === "similar") { verdict = "revise"; why.push("similar to an existing model"); }
  else if (!ai) { verdict = "revise"; why.push("no AI judgement"); }
  else if (usefulness.score <= 2 || printability.score <= 2) { verdict = "revise"; why.push("weak score"); }
  const summary = verdict === "go" ? (ai?.summary ?? "Looks fine.") : `Reason: ${why.join(", ")}. ${ai?.summary ?? ""}`.trim();
  return save(root, { ...i, status: "evaluated", evaluation: { usefulness, printability, template_fit: fit, licence_risk, duplicates, verdict, summary, ai_used: !!ai } });
}
const clamp = (n: unknown) => Math.max(1, Math.min(5, Math.round(Number(n) || 1)));

/** Step 3: only an explicit approve moves an idea forward; a "stop" verdict cannot be approved. */
export function approveIdea(root: string, id: string, now = new Date()): Idea {
  const i = getIdea(root, id);
  if (i.status !== "evaluated" || !i.evaluation) throw new Error("evaluate the idea first");
  if (i.evaluation.verdict === "stop") throw new Error("the evaluation says stop; edit the idea and evaluate again");
  if (!i.template) throw new Error("no template fits this idea yet");
  return save(root, { ...i, status: "approved", approved_at: now.toISOString() });
}
export const rejectIdea = (root: string, id: string) => save(root, { ...getIdea(root, id), status: "rejected" });
export const markGenerated = (root: string, id: string, result: string) => save(root, { ...getIdea(root, id), status: "generated", result });

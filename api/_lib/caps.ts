/** Caps for button runs. Used twice: by the Vercel function before it dispatches (fast reject) and by the workflow before it spends anything (authoritative). */
import { limitsView } from "./limits.js";
import type { Config } from "../../src/types";
import { dayIn, type UsageEntry } from "./usage.js";

export interface RunStat { status: string; created_at: string }
export interface CapResult { ok: boolean; status: number; reason: string }
const OPEN = new Set(["queued", "in_progress", "waiting", "requested", "pending"]);
const ok: CapResult = { ok: true, status: 200, reason: "ok" };
const no = (status: number, reason: string): CapResult => ({ ok: false, status, reason });

/** Manual Gemini calls made today (Pacific day) on the manual models. Every HTTP call counts, including failures. */
export function manualCallsToday(cfg: Config, usage: UsageEntry[], now: Date): number {
  const tz = cfg.limits.gemini.reset_timezone, today = dayIn(now.toISOString(), tz);
  return usage.filter((u) => u.kind === "gemini" && cfg.gemini.manual_models.includes(u.model) && dayIn(u.ts, tz) === today).length;
}
export const manualCallsLeft = (cfg: Config, usage: UsageEntry[], now: Date) => Math.max(0, Math.min(cfg.gemini.manual_max_calls, cfg.buttons.manual_calls_per_day - manualCallsToday(cfg, usage, now)));

/** Usage side: free limits, scheduled-run reserve, daily manual call cap. Spends nothing. */
export function checkUsageCaps(cfg: Config, usage: UsageEntry[], now: Date, needsAi: boolean): CapResult {
  const v = limitsView(cfg, usage, now).verdict;
  if (v.light === "red") return no(429, `limits are RED: ${v.reasons.join("; ")}`);
  if (needsAi && manualCallsLeft(cfg, usage, now) <= 0) return no(429, `daily cap of ${cfg.buttons.manual_calls_per_day} manual Gemini calls is used up`);
  return ok;
}

/** Run side (only the function can see GitHub's run list): one run at a time, cooldown, dispatches per UTC day. */
export function checkRunCaps(cfg: Config, runs: RunStat[], now: Date): CapResult {
  if (runs.some((r) => OPEN.has(r.status))) return no(409, "a run is already in progress, wait for it to finish");
  const day = now.toISOString().slice(0, 10), today = runs.filter((r) => r.created_at.startsWith(day));
  if (today.length >= cfg.buttons.max_dispatches_per_day) return no(429, `daily cap of ${cfg.buttons.max_dispatches_per_day} button runs reached`);
  const last = Math.max(0, ...runs.map((r) => Date.parse(r.created_at)));
  if (now.getTime() - last < cfg.buttons.cooldown_seconds * 1000) return no(429, `wait ${cfg.buttons.cooldown_seconds} seconds between clicks`);
  return ok;
}

/** Strict input rules shared by the function and the CLI: fixed action list, id pattern, short plain text. */
export interface IdeaInput { action: string; id: string; title: string; what: string; why: string; text: string }
const clean = (s: unknown, max: number) => String(s ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
export function parseInput(cfg: Config, raw: unknown): { input?: IdeaInput; error?: string } {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const action = String(r.action ?? "");
  if (!cfg.buttons.allowed_actions.includes(action)) return { error: "unknown action" };
  const id = String(r.id ?? "");
  if (action !== "propose" && !/^idea-[0-9]{14}$/.test(id)) return { error: "bad idea id" };
  return { input: { action, id: action === "propose" ? "" : id, title: clean(r.title, 80), what: clean(r.what, 400), why: clean(r.why, 300), text: clean(r.text, 400) } };
}
export const needsAi = (action: string) => action === "propose" || action === "evaluate";

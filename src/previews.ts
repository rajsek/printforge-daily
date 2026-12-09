/** Free-form previews: AI-written models held for the owner's review. Never in the publish guide, never published, status stays "preview" until the owner approves a second time. */
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { slugify } from "./content.ts";
import { costEstimate } from "./sale.ts";
import { renderPreview } from "./render.ts";
import { summarize, supportAdvice } from "./supports.ts";
import type { FreeformResult } from "./freeform.ts";
import type { Config } from "./types.ts";

export const DISCLOSURE = "AI-written OpenSCAD, checked by code only (one solid, on the bed, walls, overhang estimate). Not slicer-tested, not printed, not reviewed by a person yet. Price, buyer and cost are estimates, not market data.";
const dayMs = 86_400_000;

export const logPath = (root: string) => join(root, "state/freeform.jsonl");
export interface AttemptRow { date: string; idea: string; ok: boolean; calls: number; attempts: number; kind?: string }
export const loadAttempts = (root: string): AttemptRow[] => existsSync(logPath(root)) ? readFileSync(logPath(root), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as AttemptRow) : [];
export const logAttempt = (root: string, r: AttemptRow) => { mkdirSync(join(root, "state"), { recursive: true }); appendFileSync(logPath(root), JSON.stringify(r) + "\n"); };

/** Daily cap on free-form attempts (an attempt is one idea, up to max_retries+1 AI calls). */
export function capCheck(root: string, cfg: Config, today: string): { ok: boolean; used: number; reason?: string } {
  const used = loadAttempts(root).filter((a) => a.date === today).length;
  return used >= cfg.freeform.daily_attempts ? { ok: false, used, reason: `daily free-form cap reached (${used} of ${cfg.freeform.daily_attempts})` } : { ok: true, used };
}

export interface PreviewMeta { title: string; description: string; kind: string; date: string; status: "preview"; ai_written: true; disclosure: string; sale: unknown; cost: unknown; supports: unknown; supports_advice: string[]; validation: unknown; files: string[] }
export const loadPreviews = (root: string, cfg: Config): { dir: string; meta: PreviewMeta }[] => {
  const base = join(root, cfg.freeform.previews_dir);
  return existsSync(base) ? readdirSync(base).filter((d) => existsSync(join(base, d, "metadata.json"))).map((d) => ({ dir: d, meta: JSON.parse(readFileSync(join(base, d, "metadata.json"), "utf8")) as PreviewMeta })) : [];
};

/** Strict variety: a kind of object already staged or previewed in the last `days` days. */
export function kindTaken(root: string, cfg: Config, kind: string, today: string): boolean {
  const k = kind.trim().toLowerCase();
  return loadPreviews(root, cfg).some((p) => p.meta.kind.toLowerCase() === k && Date.parse(today) - Date.parse(p.meta.date) < cfg.dedup.unique_kind_days * dayMs && Date.parse(p.meta.date) <= Date.parse(today));
}

export function writePreview(root: string, cfg: Config, today: string, r: FreeformResult): string {
  if (!r.ok || !r.stl || !r.mesh || !r.report || !r.sale) throw new Error("only a passing result can be written as a preview");
  const slug = slugify(r.title), out = join(root, cfg.freeform.previews_dir, `${today}-${slug}`);
  mkdirSync(out, { recursive: true });
  const stlName = `${slug}.stl`, scadName = `${slug}.scad`;
  writeFileSync(join(out, stlName), r.stl); writeFileSync(join(out, scadName), `// ${DISCLOSURE}\n${r.scad}\n`);
  writeFileSync(join(out, "preview.png"), renderPreview({ model: r.mesh }, r.title));
  const sup = summarize(r.report.stats), cost = costEstimate(r.mesh, r.sale, cfg);
  const meta: PreviewMeta = {
    title: r.title, description: r.description, kind: r.sale.kind, date: today, status: "preview", ai_written: true, disclosure: DISCLOSURE,
    sale: { ...r.sale, source: "AI opinion, not market data" }, cost, supports: sup, supports_advice: supportAdvice(sup, cfg, false),
    validation: { stats: r.report.stats, warnings: r.report.warnings, ai_attempts: r.attempts, ai_calls: r.calls, earlier_failures: r.failures }, files: [stlName, scadName, "preview.png"],
  };
  writeFileSync(join(out, "metadata.json"), JSON.stringify(meta, null, 2));
  return out;
}

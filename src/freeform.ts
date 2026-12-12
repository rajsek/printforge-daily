/** Free-form generate: the AI writes OpenSCAD from the owner's idea, we compile it (killable worker, hard timeout), check it, and retry with the error.
 *  Output is a PREVIEW only. Nothing here publishes or marks anything approved. Every number from the checks is an estimate, not a slicer result. */
import { Worker } from "node:worker_threads";
import { fileURLToPath } from "node:url";
import { Budget, geminiJson } from "./llm.ts";
import { bounds, parseAsciiStl, topology, type Mesh } from "./mesh.ts";
import { validateBed, validatePart, type Report } from "./validate.ts";
import { ScadError } from "./scad.ts";
import type { Config } from "./types.ts";

export const FORBIDDEN = [/\b(include|use)\s*</, /\b(import|surface)\s*\(/, /\bimport_(stl|off|dxf|svg)\b/];
const MAX_SCAD_CHARS = 20_000;

export const FREEFORM_SYSTEM = "You write OpenSCAD for a 3D printer (Bambu Lab P1S, 0.4 mm nozzle, PLA). Reply with JSON only: " +
  "{\"title\": str (max 60 chars, generic, no brand names), \"description\": str (2 sentences, plain), \"kind\": str (2 to 3 words, the kind of object, e.g. phone stand), " +
  "\"buyer\": str (who would buy it and why, one sentence), \"price_min_inr\": int, \"price_max_inr\": int (a plausible Indian online retail price range for a printed item), \"colours\": [str] (2 to 4), \"personalisation\": str (an option like name or initial, or \"none\"), \"scad\": \"<complete OpenSCAD source>\"}. " +
  "Rules: millimetres; put the main sizes at the top as variables with comments; ONE single solid in one piece (union everything, no floating parts); " +
  "the model must sit on z=0 in its best print orientation with the largest flat face on the bed; walls at least 2 mm; keep overhangs under 45 degrees where it costs little, supports are allowed when really needed; " +
  "use only built-in OpenSCAD (cube, cylinder, sphere, hull, difference, union, rotate_extrude, linear_extrude, polygon, translate, rotate, minkowski sparingly); " +
  "no include, use, import or surface; no file access; set $fn at most 64; keep it fast to render (no minkowski on big meshes); " +
  "the source must be valid OpenSCAD 2021.01. No brand, team, character or product-line names.";

/** Static check before compiling: cheap and blocks file access. */
export function sanitizeScad(s: string): string[] {
  const out: string[] = [];
  if (!s.trim()) out.push("the scad field is empty");
  if (s.length > MAX_SCAD_CHARS) out.push(`source is too long (${s.length} chars, max ${MAX_SCAD_CHARS})`);
  for (const f of FORBIDDEN) if (f.test(s)) out.push("include, use, import and surface are not allowed: write everything with built-in shapes");
  return out;
}

/** Compile in a worker thread; terminate it on timeout so a bad script cannot hang the run. */
export function compileScad(scad: string, timeoutMs: number): Promise<{ stl: string; warnings: number }> {
  return new Promise((resolve, reject) => {
    const w = new Worker(fileURLToPath(new URL("./scad-worker.mjs", import.meta.url)), { workerData: { scad } });
    const timer = setTimeout(() => { void w.terminate(); reject(new ScadError(`openscad timed out after ${Math.round(timeoutMs / 1000)} s: make the model simpler (fewer details, lower $fn, no minkowski)`)); }, timeoutMs);
    w.once("message", (m: { stl?: string; error?: string; errs?: string[] }) => {
      clearTimeout(timer); void w.terminate();
      const errs = (m.errs ?? []).filter((l) => /ERROR|WARNING/.test(l));
      if (m.error || !m.stl || !m.stl.includes("facet")) reject(new ScadError(`openscad failed: ${(errs.filter((l) => /ERROR/.test(l)).slice(-3).join(" | ") || m.error || "no geometry").slice(0, 300)}`));
      else resolve({ stl: m.stl, warnings: errs.filter((l) => /WARNING/.test(l)).length });
    });
    w.once("error", (e) => { clearTimeout(timer); reject(new ScadError(`openscad crashed: ${e.message.slice(0, 200)}`)); });
  });
}

export interface Sale { kind: string; buyer: string; price_min_inr: number; price_max_inr: number; colours: string[]; personalisation: string }
export interface FreeformResult {
  ok: boolean; sale?: Sale; attempts: number; calls: number; title: string; description: string; scad: string; stl?: string; mesh?: Mesh; report?: Report;
  failures: string[]; supports_estimate?: string; ai_written: true;
}

/** Checks that decide whether an AI-written shape is acceptable. Returns problems (empty = pass). */
export function checkFreeform(mesh: Mesh, cfg: Config, rep: Report): string[] {
  const probs: string[] = [];
  const topo = topology(mesh), b = bounds(mesh);
  if (topo.bodies > 1) probs.push(`the model has ${topo.bodies} separate bodies; it must be one connected solid (union all parts so they overlap)`);
  if (Math.abs(b.min[2]) > 0.3) probs.push(`the lowest point is at z=${b.min[2].toFixed(1)} mm; it must sit on z=0`);
  validatePart("freeform", mesh, true, cfg, rep, false);
  if (!rep.errors.length) validateBed({ freeform: mesh }, cfg, rep);
  probs.push(...rep.errors);
  return probs;
}

export interface FreeformOptions { cfg: Config; idea: string; budget: Budget; env?: NodeJS.ProcessEnv; models: string[]; maxRetries: number; log?: (s: string) => void; fetchImpl?: typeof fetch }

export async function generateFreeform(o: FreeformOptions): Promise<FreeformResult> {
  const log = o.log ?? (() => {}), res: FreeformResult = { ok: false, attempts: 0, calls: 0, title: "", description: "", scad: "", failures: [], ai_written: true };
  let feedback = "";
  for (let a = 1; a <= o.maxRetries + 1; a++) {
    res.attempts = a;
    const prompt = `Idea from the owner: ${o.idea}` + (feedback ? `\n\nYour previous attempt failed. Fix exactly this and return the full corrected JSON:\n${feedback}` : "");
    let r: { title?: string; description?: string; scad?: string; kind?: string; buyer?: string; price_min_inr?: number; price_max_inr?: number; colours?: string[]; personalisation?: string };
    try { res.calls++; r = await geminiJson(o.cfg, o.budget, { system: FREEFORM_SYSTEM, prompt, models: o.models, purpose: "freeform-code", temperature: a === 1 ? 0.4 : 0.2 }, o.env, o.fetchImpl); }
    catch (e) { res.failures.push(`attempt ${a}: AI unavailable (${(e as Error).message.slice(0, 120)})`); log(res.failures.at(-1)!); return res; }
    const scad = String(r.scad ?? ""); res.scad = scad; res.title = String(r.title ?? "").slice(0, 80); res.description = String(r.description ?? "");
    res.sale = { kind: String(r.kind ?? "").toLowerCase().slice(0, 40), buyer: String(r.buyer ?? "").slice(0, 200), price_min_inr: Math.round(Number(r.price_min_inr) || 0), price_max_inr: Math.round(Number(r.price_max_inr) || 0), colours: (Array.isArray(r.colours) ? r.colours : []).slice(0, 4).map((c) => String(c).slice(0, 20)), personalisation: String(r.personalisation ?? "none").slice(0, 80) };
    let probs = sanitizeScad(scad);
    let stl: string | undefined, mesh: Mesh | undefined; const rep: Report = { errors: [], warnings: [], stats: {} };
    if (!probs.length) {
      try {
        stl = (await compileScad(scad, o.cfg.openscad.timeout_seconds * 1000)).stl; mesh = parseAsciiStl(stl);
        probs = checkFreeform(mesh, o.cfg, rep);
      } catch (e) { probs = [(e as Error).message]; }
    }
    if (!probs.length && stl && mesh) { Object.assign(res, { ok: true, stl, mesh, report: rep }); return res; }
    feedback = probs.join("\n").slice(0, 700); res.failures.push(`attempt ${a}: ${feedback.replace(/\n/g, " | ")}`.slice(0, 400)); log(res.failures.at(-1)!);
  }
  return res;
}

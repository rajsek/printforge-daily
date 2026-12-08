/** Code test: a model writes raw OpenSCAD for fixed ideas; we compile it and score it with our validators. Free calls, no retries inside geminiJson. */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createOpenSCAD } from "openscad-wasm-prebuilt";
import { loadConfig } from "./config.ts";
import { Budget, geminiJson } from "./llm.ts";
import { bounds, parseAsciiStl, topology } from "./mesh.ts";
import { renderPreview } from "./render.ts";
import { validatePart, type Report } from "./validate.ts";

const IDEAS: Record<string, string> = {
  phone_stand: "A one-piece desk phone stand that holds a phone at 60 degrees from the table. Slot for a phone up to 12 mm thick, 80 mm wide base, lip at the bottom so the phone does not slide, cable gap at the bottom. Flat base on the table.",
  gear_knob: "A parametric gear-style knob: 40 mm diameter, 20 mm tall, 8 rounded teeth around the rim like a gear, 6 mm D-shaft hole (round with one flat side) from the bottom, 12 mm deep. Prints flat on its widest face.",
};
const SYSTEM = "You write OpenSCAD for a 3D printer (Bambu P1S, 0.4 mm nozzle, PLA). Reply with JSON only: {\"scad\": \"<complete OpenSCAD source>\"}. " +
  "Rules: millimetres; top-level parameters as variables with comments; one single solid; the model must sit on z=0 in its print orientation and print WITHOUT supports (no overhang steeper than 45 degrees, no bridges over 5 mm); minimum wall 1.2 mm; no include/use/import, no libraries; $fn at most 96; it must render with OpenSCAD 2021.01.";
const [model, outDir = "/downloads/codetest"] = [process.argv[2], process.argv[3]];
mkdirSync(outDir, { recursive: true });
const resFile = `${outDir}/results.jsonl`;
const done = new Set(existsSync(resFile) ? readFileSync(resFile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((r) => r.model === model && (r.compiled !== undefined || (r.failed && r.attempts >= 2))).map((r) => r.idea) : []);
const cfg0 = loadConfig(), cfg = { ...cfg0, gemini: { ...cfg0.gemini, retries_per_model: 0, timeout_seconds: 110 } };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let first = true;
for (const [idea, text] of Object.entries(IDEAS)) {
  if (process.argv[4] && process.argv[4] !== idea) continue;
  if (done.has(idea)) continue;
  const row: Record<string, unknown> = { model, idea, attempts: 0 };
  for (let a = 1; a <= 2; a++) {
    if (!first) await sleep(15000); first = false;
    row.attempts = a; let status = 0; const t0 = Date.now();
    try {
      const r = await geminiJson<{ scad?: string }>(cfg, new Budget(1, (e) => { status = e.status; }), { system: SYSTEM, prompt: `Idea: ${text}`, models: [model], purpose: "code-test", temperature: 0.4 });
      row.secs = +((Date.now() - t0) / 1000).toFixed(1); row.http = status;
      const scad = String(r.scad ?? ""); row.scad_lines = scad.split("\n").length; const base = `${outDir}/${model}-${idea}`;
      writeFileSync(`${base}.scad`, scad);
      const errs: string[] = [];
      try {
        const o = await createOpenSCAD({ print: () => {}, printErr: (s: string) => errs.push(s) });
        const stl = await Promise.race([o.renderToStl(scad), sleep(90000).then(() => { throw new Error("timeout 90s"); })]);
        if (!stl || !stl.includes("facet")) throw new Error("no geometry");
        row.compiled = true; row.warn_lines = errs.filter((l) => /WARNING/.test(l)).length;
        const m = parseAsciiStl(stl), rep: Report = { errors: [], warnings: [], stats: {} };
        validatePart(idea, m, true, cfg, rep, true);
        const tp = topology(m), b = bounds(m);
        row.watertight = tp.watertight; row.bodies = tp.bodies; row.extents = b.max.map((x, i) => +(x - b.min[i]).toFixed(1)); row.z_min = +b.min[2].toFixed(2);
        row.validator_errors = rep.errors; row.warnings = rep.warnings; row.overhang = (rep.stats[idea] as Record<string, unknown>)?.overhang_fraction;
        writeFileSync(`${base}.png`, renderPreview({ [idea]: m }, `${model} ${idea}`));
      } catch (e) { row.compiled = false; row.compile_err = ((e as Error).message + " " + errs.filter((l) => /ERROR/.test(l)).slice(-2).join(" | ")).slice(0, 220); }
      break;
    } catch (e) { row.http = status; row.failed = (e as Error).message.slice(0, 120); }
  }
  if (row.failed && row.compiled === undefined) row.compiled = undefined;
  appendFileSync(resFile, JSON.stringify(row) + "\n"); console.log(JSON.stringify(row));
}

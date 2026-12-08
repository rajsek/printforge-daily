/** Reliability test for free-form generate: N fixed ideas, real Gemini calls, real compile and checks. Run by hand, never in CI. */
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { loadConfig } from "./config.ts";
import { generateFreeform } from "./freeform.ts";
import { Budget } from "./llm.ts";
import { renderPreview } from "./render.ts";

const IDEAS = [
  "A small wall hook for a coat or bag, screw-mounted, holds 2 kg",
  "A phone stand for the desk that holds a phone at 60 degrees",
  "A headphone hook that clamps on the edge of a desk",
  "A round plant pot saucer, 120 mm across, with a small rim",
  "A drawer divider tray with 6 compartments, 200 x 100 mm",
  "A filament spool holder: a base with a rod for a 200 mm spool",
  "A toothbrush holder for 4 brushes with a flat base",
  "A cable winder for earphones, flat, with two slots",
  "A pen cup, 80 mm tall, hexagonal outside",
  "A simple soap dish with drain slots and raised ribs",
];
const [models, out = "/tmp/freetest", from = "0", to = "10", retries = "3"] = [process.argv[2]?.split(","), process.argv[3], process.argv[4], process.argv[5], process.argv[6]];
if (!models) throw new Error("usage: freetest <model[,model]> [outdir] [from] [to] [retries]");
mkdirSync(out, { recursive: true });
const cfg0 = loadConfig(), cfg = { ...cfg0, gemini: { ...cfg0.gemini, retries_per_model: 1, timeout_seconds: 100 } };
for (let i = +from; i < Math.min(+to, IDEAS.length); i++) {
  const t0 = Date.now(); const statuses: number[] = [];
  const r = await generateFreeform({ cfg, idea: IDEAS[i], budget: new Budget(12, (e) => statuses.push(e.status)), models, maxRetries: +retries });
  const row = { i, idea: IDEAS[i], models, ok: r.ok, attempts: r.attempts, calls: r.calls, http: statuses, secs: +((Date.now() - t0) / 1000).toFixed(0), title: r.title, failures: r.failures, warnings: r.report?.warnings.length ?? null, supports: (r.report?.stats.freeform as { supports?: { level: string } } | undefined)?.supports?.level ?? null };
  appendFileSync(`${out}/results.jsonl`, JSON.stringify(row) + "\n"); console.log(JSON.stringify(row).slice(0, 600));
  writeFileSync(`${out}/${i}-${models[0]}.scad`, r.scad);
  if (r.ok && r.mesh) writeFileSync(`${out}/${i}-${models[0]}.png`, renderPreview({ model: r.mesh }, r.title));
}

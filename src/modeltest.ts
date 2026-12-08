/** Side-by-side model test: one proposal per model per template, scored with the real validators. Free calls only, no retries, no fallback. */
import { join } from "node:path";
import { loadConfig, ROOT } from "./config.ts";
import { checkListing } from "./content.ts";
import { Budget, SYSTEM, buildPrompt, geminiJson } from "./llm.ts";
import { parseAsciiStl } from "./mesh.ts";
import { renderPart } from "./scad.ts";
import { defaults, loadTemplates, validateParams } from "./templates.ts";
import type { Proposal } from "./types.ts";
import { validateModel } from "./validate.ts";

const models = (process.argv[2] ?? "").split(",").filter(Boolean);
const only = process.argv[3];
const cfg0 = loadConfig();
const cfg = { ...cfg0, gemini: { ...cfg0.gemini, retries_per_model: 0 } };
const ts = loadTemplates(join(ROOT, cfg.paths.templates));
const rows: Record<string, unknown>[] = [];
for (const model of models) {
  for (const [name, t] of ts) {
    if (only && only !== name) continue;
    const row: Record<string, unknown> = { model, template: name };
    const t0 = Date.now();
    let status = 0;
    try {
      const p = await geminiJson<Proposal>(cfg, new Budget(1, (e) => { status = e.status; }), { system: SYSTEM, prompt: buildPrompt(t, [], null, []), models: [model], purpose: "model-test" });
      row.secs = +((Date.now() - t0) / 1000).toFixed(1);
      row.http = status;
      const d = defaults(t);
      try {
        const params = validateParams(t, p.params ?? {});
        row.params_ok = true;
        row.changed = Object.keys(params).filter((k) => JSON.stringify(params[k]) !== JSON.stringify(d[k])).length + "/" + Object.keys(d).length;
        const bad = checkListing(p, cfg);
        row.listing_ok = bad.length === 0; if (bad.length) row.listing_issue = bad.join("; ");
        try {
          const stls: Record<string, string> = {};
          for (const part of t.schema.parts) stls[part.name] = await renderPart(t, params, part.name, 120_000);
          const rep = validateModel(t, Object.fromEntries(Object.entries(stls).map(([k, v]) => [k, parseAsciiStl(v)])), cfg);
          row.compiles = true; row.validator_errors = rep.errors; row.warnings = rep.warnings.length;
        } catch (e) { row.compiles = false; row.compile_err = (e as Error).message.slice(0, 120); }
        row.title = p.title; row.desc_len = (p.description ?? "").length; row.tags = (p.tags ?? []).length; row.params = params;
      } catch (e) { row.params_ok = false; row.param_err = (e as Error).message.slice(0, 160); row.title = p.title; }
    } catch (e) { row.secs = +((Date.now() - t0) / 1000).toFixed(1); row.http = status; row.failed = (e as Error).message.slice(0, 160); }
    rows.push(row);
    console.log(JSON.stringify(row));
  }
}

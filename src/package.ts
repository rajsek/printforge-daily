import { summarize, supportAdvice } from "./supports.ts";
/** Writes the staged bundle. Nothing is uploaded anywhere. */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { slugify } from "./content.ts";
import { CHECKLIST, publishGuide } from "./guide.ts";
import { licenceFile, resolveLicence } from "./licence.ts";
import { applyBlock, customizerBlock } from "./customizer.ts";
import type { Report } from "./validate.ts";
import type { Template } from "./templates.ts";
import type { Config, Listing, Params } from "./types.ts";

export { CHECKLIST };

export interface BundleInput {
  root: string; cfg: Config; today: string; template: Template; params: Params; listing: Listing;
  stls: Record<string, string>; preview: Buffer; report: Report;
}

export function writeBundle(i: BundleInput): string {
  const slug = slugify(i.listing.title);
  const out = join(i.root, i.cfg.paths.staged, `${i.today}-${slug}`);
  mkdirSync(out, { recursive: true });
  const files = Object.entries(i.stls).map(([part, text]) => { const f = `${slug}-${part}.stl`; writeFileSync(join(out, f), text); return f; });
  // Customizable models ship an OpenSCAD file that opens on exactly this model (MakerWorld turns it into a Customize button).
  // STL-only models keep their source private: no .scad in the bundle.
  if (i.template.schema.customizable) writeFileSync(join(out, `${slug}.scad`), applyBlock(i.template.scadSource, customizerBlock(i.template.schema, i.params)));
  if (i.template.schema.presets?.length) writeFileSync(join(out, "presets.json"), JSON.stringify(i.template.schema.presets, null, 2));
  writeFileSync(join(out, "preview.png"), i.preview);
  const pr = i.template.schema.print;
  const lic = resolveLicence(i.cfg, i.template.name);
  const supStat = summarize(i.report.stats);
  const supAdvice = supportAdvice(supStat, i.cfg, !pr.supports);
  const meta = {
    title: i.listing.title, description: i.listing.description, tags: i.listing.tags, template: i.template.name, params: i.params,
    date: i.today, customizable: i.template.schema.customizable, presets: (i.template.schema.presets ?? []).map((p) => p.name), licence: lic.id, licence_name: lic.option.name, ai_assisted: i.cfg.content.disclose_ai,
    parts: i.template.schema.parts.filter((p) => p.name in i.stls).map((p) => ({ file: `${slug}-${p.name}.stl`, colour_hint: p.colour_hint ?? "" })),
    print: pr, supports: supStat, supports_advice: supAdvice, validation: { stats: i.report.stats, warnings: i.report.warnings }, upload_checklist: CHECKLIST,
  };
  writeFileSync(join(out, "metadata.json"), JSON.stringify(meta, null, 2));
  const readme = [
    `# ${i.listing.title}`, "", i.listing.description, "",
    "## Print settings (suggested, not yet print-tested)",
    `- Layer height: ${pr.layer_height} mm`, `- Infill: ${pr.infill_percent}%`, `- Walls: ${pr.walls}`, `- Supports (estimate): ${supStat?.level ?? "unknown"}`, `- Notes: ${pr.notes}`, "",
    "## Files", ...files.map((f) => `- ${f}`), "", "## Parameters", Object.entries(i.params).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join(", "), "",
    "## Checks run by the pipeline", ...Object.entries(i.report.stats).map(([k, v]) => `- ${k}: ${JSON.stringify(v)}`), ...i.report.warnings.map((w) => `- warning: ${w}`), "",
    `Licence: ${lic.option.name}. ${lic.option.summary} Original parametric template, parameters chosen with AI assistance.`, "",
    "## Before you upload", ...CHECKLIST.map((c) => `- [ ] ${c}`), "",
  ];
  writeFileSync(join(out, "README.md"), readme.join("\n"));
  writeFileSync(join(out, "LICENSE.txt"), licenceFile(i.cfg, lic, i.today.slice(0, 4)));
  writeFileSync(join(out, "publish.md"), publishGuide(i.cfg, meta, lic));
  return out;
}

/** Writes the staged bundle. Nothing is uploaded anywhere. */
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { slugify } from "./content.ts";
import type { Report } from "./validate.ts";
import type { Template } from "./templates.ts";
import type { Config, Listing, Params } from "./types.ts";

export const CHECKLIST = [
  "Print it on your own printer and check it fits and works",
  "Take at least 3 real photos from different angles (MakerWorld requires them; the preview image is not a photo)",
  "Tag it as AI-assisted / AIGC on MakerWorld and Printables",
  "Check the title, tags and description match what you printed",
  "Slice in Bambu Studio and upload the .3mf as the print profile",
  "Upload by hand (there is no upload API and bots are not allowed)",
];

export interface BundleInput {
  root: string; cfg: Config; today: string; template: Template; params: Params; listing: Listing;
  stls: Record<string, string>; preview: Buffer; report: Report;
}

export function writeBundle(i: BundleInput): string {
  const slug = slugify(i.listing.title);
  const out = join(i.root, i.cfg.paths.staged, `${i.today}-${slug}`);
  mkdirSync(out, { recursive: true });
  const files = Object.entries(i.stls).map(([part, text]) => { const f = `${slug}-${part}.stl`; writeFileSync(join(out, f), text); return f; });
  copyFileSync(i.template.scadPath, join(out, `${slug}.scad`));
  writeFileSync(join(out, "preview.png"), i.preview);
  const pr = i.template.schema.print;
  const meta = {
    title: i.listing.title, description: i.listing.description, tags: i.listing.tags, template: i.template.name, params: i.params,
    date: i.today, licence: i.cfg.content.licence, ai_assisted: i.cfg.content.disclose_ai,
    parts: i.template.schema.parts.filter((p) => p.name in i.stls).map((p) => ({ file: `${slug}-${p.name}.stl`, colour_hint: p.colour_hint ?? "" })),
    print: pr, validation: { stats: i.report.stats, warnings: i.report.warnings }, upload_checklist: CHECKLIST,
  };
  writeFileSync(join(out, "metadata.json"), JSON.stringify(meta, null, 2));
  const readme = [
    `# ${i.listing.title}`, "", i.listing.description, "",
    "## Print settings (suggested, not yet print-tested)",
    `- Layer height: ${pr.layer_height} mm`, `- Infill: ${pr.infill_percent}%`, `- Walls: ${pr.walls}`, `- Supports: ${pr.supports ? "yes" : "no"}`, `- Notes: ${pr.notes}`, "",
    "## Files", ...files.map((f) => `- ${f}`), "", "## Parameters", Object.entries(i.params).map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join(", "), "",
    "## Checks run by the pipeline", ...Object.entries(i.report.stats).map(([k, v]) => `- ${k}: ${JSON.stringify(v)}`), ...i.report.warnings.map((w) => `- warning: ${w}`), "",
    `Licence: ${i.cfg.content.licence}. Original parametric template, parameters chosen with AI assistance.`, "",
    "## Before you upload", ...CHECKLIST.map((c) => `- [ ] ${c}`), "",
  ];
  writeFileSync(join(out, "README.md"), readme.join("\n"));
  return out;
}

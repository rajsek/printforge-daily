/** Builds publish.md: everything needed to fill the upload form by hand. Nothing is sent anywhere. */
import type { Config } from "./types.ts";
import type { Resolved } from "./licence.ts";

export const CHECKLIST = [
  "Print it on your own printer and check it fits and works",
  "Take at least 3 real photos from different angles (MakerWorld requires them; the preview image is not a photo)",
  "Tag it as AI-assisted / AIGC on MakerWorld and Printables",
  "Check the title, tags and description match what you printed",
  "Slice in Bambu Studio and upload the .3mf as the print profile",
  "Upload by hand (there is no upload API and bots are not allowed)",
];

export interface GuideMeta {
  title: string; description: string; tags: string[]; template: string; date: string; ai_assisted: boolean;
  parts: { file: string; colour_hint: string }[];
  print: { layer_height: number; infill_percent: number; walls: number; supports: boolean; notes: string };
}

export const AI_DISCLOSURE = "AI-assisted: the parameters and listing text were chosen with AI help. The design is an original parametric OpenSCAD template, checked by software but not yet print-tested.";

export function publishGuide(cfg: Config, m: GuideMeta, lic: Resolved): string {
  const cat = cfg.publish.categories[m.template] ?? "Pick the closest category on the form";
  const mw = cfg.publish.makerworld_upload_url, pr = cfg.publish.printables_upload_url;
  const fb = lic.fallback ? `If that option is not in the dropdown, pick ${lic.fallback.option.name}. Note: ${lic.fallback.option.summary}` : "No fallback configured.";
  return [
    `# Publish guide: ${m.title}`, "",
    "Staged only. Nothing has been uploaded. Print it first: both sites need real photos.", "",
    "## Image", "- Cover image file: preview.png (a rendered picture, not a photo).",
    "- MakerWorld needs at least 3 real print photos from different angles. Use preview.png only as an extra model picture.", "",
    "## Title", m.title, "",
    "## Description (paste as is)", m.description, "",
    "## Tags", m.tags.join(", "), "",
    "## Category (suggestion)", cat, "",
    "## Licence to tick", `- Pick: ${lic.option.name}`, `- Meaning: ${lic.option.summary}`, `- ${fb}`,
    "- Check the dropdown on the live form; the choices were not verified from the upload screen.", "",
    "## AI disclosure", AI_DISCLOSURE, m.ai_assisted ? "Tick the AI-assisted / AIGC option on the form." : "", "",
    "## Print settings to quote", `- Layer height ${m.print.layer_height} mm, infill ${m.print.infill_percent}%, ${m.print.walls} walls, supports ${m.print.supports ? "yes" : "no"}`,
    `- ${m.print.notes}`, ...m.parts.map((p) => `- Part ${p.file}${p.colour_hint ? ` (${p.colour_hint})` : ""}`), "",
    "## MakerWorld (website only, manual)", `- Go to ${mw}, log in, then use Upload in the top menu.`,
    "- Upload type: Original.", "- Add the 3 real photos as covers, then the STL files and your sliced .3mf print profile.",
    "- Fill title, category, licence, description, tags, then publish.", "",
    "## Printables (website, manual)", `- Go to ${pr}, log in, then use the upload / new model button.`, "- Add photos, the STL files, then title, description, tags, licence and the AI-assisted tag.", "",
    "## Checklist", ...CHECKLIST.map((c) => `- [ ] ${c}`), "",
  ].join("\n");
}

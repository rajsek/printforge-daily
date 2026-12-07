/** Re-renders an already staged model with the current templates, keeping its listing text and parameters. */
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { parseAsciiStl } from "./mesh.ts";
import { writeBundle } from "./package.ts";
import { renderPreview } from "./render.ts";
import { renderPart } from "./scad.ts";
import { loadTemplates, validateParams } from "./templates.ts";
import type { Config } from "./types.ts";
import { validateModel } from "./validate.ts";

export async function rebuild(root: string, cfg: Config, folder: string): Promise<string> {
  const dir = join(root, cfg.paths.staged, folder);
  const meta = JSON.parse(readFileSync(join(dir, "metadata.json"), "utf8"));
  const t = loadTemplates(join(root, cfg.paths.templates)).get(meta.template);
  if (!t) throw new Error(`unknown template ${meta.template}`);
  const params = validateParams(t, meta.params);
  const stls: Record<string, string> = {};
  for (const p of t.schema.parts) stls[p.name] = await renderPart(t, params, p.name, cfg.openscad.timeout_seconds * 1000);
  const meshes = Object.fromEntries(Object.entries(stls).map(([k, v]) => [k, parseAsciiStl(v)]));
  const report = validateModel(t, meshes, cfg);
  if (report.errors.length) throw new Error(report.errors.join("; "));
  rmSync(dir, { recursive: true, force: true });
  return writeBundle({ root, cfg, today: meta.date, template: t, params, listing: { title: meta.title, description: meta.description, tags: meta.tags }, stls, preview: renderPreview(meshes, meta.title), report });
}

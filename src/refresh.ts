/** Re-applies the current licence config and publish guide to bundles that are already staged. */
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { publishGuide, type GuideMeta } from "./guide.ts";
import { licenceFile, resolveLicence } from "./licence.ts";
import type { Config } from "./types.ts";

export function listBundles(root: string, cfg: Config): string[] {
  const dir = join(root, cfg.paths.staged);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((d) => existsSync(join(dir, d, "metadata.json"))).sort();
}

export function refreshBundle(root: string, cfg: Config, slugDir: string): { changed: boolean; licence: string } {
  const dir = join(root, cfg.paths.staged, slugDir);
  const mp = join(dir, "metadata.json");
  const meta = JSON.parse(readFileSync(mp, "utf8"));
  const before = JSON.stringify(meta);
  const lic = resolveLicence(cfg, meta.template, meta.licence);
  meta.licence = lic.id; meta.licence_name = lic.option.name;
  writeFileSync(mp, JSON.stringify(meta, null, 2));
  const rp = join(dir, "README.md");
  if (existsSync(rp)) {
    const r = readFileSync(rp, "utf8").replace(/^Licence: .*$/m, `Licence: ${lic.option.name}. ${lic.option.summary} Original parametric template, parameters chosen with AI assistance.`);
    writeFileSync(rp, r);
  }
  writeFileSync(join(dir, "LICENSE.txt"), licenceFile(cfg, lic, String(meta.date).slice(0, 4)));
  writeFileSync(join(dir, "publish.md"), publishGuide(cfg, meta as GuideMeta, lic));
  return { changed: before !== JSON.stringify(meta), licence: lic.option.name };
}

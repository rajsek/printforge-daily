import { cpSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig, ROOT } from "../src/config.ts";
import { buildGallery } from "../src/gallery.ts";
import { resolveLicence } from "../src/licence.ts";
import { refreshBundle } from "../src/refresh.ts";
import { tempRoot } from "./helpers.ts";

function setup() {
  const root = tempRoot();
  const cfg = loadConfig();
  const slug = "2026-12-07-sample";
  const dir = join(root, cfg.paths.staged, slug);
  cpSync(join(ROOT, "tests", "fixtures", "sample-bundle"), dir, { recursive: true });
  return { root, cfg, slug, dir };
}

describe("licence", () => {
  it("defaults to personal-use only and falls back to CC BY-NC-ND", () => {
    const r = resolveLicence(loadConfig(), "bit_holder");
    expect(r.id).toBe("sdfl");
    expect(r.fallback?.id).toBe("ccbyncnd");
  });
  it("replaces the legacy CC BY stamp and honours a per-template override", () => {
    const cfg = loadConfig();
    expect(resolveLicence(cfg, "bit_holder", "CC BY 4.0").id).toBe("sdfl");
    cfg.content.licence.by_template.cable_clip = "allrights";
    expect(resolveLicence(cfg, "cable_clip").id).toBe("allrights");
  });
  it("rejects an unknown id", () => {
    const cfg = loadConfig(); cfg.content.licence.default = "nope";
    expect(() => resolveLicence(cfg, "x")).toThrow(/unknown licence/);
  });
});

describe("refresh and gallery", () => {
  it("rewrites the licence, writes LICENSE.txt and publish.md", () => {
    const { root, cfg, slug, dir } = setup();
    const r = refreshBundle(root, cfg, slug);
    expect(r.changed).toBe(true);
    expect(JSON.parse(readFileSync(join(dir, "metadata.json"), "utf8")).licence).toBe("sdfl");
    expect(readFileSync(join(dir, "README.md"), "utf8")).not.toContain("CC BY 4.0");
    expect(readFileSync(join(dir, "LICENSE.txt"), "utf8")).toContain("personal, non-commercial use");
    const g = readFileSync(join(dir, "publish.md"), "utf8");
    for (const s of ["## Title", "## Description", "## Tags", "## Licence to tick", "CC BY-NC-ND", "at least 3 real print photos"]) expect(g).toContain(s);
  });
  it("builds a static gallery with escaped content, a model page and noindex", () => {
    const { root, cfg, slug, dir } = setup();
    const mp = join(dir, "metadata.json");
    const m = JSON.parse(readFileSync(mp, "utf8")); m.title = "Tray <script>alert(1)</script>"; writeFileSync(mp, JSON.stringify(m));
    refreshBundle(root, cfg, slug);
    const items = buildGallery(root, cfg);
    expect(items).toHaveLength(1);
    const html = readFileSync(join(root, cfg.paths.site, "m", slug, "index.html"), "utf8");
    expect(html).not.toContain("<script>alert");
    expect(html).toContain("noindex");
    expect(existsSync(join(root, cfg.paths.site, "m", slug, "preview.png"))).toBe(true);
    expect(existsSync(join(root, cfg.paths.site, "robots.txt"))).toBe(true);
    expect(JSON.stringify(items)).not.toContain(".stl");
  });
});

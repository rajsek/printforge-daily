/** Compatibility check: official OpenSCAD 2021.01 (what MakerWorld runs) vs the wasm build we render with,
 *  for presets and every style, on both the override path and the customizable file we ship. */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyBlock, customizerBlock } from "./customizer.ts";
import { bounds, parseAsciiStl, volume } from "./mesh.ts";
import { buildSource, renderPart } from "./scad.ts";
import { points } from "./sweep.ts";
import type { Template } from "./templates.ts";

const stats = (stl: string) => { const m = parseAsciiStl(stl), b = bounds(m); return { vol: volume(m), size: [0, 1, 2].map((i) => b.max[i] - b.min[i]) }; };

function native(bin: string, src: string): string {
  const d = mkdtempSync(join(tmpdir(), "compat-")), f = join(d, "m.scad"), o = join(d, "m.stl");
  writeFileSync(f, src);
  execFileSync(bin, ["-o", o, f], { stdio: "pipe", timeout: 120_000 });
  return readFileSync(o, "utf8");
}

export interface CompatRow { label: string; part: string; path: string; ok: boolean; detail: string }

export async function compat(t: Template, bin: string, tol = 0.001): Promise<CompatRow[]> {
  const rows: CompatRow[] = [];
  const pts = points(t, 0).filter((p) => p.label === "defaults" || p.label.startsWith("preset:") || t.schema.params.style?.options?.some((o) => p.label === `style=${o}`));
  for (const p of pts) for (const part of t.schema.parts.map((x) => x.name)) {
    const ref = stats(await renderPart(t, p.params, part));
    const customised = applyBlock(t.scadSource, customizerBlock(t.schema, p.params)) + `\npart = "${part}";\n`;
    for (const [path, src] of [["override", buildSource(t, p.params, part)], ["customizable-file", customised]] as const) {
      try {
        const n = stats(native(bin, src));
        const dv = Math.abs(n.vol - ref.vol) / Math.max(1e-9, ref.vol), ds = Math.max(...n.size.map((x, i) => Math.abs(x - ref.size[i])));
        rows.push({ label: p.label, part, path, ok: dv <= tol && ds <= 0.01, detail: `volume diff ${(dv * 100).toFixed(4)}%, bbox diff ${ds.toFixed(4)} mm` });
      } catch (e) { rows.push({ label: p.label, part, path, ok: false, detail: `native failed: ${(e as Error).message.split("\n")[0]}` }); }
    }
  }
  return rows;
}

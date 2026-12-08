/** Support analysis and slicer advice. Everything here is an ESTIMATE from face angles on the mesh, not a slicer result. */
import { bounds, faceNormalArea, nTris, triVerts, type Mesh, type Vec } from "./mesh.ts";
import type { Config } from "./types.ts";

export type SupportLevel = "none" | "minimal" | "needed";
export interface Orientation { label: string; up: Vec; overhang_area_mm2: number; overhang_fraction: number; bed_contact_mm2: number; height_mm: number }
export interface SupportsStat {
  level: SupportLevel; overhang_area_mm2: number; overhang_fraction: number; flat_fraction: number; height_mm: number; footprint_mm: [number, number];
  overhang_height_range_mm: [number, number]; best: Orientation; estimate: true;
}
const UPS: [string, Vec][] = [["as modelled (Z up)", [0, 0, 1]], ["rotated: +X face down", [-1, 0, 0]], ["rotated: -X face down", [1, 0, 0]], ["rotated: +Y face down", [0, -1, 0]], ["rotated: -Y face down", [0, 1, 0]], ["rotated: +Z face down (upside down)", [0, 0, -1]]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const r = (x: number, d = 1) => Math.round(x * 10 ** d) / 10 ** d;

function orient(m: Mesh, up: Vec, limit: number, label: string): Orientation & { flat: number; zlo: number; zhi: number } {
  let minH = Infinity, maxH = -Infinity, total = 0;
  const faces: { n: Vec; area: number; h: number }[] = [];
  for (let i = 0; i < nTris(m); i++) {
    const { n, area } = faceNormalArea(m, i), c = triVerts(m, i).reduce((s, p) => s + dot(p, up), 0) / 3;
    faces.push({ n, area, h: c }); total += area; minH = Math.min(minH, c); maxH = Math.max(maxH, c);
  }
  let over = 0, flat = 0, contact = 0, zlo = Infinity, zhi = -Infinity;
  for (const f of faces) {
    const nu = dot(f.n, up), rel = f.h - minH;
    if (nu < limit && rel > 0.2) { over += f.area; zlo = Math.min(zlo, rel); zhi = Math.max(zhi, rel); if (nu < -0.9) flat += f.area; }
    else if (nu < -0.99 && rel <= 0.2) contact += f.area;
  }
  return { label, up, overhang_area_mm2: r(over), overhang_fraction: r(over / total, 4), bed_contact_mm2: r(contact), height_mm: r(maxH - minH), flat: over ? flat / over : 0, zlo: over ? zlo : 0, zhi: over ? zhi : 0 };
}

/** Overhang analysis for the model as modelled and for the six axis-aligned orientations. */
export function supportsAnalysis(m: Mesh, cfg: Config): SupportsStat {
  const v = cfg.validation, limit = -Math.cos((v.overhang_angle_deg * Math.PI) / 180), needed = (v as { supports_needed_fraction?: number }).supports_needed_fraction ?? 0.05;
  const all = UPS.map(([l, u]) => orient(m, u, limit, l));
  const cur = all[0];
  const best = [...all].sort((a, b) => a.overhang_area_mm2 - b.overhang_area_mm2 || b.bed_contact_mm2 - a.bed_contact_mm2)[0];
  const level: SupportLevel = cur.overhang_fraction <= v.overhang_support_fraction ? "none" : cur.overhang_fraction <= needed ? "minimal" : "needed";
  const b = bounds(m), ex = [0, 1].map((k) => b.max[k] - b.min[k]).sort((a, c) => a - c) as [number, number];
  const strip = ({ flat, zlo, zhi, ...o }: Orientation & { flat: number; zlo: number; zhi: number }): Orientation => o;
  return { level, overhang_area_mm2: cur.overhang_area_mm2, overhang_fraction: cur.overhang_fraction, flat_fraction: r(cur.flat, 2), height_mm: cur.height_mm, footprint_mm: [r(ex[0]), r(ex[1])], overhang_height_range_mm: [r(cur.zlo), r(cur.zhi)], best: strip(best), estimate: true };
}

/** Worst level across the parts of a model, with the numbers of the part that drives it. */
export function summarize(stats: Record<string, unknown>): SupportsStat | null {
  const all = Object.values(stats).map((s) => (s as { supports?: SupportsStat })?.supports).filter((s): s is SupportsStat => !!s);
  if (!all.length) return null;
  const rank = { none: 0, minimal: 1, needed: 2 } as const;
  return all.sort((a, b) => rank[b.level] - rank[a.level] || b.overhang_area_mm2 - a.overhang_area_mm2)[0];
}

/** Concrete Bambu Studio settings derived from the geometry. Labelled as estimates. */
export function supportAdvice(s: SupportsStat | null, cfg: Config, templateSaysNone: boolean): string[] {
  if (!s) return ["Supports: not analysed for this model (older bundle). Check the Bambu Studio preview."];
  const tag = "Estimate from face angles on the mesh, not a slicer result: check Bambu Studio's support preview and adjust.";
  const orient = s.best.label.startsWith("as modelled") ? "Print as modelled (Z up)." : `Better orientation by overhang area: ${s.best.label} (about ${s.best.overhang_area_mm2} mm2 of overhang vs ${s.overhang_area_mm2} mm2 as modelled, estimate). Rotate it that way in the slicer if the flat face is usable.`;
  if (s.level === "none") return ["Supports: OFF. Overhang area is about " + s.overhang_area_mm2 + " mm2 (" + (s.overhang_fraction * 100).toFixed(1) + "% of the surface), under the " + (cfg.validation.overhang_support_fraction * 100) + "% limit.", orient, tag];
  const tall = s.height_mm / Math.max(1, s.footprint_mm[0]) > 2.5;
  const type = s.flat_fraction > 0.5 ? "normal (auto): the overhang is mostly flat undersides" : "tree (auto): the overhang is mostly slanted or small areas, less scarring";
  return [
    `Supports: ${s.level === "minimal" ? "ON, light" : "ON"} (${s.level}). About ${s.overhang_area_mm2} mm2 of overhang, ${(s.overhang_fraction * 100).toFixed(1)}% of the surface, between ${s.overhang_height_range_mm[0]} and ${s.overhang_height_range_mm[1]} mm above the bed.`,
    `Bambu Studio: Support > Enable support, Type: ${type}.`,
    "Threshold angle: 30 to 40 degrees (Bambu default is 30; lower makes more supports). Placement: build plate only first; switch to everywhere only if the preview shows overhang resting on the model itself.",
    "Interface: 2 top interface layers (cleaner underside); 0 if surface finish under the overhang does not matter. Top Z distance: default.",
    `Brim: ${tall ? `yes, 5 mm (tall and thin: ${s.height_mm} mm high on a ${s.footprint_mm[0]} mm footprint)` : "optional (stable footprint)"}.`,
    orient,
    ...(templateSaysNone ? [`Note: this template is meant to print without supports, so this much overhang is unexpected.`] : []),
    tag,
  ];
}

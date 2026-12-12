/** Mesh checks that do not trust the AI. Errors block a model; warnings are shown in the README. */
import type { Config } from "./types.ts";
import { bounds, castRay, faceNormalArea, nTris, sampleSurface, topology, triVerts, volume, type Mesh } from "./mesh.ts";
import type { Template } from "./templates.ts";
import { supportsAnalysis } from "./supports.ts";

export interface Report { errors: string[]; warnings: string[]; stats: Record<string, unknown> }
const r = (x: number, d = 2) => Math.round(x * 10 ** d) / 10 ** d;

/** Heuristic: shoot a ray inward from random surface points and measure distance to the far side. */
export function wallCheck(m: Mesh, minWall: number, samples: number) {
  let below = 0, hits = 0, smallest = Infinity;
  for (const { p, n } of sampleSurface(m, samples)) {
    const d = castRay(m, [p[0] - n[0] * 1e-3, p[1] - n[1] * 1e-3, p[2] - n[2] * 1e-3], [-n[0], -n[1], -n[2]]);
    if (!Number.isFinite(d)) continue;
    hits++; smallest = Math.min(smallest, d); if (d < minWall) below++;
  }
  return { fraction: hits ? below / hits : 0, smallest };
}

export function validatePart(name: string, m: Mesh, checkWall: boolean, cfg: Config, rep: Report, noSupports = false) {
  const v = cfg.validation;
  if (nTris(m) === 0) { rep.errors.push(`${name}: mesh is empty`); return; }
  const topo = topology(m), vol = volume(m), b = bounds(m);
  if (!topo.watertight) rep.errors.push(`${name}: mesh is not watertight (${topo.openEdges} open edges)`);
  if (!topo.windingConsistent) rep.errors.push(`${name}: face winding is inconsistent`);
  if (vol <= 0) rep.errors.push(`${name}: volume is not positive`);
  const stat: Record<string, unknown> = {
    faces: nTris(m), volume_mm3: r(vol, 1), bodies: topo.bodies,
    extents_mm: b.max.map((x, i) => r(x - b.min[i])),
  };
  rep.stats[name] = stat;
  if (!checkWall || !topo.watertight) return;
  const w = wallCheck(m, v.min_wall_mm, v.wall_sample_points);
  stat.thin_wall_fraction = r(w.fraction, 4); stat.smallest_wall_mm = r(w.smallest);
  if (w.fraction > v.wall_fail_fraction)
    rep.errors.push(`${name}: ${(w.fraction * 100).toFixed(2)}% of surface samples have wall under ${v.min_wall_mm} mm (smallest ${w.smallest.toFixed(2)} mm)`);
  // Support analysis (estimate). Supports are allowed: a model needing them is not a failure. Only a template that promises "no supports" fails on large overhang.
  const sup = supportsAnalysis(m, cfg);
  stat.overhang_fraction = sup.overhang_fraction; stat.supports = sup;
  if (sup.overhang_fraction > v.overhang_support_fraction) {
    const msg = `${name}: supports ${sup.level} (about ${(sup.overhang_fraction * 100).toFixed(1)}% of the surface is overhang over ${v.overhang_angle_deg} degrees, estimate, not a slicer result)`;
    if (noSupports) rep.errors.push(`${msg}, but this template is meant to print without supports`); else rep.warnings.push(msg);
  }
}

export function validateBed(meshes: Record<string, Mesh>, cfg: Config, rep: Report) {
  // Parts are separate STL files, so each part has to fit the bed on its own. The assembly size is reported
  // for information only: a bin plus a bracket can be bigger together than either print.
  const p = cfg.printer;
  const limit = [p.bed_x - 2 * p.bed_margin, p.bed_y - 2 * p.bed_margin, p.bed_z];
  const sizes: Record<string, number[]> = {};
  for (const [name, m] of Object.entries(meshes)) {
    const b = bounds(m), ext = [0, 1, 2].map((k) => r(b.max[k] - b.min[k]));
    sizes[name] = ext;
    if (ext.some((x, i) => x > limit[i])) rep.errors.push(`${name}: ${ext.map((x) => r(x, 1))} mm does not fit ${limit} mm on the ${p.name}`);
  }
  rep.stats.parts_extents_mm = sizes;
  const all = Object.values(meshes).map(bounds);
  const ext = [0, 1, 2].map((k) => r(Math.max(...all.map((b) => b.max[k])) - Math.min(...all.map((b) => b.min[k]))));
  rep.stats.assembly_extents_mm = ext;
  if (Math.min(...ext) < 5) rep.errors.push(`assembly is only ${r(Math.min(...ext), 1)} mm in one direction, too small to be useful`);
}

export function validateModel(t: Template, meshes: Record<string, Mesh>, cfg: Config): Report {
  const rep: Report = { errors: [], warnings: [], stats: {} };
  const flags = new Map(t.schema.parts.map((p) => [p.name, p.check_wall]));
  // A part may declare that it needs supports even when the rest of the model does not (a clamp, for example).
  const needsSupports = new Map(t.schema.parts.map((p) => [p.name, p.supports ?? false]));
  for (const [name, m] of Object.entries(meshes)) validatePart(name, m, flags.get(name) ?? true, cfg, rep, !t.schema.print.supports && !needsSupports.get(name));
  validateBed(meshes, cfg, rep);
  return rep;
}

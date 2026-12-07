/** Mesh checks that do not trust the AI. Errors block a model; warnings are shown in the README. */
import type { Config } from "./types.ts";
import { bounds, castRay, faceNormalArea, nTris, sampleSurface, topology, triVerts, volume, type Mesh } from "./mesh.ts";
import type { Template } from "./templates.ts";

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
  // Overhang estimate: downward-facing area that does not touch the bed.
  const limit = -Math.cos((v.overhang_angle_deg * Math.PI) / 180);
  let over = 0, total = 0;
  for (let i = 0; i < nTris(m); i++) {
    const { n, area } = faceNormalArea(m, i), zc = (triVerts(m, i).reduce((s, p) => s + p[2], 0)) / 3;
    total += area; if (n[2] < limit && zc > b.min[2] + 0.2) over += area;
  }
  stat.overhang_fraction = r(over / total, 4);
  if (over / total > v.overhang_support_fraction) {
    // A template that promises "no supports" must keep its promise: steep unsupported area is an error, otherwise only a warning.
    const msg = `${name}: about ${((over / total) * 100).toFixed(1)}% of the surface is steep overhang (over ${v.overhang_angle_deg} degrees), ${noSupports ? "but this design is meant to print without supports" : "supports may be needed"} (face-angle estimate, not a slicer result)`;
    (noSupports ? rep.errors : rep.warnings).push(msg);
  }
}

export function validateBed(meshes: Mesh[], cfg: Config, rep: Report) {
  const p = cfg.printer, bs = meshes.map(bounds);
  const ext = [0, 1, 2].map((k) => Math.max(...bs.map((b) => b.max[k])) - Math.min(...bs.map((b) => b.min[k])));
  const limit = [p.bed_x - 2 * p.bed_margin, p.bed_y - 2 * p.bed_margin, p.bed_z];
  rep.stats.assembly_extents_mm = ext.map((x) => r(x));
  if (ext.some((x, i) => x > limit[i])) rep.errors.push(`assembly ${ext.map((x) => r(x, 1))} mm does not fit ${limit} mm on the ${p.name}`);
  if (Math.min(...ext) < 5) rep.errors.push(`assembly is only ${r(Math.min(...ext), 1)} mm in one direction, too small to be useful`);
}

export function validateModel(t: Template, meshes: Record<string, Mesh>, cfg: Config): Report {
  const rep: Report = { errors: [], warnings: [], stats: {} };
  const flags = new Map(t.schema.parts.map((p) => [p.name, p.check_wall]));
  for (const [name, m] of Object.entries(meshes)) validatePart(name, m, flags.get(name) ?? true, cfg, rep, !t.schema.print.supports);
  if (!rep.errors.length) validateBed(Object.values(meshes), cfg, rep);
  return rep;
}

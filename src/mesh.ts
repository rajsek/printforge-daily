/** Small triangle-mesh toolkit: STL parsing, topology checks, volume, sampling, ray casting. */
export type Vec = [number, number, number];
export interface Mesh { tris: Float64Array } // 9 numbers per triangle

export const nTris = (m: Mesh) => m.tris.length / 9;

export function parseAsciiStl(text: string): Mesh {
  const nums: number[] = [];
  const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) nums.push(+m[1], +m[2], +m[3]);
  if (nums.length % 9 !== 0) throw new Error("STL vertex count is not a multiple of 3");
  return { tris: Float64Array.from(nums) };
}

export function triVerts(m: Mesh, i: number): [Vec, Vec, Vec] {
  const t = m.tris, o = i * 9;
  return [[t[o], t[o + 1], t[o + 2]], [t[o + 3], t[o + 4], t[o + 5]], [t[o + 6], t[o + 7], t[o + 8]]];
}
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function bounds(m: Mesh): { min: Vec; max: Vec } {
  const min: Vec = [Infinity, Infinity, Infinity], max: Vec = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < m.tris.length; i += 3) for (let k = 0; k < 3; k++) {
    min[k] = Math.min(min[k], m.tris[i + k]); max[k] = Math.max(max[k], m.tris[i + k]);
  }
  return { min, max };
}

export function volume(m: Mesh): number {
  let v = 0;
  for (let i = 0; i < nTris(m); i++) { const [a, b, c] = triVerts(m, i); v += dot(a, cross(b, c)); }
  return v / 6;
}

export function faceNormalArea(m: Mesh, i: number): { n: Vec; area: number } {
  const [a, b, c] = triVerts(m, i);
  const x = cross(sub(b, a), sub(c, a));
  const len = Math.hypot(...x);
  return { n: len ? [x[0] / len, x[1] / len, x[2] / len] : [0, 0, 0], area: len / 2 };
}

export interface Topology { watertight: boolean; windingConsistent: boolean; bodies: number; degenerate: number; openEdges: number }

export function topology(m: Mesh): Topology {
  const ids = new Map<string, number>();
  const idOf = (v: Vec) => {
    const key = `${Math.round(v[0] * 1e4)},${Math.round(v[1] * 1e4)},${Math.round(v[2] * 1e4)}`;
    let id = ids.get(key); if (id === undefined) { id = ids.size; ids.set(key, id); } return id;
  };
  const directed = new Map<string, number>();
  const parent: number[] = [];
  const find = (x: number): number => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  let degenerate = 0, same = 0;
  for (let i = 0; i < nTris(m); i++) {
    const [a, b, c] = triVerts(m, i).map(idOf) as [number, number, number];
    for (const v of [a, b, c]) if (parent[v] === undefined) parent[v] = v;
    if (a === b || b === c || a === c) { degenerate++; continue; }
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const k = `${p}>${q}`; const n = (directed.get(k) ?? 0) + 1; directed.set(k, n); if (n > 1) same++;
      parent[find(p)] = find(q);
    }
  }
  let open = 0;
  for (const [k, n] of directed) { const [p, q] = k.split(">"); if (directed.get(`${q}>${p}`) !== n) open++; }
  const bodies = new Set(parent.map((_, i) => find(i))).size;
  return { watertight: open === 0 && directed.size > 0, windingConsistent: same === 0, bodies, degenerate, openEdges: open };
}

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Area-weighted random points on the surface with their outward normals. */
export function sampleSurface(m: Mesh, count: number, seed = 0): { p: Vec; n: Vec }[] {
  const n = nTris(m), cum = new Float64Array(n); let total = 0;
  for (let i = 0; i < n; i++) { total += faceNormalArea(m, i).area; cum[i] = total; }
  const rnd = mulberry32(seed), out: { p: Vec; n: Vec }[] = [];
  for (let s = 0; s < count; s++) {
    const r = rnd() * total; let lo = 0, hi = n - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < r) lo = mid + 1; else hi = mid; }
    const [a, b, c] = triVerts(m, lo), { n: nn } = faceNormalArea(m, lo);
    let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    out.push({ p: [a[0] + u * (b[0] - a[0]) + v * (c[0] - a[0]), a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]), a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2])], n: nn });
  }
  return out;
}

/** Moller-Trumbore: distance to the nearest triangle hit along dir, or Infinity. */
export function castRay(m: Mesh, o: Vec, d: Vec): number {
  let best = Infinity;
  for (let i = 0; i < nTris(m); i++) {
    const [a, b, c] = triVerts(m, i);
    const e1 = sub(b, a), e2 = sub(c, a), h = cross(d, e2), det = dot(e1, h);
    if (Math.abs(det) < 1e-12) continue;
    const f = 1 / det, s = sub(o, a), u = f * dot(s, h);
    if (u < 0 || u > 1) continue;
    const q = cross(s, e1), v = f * dot(d, q);
    if (v < 0 || u + v > 1) continue;
    const t = f * dot(e2, q);
    if (t > 1e-6 && t < best) best = t;
  }
  return best;
}

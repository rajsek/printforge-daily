/** Headless preview: SVG painter's-algorithm render turned into PNG by resvg. Not a real print photo. */
import { Resvg } from "@resvg/resvg-js";
import { bounds, faceNormalArea, nTris, triVerts, type Mesh, type Vec } from "./mesh.ts";

const PALETTE = ["#3b82c4", "#e8a33d", "#6aa84f", "#c0504d"];
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

function view(meshes: Record<string, Mesh>, azDeg: number, elDeg: number, cell: number, ox: number, oy: number): string {
  const A = (azDeg * Math.PI) / 180, E = (elDeg * Math.PI) / 180;
  const cA = Math.cos(A), sA = Math.sin(A), cE = Math.cos(E), sE = Math.sin(E);
  const cam: Vec = [cE * sA, -cE * cA, sE];
  const light: Vec = [0.4, -0.5, 0.8].map((x) => x / Math.hypot(0.4, 0.5, 0.8)) as Vec;
  const proj = (p: Vec) => { const xr = p[0] * cA + p[1] * sA, yr = -p[0] * sA + p[1] * cA; return { x: xr, y: p[2] * cE + yr * sE, d: -yr * cE + p[2] * sE }; };
  const all = Object.values(meshes), bs = all.map(bounds);
  const mid: Vec = [0, 1, 2].map((k) => (Math.min(...bs.map((b) => b.min[k])) + Math.max(...bs.map((b) => b.max[k]))) / 2) as Vec;
  const span = Math.max(...[0, 1, 2].map((k) => Math.max(...bs.map((b) => b.max[k])) - Math.min(...bs.map((b) => b.min[k])))) * 1.25;
  const s = cell / span;
  const polys: { d: number; pts: string; fill: string }[] = [];
  Object.values(meshes).forEach((m, mi) => {
    const base = hex(PALETTE[mi % PALETTE.length]);
    for (let i = 0; i < nTris(m); i++) {
      const { n } = faceNormalArea(m, i);
      if (n[0] * cam[0] + n[1] * cam[1] + n[2] * cam[2] <= 0) continue;
      const lit = Math.max(0, n[0] * light[0] + n[1] * light[1] + n[2] * light[2]) * 0.6 + 0.4;
      const ps = triVerts(m, i).map((v) => proj([v[0] - mid[0], v[1] - mid[1], v[2] - mid[2]]));
      const fill = `rgb(${base.map((c) => Math.round(c * lit)).join(",")})`;
      polys.push({ d: (ps[0].d + ps[1].d + ps[2].d) / 3, fill, pts: ps.map((q) => `${(ox + cell / 2 + q.x * s).toFixed(1)},${(oy + cell / 2 - q.y * s).toFixed(1)}`).join(" ") });
    }
  });
  polys.sort((a, b) => a.d - b.d);
  return polys.map((p) => `<polygon points="${p.pts}" fill="${p.fill}" stroke="${p.fill}" stroke-width="0.4"/>`).join("");
}

export function renderPreview(meshes: Record<string, Mesh>, title: string): Buffer {
  const W = 1100, H = 560, cell = 480;
  const names = Object.keys(meshes).map((n, i) => `${n} (${PALETTE[i % PALETTE.length]})`).join(", ");
  const esc = (s: string) => s.replace(/[<>&"]/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#ffffff"/>` +
    `<text x="20" y="28" font-size="18" font-family="sans-serif" fill="#222">${esc(title)}</text>` +
    `<text x="20" y="50" font-size="13" font-family="sans-serif" fill="#666">parts: ${esc(names)}. Computer preview, not a print photo.</text>` +
    view(meshes, -35, 28, cell, 30, 70) + view(meshes, 0, 90, cell, 570, 70) + `</svg>`;
  return new Resvg(svg, { font: { loadSystemFonts: true } }).render().asPng();
}

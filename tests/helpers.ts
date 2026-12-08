import { cpSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ROOT } from "../src/config.ts";
import type { Mesh } from "../src/mesh.ts";

/** Closed box as 12 outward-facing triangles. */
export function box(x: number, y: number, z: number, drop?: number): Mesh {
  const v = (a: number, b: number, c: number) => [a * x, b * y, c * z];
  const f = (a: number[][], ) => a;
  const quads: number[][][] = [
    [v(0, 0, 0), v(0, 1, 0), v(1, 1, 0), v(1, 0, 0)], // bottom (normal -z)
    [v(0, 0, 1), v(1, 0, 1), v(1, 1, 1), v(0, 1, 1)], // top
    [v(0, 0, 0), v(1, 0, 0), v(1, 0, 1), v(0, 0, 1)], // front (-y)
    [v(0, 1, 0), v(0, 1, 1), v(1, 1, 1), v(1, 1, 0)], // back
    [v(0, 0, 0), v(0, 0, 1), v(0, 1, 1), v(0, 1, 0)], // left
    [v(1, 0, 0), v(1, 1, 0), v(1, 1, 1), v(1, 0, 1)], // right
  ].map(f);
  let tris = quads.flatMap(([a, b, c, d]) => [[a, b, c], [a, c, d]]);
  if (drop !== undefined) tris = tris.filter((_, i) => i !== drop);
  return { tris: Float64Array.from(tris.flat(2)) };
}

export function tempRoot(): string {
  const dir = mkdtempSync(join(tmpdir(), "pf-"));
  cpSync(join(ROOT, "templates"), join(dir, "templates"), { recursive: true });
  cpSync(join(ROOT, "data"), join(dir, "data"), { recursive: true });
  cpSync(join(ROOT, "state"), join(dir, "state"), { recursive: true });
  writeFileSync(join(dir, "state/history.jsonl"), "");
  writeFileSync(join(dir, "state/usage.jsonl"), "");
  return dir;
}

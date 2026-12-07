import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.ts";
import { bounds, parseAsciiStl, topology, volume } from "../src/mesh.ts";
import { validatePart, wallCheck, type Report } from "../src/validate.ts";
import { box } from "./helpers.ts";

const cfg = loadConfig();
const fresh = (): Report => ({ errors: [], warnings: [], stats: {} });

describe("mesh topology", () => {
  it("accepts a closed box", () => {
    const t = topology(box(10, 10, 10));
    expect(t).toMatchObject({ watertight: true, windingConsistent: true, bodies: 1 });
    expect(volume(box(10, 20, 30))).toBeCloseTo(6000, 3);
  });
  it("rejects a box with a missing triangle", () => {
    expect(topology(box(10, 10, 10, 3)).watertight).toBe(false);
  });
  it("parses ascii STL", () => {
    const m = parseAsciiStl("solid x\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid");
    expect(bounds(m).max).toEqual([1, 1, 0]);
  });
});

describe("validation rules", () => {
  it("flags a 1 mm plate as too thin", () => {
    const r = fresh();
    validatePart("plate", box(30, 30, 1), true, cfg, r);
    expect(r.errors.join()).toMatch(/wall under 2/);
  });
  it("passes a 5 mm block", () => {
    const r = fresh();
    validatePart("block", box(30, 30, 5), true, cfg, r);
    expect(r.errors).toEqual([]);
  });
  it("flags an open mesh", () => {
    const r = fresh();
    validatePart("open", box(10, 10, 10, 2), true, cfg, r);
    expect(r.errors.join()).toMatch(/not watertight/);
  });
  it("wall ray test reports the thickness", () => {
    expect(wallCheck(box(20, 20, 4), 2, 500).smallest).toBeCloseTo(4, 1);
  });
});

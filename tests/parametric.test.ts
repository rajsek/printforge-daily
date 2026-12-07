import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyBlock, customizerBlock } from "../src/customizer.ts";
import { defaults, loadTemplates, validateParams } from "../src/templates.ts";

const templates = loadTemplates("./templates");

describe("parametric templates", () => {
  for (const [name, t] of templates) {
    it(`${name}: generated Customizer block is current`, () => {
      const scad = readFileSync(t.scadPath, "utf8");
      expect(applyBlock(scad, customizerBlock(t.schema))).toBe(scad);
    });
    it(`${name}: every preset passes parameter validation`, () => {
      for (const p of t.schema.presets ?? []) expect(() => validateParams(t, p.params)).not.toThrow();
    });
    it(`${name}: rejects a choice value that is not an option`, () => {
      const style = Object.entries(t.schema.params).find(([, p]) => p.type === "choice");
      if (style) expect(() => validateParams(t, { ...defaults(t), [style[0]]: "nope" })).toThrow();
    });
  }
});

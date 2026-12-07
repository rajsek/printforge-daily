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

import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { zip } from "../src/zip.ts";

describe("zip", () => {
  it("writes an archive that unzip accepts with the right contents", () => {
    const d = mkdtempSync(join(tmpdir(), "z-")), f = join(d, "a.zip");
    writeFileSync(f, zip([{ name: "a.stl", data: Buffer.from("solid x\nendsolid x\n") }, { name: "b.scad", data: Buffer.from("cube(1);") }]));
    expect(execFileSync("unzip", ["-tq", f]).toString()).toContain("No errors");
    expect(execFileSync("unzip", ["-p", f, "b.scad"]).toString()).toBe("cube(1);");
  });
});

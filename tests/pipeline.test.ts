import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadTemplates } from "../src/templates.ts";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.ts";
import { LlmUnavailable, type Proposer } from "../src/llm.ts";
import { RunFailed, RunSkipped, run } from "../src/pipeline.ts";
import type { Proposal } from "../src/types.ts";
import { tempRoot } from "./helpers.ts";

const cfg = loadConfig();
const listing = { title: "Wide Desk Cable Clip", description: "A clamp for thick desks that holds up to four cables in snap-in slots at the edge.", tags: ["desk", "cable", "clip"] };
const quiet = () => {};

describe("pipeline (real OpenSCAD compile, real validation, real render)", () => {
  it("stages a full bundle offline", async () => {
    const root = tempRoot();
    const out = await run({ cfg, root, today: "2026-12-08", templateName: "cable_clip", log: quiet });
    expect(readdirSync(out).sort()).toEqual(expect.arrayContaining(["README.md", "metadata.json", "preview.png"]));
    expect(readdirSync(out).filter((f) => f.endsWith(".stl")).length).toBe(1);
    const meta = JSON.parse(readFileSync(join(out, "metadata.json"), "utf8"));
    expect(meta.ai_assisted).toBe(true);
    expect(meta.upload_checklist.join()).toMatch(/3 real photos/);
    expect(readFileSync(join(root, "state/history.jsonl"), "utf8")).toContain("cable_clip");
  }, 60_000);

  it("writes one STL per colour part", async () => {
    const out = await run({ cfg, root: tempRoot(), today: "2026-12-08", templateName: "bit_holder", log: quiet });
    expect(readdirSync(out).filter((f) => f.endsWith(".stl")).length).toBe(2);
  }, 60_000);

  it("repairs itself: bad parameters first, then a good answer using the error feedback", async () => {
    const seen: string[][] = [];
    const proposer: Proposer = async (_t, _r, _th, errors) => {
      seen.push(errors);
      return seen.length === 1 ? ({ ...listing, params: { cable_count: 9 } } as Proposal) : { ...listing, params: { cable_count: 4, cable_diameter: 5 } };
    };
    const root = tempRoot();
    const out = await run({ cfg, root, today: "2026-12-08", templateName: "cable_clip", proposer, log: quiet });
    expect(seen[1].join()).toMatch(/cable_count=9/);
    expect(existsSync(out)).toBe(true);
  }, 60_000);

  it("rejects a design with thin walls found by the mesh check", async () => {
    const root = tempRoot();
    const f = join(root, "templates/cable_clip/template.scad");
    writeFileSync(f, readFileSync(f, "utf8").replace("t = arm_thickness;", "t = 1;"));
    await expect(run({ cfg, root, today: "2026-12-08", templateName: "cable_clip", log: quiet })).rejects.toThrow(/wall under 2/);
    expect(readFileSync(join(root, "state/history.jsonl"), "utf8")).toBe("");
  }, 60_000);

  it("refuses a brand name in the listing and gives up after max attempts", async () => {
    const proposer: Proposer = async () => ({ ...listing, title: "Lego Desk Cable Clip", params: {} });
    await expect(run({ cfg, root: tempRoot(), today: "2026-12-08", templateName: "cable_clip", proposer, log: quiet })).rejects.toBeInstanceOf(RunFailed);
  }, 60_000);

  it("refuses to stage the same parameters twice inside the window", async () => {
    const root = tempRoot();
    await run({ cfg, root, today: "2026-12-08", templateName: "cable_clip", log: quiet });
    await expect(run({ cfg, root, today: "2026-12-09", templateName: "cable_clip", log: quiet })).rejects.toThrow(/identical/);
  }, 60_000);

  it("skips quietly when Gemini is unavailable, and stages nothing", async () => {
    const root = tempRoot();
    const proposer: Proposer = async () => { throw new LlmUnavailable("503 everywhere"); };
    await expect(run({ cfg, root, today: "2026-12-08", proposer, log: quiet })).rejects.toBeInstanceOf(RunSkipped);
    expect(readFileSync(join(root, "state/history.jsonl"), "utf8")).toBe("");
  }, 60_000);

  it("reports an OpenSCAD compile error instead of crashing", async () => {
    const root = tempRoot();
    writeFileSync(join(root, "templates/cable_clip/template.scad"), "cube([1,1;\n");
    await expect(run({ cfg, root, today: "2026-12-08", templateName: "cable_clip", log: quiet })).rejects.toThrow(/openscad failed|no geometry/);
  }, 60_000);
});

describe("variety rule in the pipeline", () => {
  it("auto-pick takes the unused kind, then skips instead of repeating a kind within 7 days", async () => {
    const root = tempRoot();
    // Seed every kind but the last one, so the auto-pick has exactly one unused kind to take whatever the template library holds.
    const kinds = [...loadTemplates(join(root, "templates")).keys()];
    const unused = kinds[kinds.length - 1];
    writeFileSync(join(root, "state/history.jsonl"), kinds.slice(0, -1).map((k) => JSON.stringify({ date: "2026-12-08", template: k, params: {}, title: "x" }) + "\n").join(""));
    const out = await run({ cfg, root, today: "2026-12-09", log: quiet });
    expect(readFileSync(join(out, "metadata.json"), "utf8")).toContain(unused);
    await expect(run({ cfg, root, today: "2026-12-10", log: quiet })).rejects.toBeInstanceOf(RunSkipped);
    const later = await run({ cfg, root, today: "2026-12-16", log: quiet });
    expect(readFileSync(join(later, "metadata.json"), "utf8")).toContain("bit_holder");
  }, 120_000);
});

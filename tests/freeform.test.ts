import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.ts";
import { compileScad, generateFreeform, sanitizeScad } from "../src/freeform.ts";
import { Budget } from "../src/llm.ts";
import { buildGallery } from "../src/gallery.ts";
import { capCheck, kindTaken, logAttempt, writePreview } from "../src/previews.ts";
import { costEstimate } from "../src/sale.ts";
import { parseAsciiStl } from "../src/mesh.ts";
import { tempRoot } from "./helpers.ts";

const cfg = loadConfig();
const GOOD = "difference(){cube([40,30,12]);translate([4,4,4])cube([32,22,20]);}";
const sale = { kind: "pen cup", buyer: "students who want a tidy desk", price_min_inr: 299, price_max_inr: 499, colours: ["black", "white"], personalisation: "initial on the side" };
const reply = (o: object) => ({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(o) }] } }] }), text: async () => "" }) as unknown as Response;
const env = { GEMINI_API_KEY: "k" } as NodeJS.ProcessEnv;

describe("free-form generate", () => {
  it("blocks file access in the source", () => {
    expect(sanitizeScad('include <x.scad>; cube(1);').length).toBe(1);
    expect(sanitizeScad('import("/etc/passwd");').length).toBe(1);
    expect(sanitizeScad('surface(file="a.png");').length).toBe(1);
    expect(sanitizeScad(GOOD)).toEqual([]);
  });
  it("kills a runaway compile at the timeout", async () => {
    const t0 = Date.now();
    await expect(compileScad("for(i=[0:3000])for(j=[0:3000])translate([i,j,0])sphere(5,$fn=64);", 2500)).rejects.toThrow(/timed out/);
    expect(Date.now() - t0).toBeLessThan(8000);
  }, 20_000);
  it("retries with the error and passes on the second answer; bad first answer floats off the bed", async () => {
    const answers = [{ title: "Pen Cup", description: "d", scad: "translate([0,0,5])" + GOOD, ...sale }, { title: "Pen Cup", description: "d", scad: GOOD, ...sale }];
    let n = 0; const prompts: string[] = [];
    const f = (async (_u: string, init: RequestInit) => { prompts.push(String(init.body)); return reply(answers[Math.min(n++, 1)]); }) as unknown as typeof fetch;
    const r = await generateFreeform({ cfg, idea: "pen cup", budget: new Budget(8, () => {}), env, models: ["m"], maxRetries: 3, fetchImpl: f });
    expect(r.ok).toBe(true); expect(r.attempts).toBe(2); expect(r.calls).toBe(2);
    expect(r.failures[0]).toMatch(/must sit on z=0/);
    expect(prompts[1]).toMatch(/must sit on z=0/);
  }, 60_000);
  it("gives up after the retry cap and says why", async () => {
    const f = (async () => reply({ title: "x", description: "d", scad: "cube([1,1" , ...sale })) as unknown as typeof fetch;
    const r = await generateFreeform({ cfg, idea: "x", budget: new Budget(8, () => {}), env, models: ["m"], maxRetries: 3, fetchImpl: f });
    expect(r.ok).toBe(false); expect(r.calls).toBe(4); expect(r.failures.length).toBe(4);
  }, 60_000);
  it("cost estimate is code, marked as estimate, and margin = price - cost - shipping", () => {
    const stl = parseAsciiStl("solid x\n" + "facet normal 0 0 0\nouter loop\nvertex 0 0 0\nvertex 10 0 0\nvertex 0 10 10\nendloop\nendfacet\n".repeat(1) + "endsolid");
    const c = costEstimate(stl, sale, cfg);
    expect(c.estimate).toBe(true); expect(c.assumptions).toMatch(/1200 INR\/kg/);
    expect(c.margin_inr[1]).toBe(Math.round(499 - c.unit_cost_inr - 79));
  });
  it("daily cap, kind rule and preview page", async () => {
    const root = tempRoot();
    for (let i = 0; i < cfg.freeform.daily_attempts; i++) logAttempt(root, { date: "2026-12-09", idea: "i", ok: true, calls: 1, attempts: 1 });
    expect(capCheck(root, cfg, "2026-12-09").ok).toBe(false);
    expect(capCheck(root, cfg, "2026-12-10").ok).toBe(true);
    const f = (async () => reply({ title: "Pen Cup", description: "A cup.", scad: GOOD, ...sale })) as unknown as typeof fetch;
    const r = await generateFreeform({ cfg, idea: "pen cup", budget: new Budget(8, () => {}), env, models: ["m"], maxRetries: 3, fetchImpl: f });
    const dir = writePreview(root, cfg, "2026-12-09", r);
    const meta = JSON.parse(readFileSync(join(dir, "metadata.json"), "utf8"));
    expect(meta.status).toBe("preview"); expect(meta.ai_written).toBe(true);
    expect(readFileSync(join(dir, meta.files[1]), "utf8")).toMatch(/AI-written/);
    expect(kindTaken(root, cfg, "pen cup", "2026-12-12")).toBe(true);
    expect(kindTaken(root, cfg, "pen cup", "2026-12-16")).toBe(false);
    expect(kindTaken(root, cfg, "phone stand", "2026-12-12")).toBe(false);
    buildGallery(root, cfg);
    const page = readFileSync(join(root, cfg.paths.site, "previews", "2026-12-09-pen-cup", "index.html"), "utf8");
    expect(page).toMatch(/PREVIEW: AI-written, not approved/); expect(page).toMatch(/AI opinion, not market data/);
    expect(readFileSync(join(root, cfg.paths.site, "previews/index.html"), "utf8")).toMatch(/Pen Cup/);
  }, 90_000);
});

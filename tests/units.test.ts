import { describe, expect, it, vi } from "vitest";
import { loadConfig, ROOT } from "../src/config.ts";
import { checkListing, slugify } from "../src/content.ts";
import * as history from "../src/history.ts";
import { Budget, LlmUnavailable, geminiProposer } from "../src/llm.ts";
import { ParamError, defaults, loadTemplates, validateParams } from "../src/templates.ts";
import { join } from "node:path";

const cfg = loadConfig();
const templates = loadTemplates(join(ROOT, "templates"));
const clip = templates.get("cable_clip")!;

describe("templates", () => {
  it("defaults are valid for every template", () => {
    for (const t of templates.values()) expect(() => validateParams(t, defaults(t))).not.toThrow();
  });
  it("lists every problem at once", () => {
    expect(() => validateParams(clip, { cable_count: 9, cable_diameter: "6", bogus: 1 })).toThrow(/cable_count=9/);
    try { validateParams(clip, { cable_count: 9, cable_diameter: "6", bogus: 1 }); } catch (e) { expect((e as Error).message).toMatch(/bogus/); expect((e as Error).message).toMatch(/cable_diameter/); };
  });
  it("rejects non-integers for int params", () => {
    expect(() => validateParams(clip, { cable_count: 2.5 })).toThrow(ParamError);
  });
});

describe("listing checks", () => {
  const ok = { title: "Desk Edge Cable Clip", description: "A clamp that holds charging cables at the edge of your desk so they stop falling.", tags: ["desk", "cable", "clip"] };
  it("accepts a clean listing", () => expect(checkListing(ok, cfg)).toEqual([]));
  it("blocks brand words, whole words only", () => {
    expect(checkListing({ ...ok, title: "Nike Desk Cable Clip" }, cfg).join()).toMatch(/nike/);
    expect(checkListing({ ...ok, title: "Unlikely Desk Cable Clip" }, cfg)).toEqual([]);
  });
  it("slugifies", () => expect(slugify("Drill Bit Holder, 3 to 8 mm!")).toBe("drill-bit-holder-3-to-8-mm"));
});

describe("history", () => {
  const e = (date: string, template: string, v: number): history.Entry => ({ date, template, params: { a: v }, title: "t" });
  it("rotates to the least recently used template", () => {
    expect(history.leastUsedTemplate([e("2026-12-01", "a", 1), e("2026-12-02", "b", 1)], ["a", "b"])).toBe("a");
    expect(history.leastUsedTemplate([], ["b", "a"])).toBe("a");
    // a future-dated bad row must not make a template look recently used
    expect(history.leastUsedTemplate([e("2026-12-08", "a", 1), e("2026-12-09", "b", 1)], ["a", "b"], "2026-12-08")).toBe("b");
  });
  it("detects duplicates only inside the window", () => {
    const h = [e("2026-12-01", "a", 5)];
    expect(history.isDuplicate(h, "a", { a: 5.04 }, "2026-12-05", 14)).toBe(true);
    expect(history.isDuplicate(h, "a", { a: 5 }, "2027-01-30", 14)).toBe(false);
    expect(history.isDuplicate(h, "a", { a: 6 }, "2026-12-05", 14)).toBe(false);
  });
});

describe("gemini client", () => {
  const good = { candidates: [{ content: { parts: [{ text: JSON.stringify({ params: {}, title: "T", description: "D", tags: [] }) }] } }] };
  const res = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });
  const env = { GEMINI_API_KEY: "test-key" } as NodeJS.ProcessEnv;
  const call = (f: typeof fetch, budget = new Budget(20)) => geminiProposer(cfg, budget, env, f, async () => {})(clip, [], null, []);

  it("retries past 503 and returns the answer", async () => {
    const f = vi.fn().mockResolvedValueOnce(res(503)).mockResolvedValueOnce(res(503)).mockResolvedValueOnce(res(200, good));
    expect((await call(f)).title).toBe("T");
    expect(f).toHaveBeenCalledTimes(3);
  });
  it("falls back to the next model after repeated 503", async () => {
    const f = vi.fn().mockImplementation(async (url: string) => (String(url).includes(cfg.gemini.fallback_models[1]) ? res(200, good) : res(503)));
    await call(f);
    const urls = f.mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => u.includes(`models/${cfg.gemini.model}:`))).toBe(true);
    expect(urls.at(-1)).toContain(cfg.gemini.fallback_models[1]);
  });
  it("sends the key in a header, never in the URL", async () => {
    const f = vi.fn().mockResolvedValue(res(200, good));
    await call(f);
    expect(String(f.mock.calls[0][0])).not.toContain("test-key");
    expect((f.mock.calls[0][1] as RequestInit).headers).toMatchObject({ "x-goog-api-key": "test-key" });
  });
  it("gives up cleanly when everything is unavailable", async () => {
    await expect(call(vi.fn().mockResolvedValue(res(503)))).rejects.toBeInstanceOf(LlmUnavailable);
  });
  it("stops at the per-run call budget", async () => {
    const f = vi.fn().mockResolvedValue(res(503));
    await expect(call(f, new Budget(2))).rejects.toThrow(/budget/);
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("needs a key", async () => {
    await expect(geminiProposer(cfg, new Budget(1), {} as NodeJS.ProcessEnv)(clip, [], null, [])).rejects.toThrow(/GEMINI_API_KEY/);
  });
});

describe("strict 7-day variety rule", () => {
  const e = (date: string, template: string) => ({ date, template, params: {}, title: template });
  it("excludes a kind used within the window and ignores future rows", () => {
    const h = [e("2026-12-08", "a"), e("2026-12-12", "b")];
    expect(history.freshTemplates(h, ["a", "b", "c"], "2026-12-09", 7)).toEqual(["b", "c"]);
    expect(history.freshTemplates(h, ["a", "b", "c"], "2026-12-15", 7)).toEqual(["a", "c"]);
    expect(history.freshTemplates(h, ["a", "b", "c"], "2026-12-19", 7)).toEqual(["a", "b", "c"]);
    expect(history.freshTemplates(h, ["a", "b", "c"], "2026-12-14", 7)).toEqual(["c"]);
  });
});

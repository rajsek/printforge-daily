import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.ts";
import { buildDashboard, limitsHtml, printedHtml } from "../src/dashboard.ts";
import { Budget, geminiJson } from "../src/llm.ts";
import { approveIdea, duplicateCheck, editIdea, evaluateIdea, getIdea, licenceCheck, ownerIdea, proposeIdea, similarity, type JsonFn } from "../src/ideas.ts";
import { limitsView } from "../api/_lib/limits.ts";
import { addPrinted, loadPrinted, promptLines, rowMarkdown, rowTsv, tableMarkdown, tableTsv } from "../src/printed.ts";
import { logUsage, loadUsage } from "../api/_lib/usage.ts";
import { summarize, supportAdvice } from "../src/supports.ts";
import { validatePart, type Report } from "../src/validate.ts";
import { box, tempRoot } from "./helpers.ts";

const cfg = loadConfig();
const good: JsonFn = async () => ({ usefulness_score: 4, usefulness_note: "ok", printability_score: 5, supports: "none", printability_note: "flat", summary: "fine" }) as never;
const down: JsonFn = async () => { throw new Error("503"); };
const mon = new Date("2026-12-07T12:00:00Z"); // a Monday (scheduled day)
const gem = (model: string, n: number, ts = mon.toISOString()) => Array.from({ length: n }, () => ({ ts, kind: "gemini" as const, model, status: 200, purpose: "t" }));

describe("limits tracker", () => {
  it("is green with no usage and tags every row", () => {
    const v = limitsView(cfg, [], mon);
    expect(v.verdict.light).toBe("green");
    expect(v.rows.every((r) => ["measured", "estimated", "unknown"].includes(r.tag))).toBe(true);
    expect(v.rows.find((r) => r.name.includes("Vercel deploys today"))!.tag).toBe("unknown");
  });
  it("goes red when the scheduled run on its day would not fit the primary model", () => {
    const v = limitsView(cfg, gem("gemini-3.6-flash", 15), mon);
    expect(v.verdict.light).toBe("red");
    expect(v.verdict.reasons.join(" ")).toMatch(/scheduled run today needs 8/);
  });
  it("goes amber when manual model quota is getting low, red when one idea no longer fits", () => {
    expect(limitsView(cfg, gem("gemini-3.5-flash-lite", 480), mon).verdict.light).toBe("amber");
    expect(limitsView(cfg, gem("gemini-3.5-flash-lite", 497), mon).verdict.light).toBe("red");
  });
  it("counts the Pacific day: calls from yesterday do not count", () => {
    expect(limitsView(cfg, gem("gemini-3.5-flash-lite", 497, "2026-12-05T12:00:00Z"), mon).verdict.light).toBe("green");
  });
  it("renders the light and the measured/estimated/unknown legend", () => {
    const h = limitsHtml(limitsView(cfg, [], mon));
    expect(h).toContain("GREEN");
    expect(h).toContain("estimated");
    expect(h).toContain("unknown");
  });
});

describe("usage log", () => {
  it("records every Gemini HTTP call, including failures, with model and purpose", async () => {
    const root = tempRoot(), path = join(root, "state/usage.jsonl");
    let n = 0;
    const f = (async () => (++n === 1 ? new Response("busy", { status: 503 }) : new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "{\"a\":1}" }] } }] }), { status: 200 }))) as typeof fetch;
    const b = new Budget(5, (e) => logUsage(path, { ts: new Date().toISOString(), kind: "gemini", ...e }));
    const r = await geminiJson<{ a: number }>(cfg, b, { system: "s", prompt: "p", models: ["gemini-3.5-flash-lite"], purpose: "idea-propose" }, { GEMINI_API_KEY: "k" } as NodeJS.ProcessEnv, f, async () => {});
    expect(r.a).toBe(1);
    const u = loadUsage(path);
    expect(u.map((x) => (x.kind === "gemini" ? x.status : 0))).toEqual([503, 200]);
    expect(u.every((x) => x.kind === "gemini" && x.purpose === "idea-propose")).toBe(true);
    expect(readFileSync(path, "utf8")).not.toContain("\"k\"");
  });
});

describe("printed list", () => {
  it("adds, replaces by slug, validates, and exports TSV and markdown for the whole table and per row", () => {
    const root = tempRoot(), path = join(root, "state/printed.json");
    writeFileSync(path, "[]");
    const row = { slug: "a", title: "Hex holder", template: "bit_holder", printed_on: "2026-12-09", material: "PLA", result: "ok" as const, notes: "snug | good" };
    addPrinted(path, row); addPrinted(path, { ...row, notes: "second try" });
    const all = loadPrinted(path);
    expect(all).toHaveLength(1);
    expect(rowTsv(all[0])).toBe("2026-12-09\tHex holder\tbit_holder\tPLA\tok\tsecond try");
    expect(tableTsv(all).split("\n")).toHaveLength(2);
    expect(tableMarkdown(all)).toContain("| Printed | Title |");
    expect(rowMarkdown({ ...row })).toContain("snug / good"); // pipes cannot break the markdown table
    expect(() => addPrinted(path, { ...row, result: "great" as never })).toThrow();
    expect(() => addPrinted(path, { ...row, printed_on: "9 Dec" })).toThrow();
    expect(printedHtml(all)).toContain("Copy table");
    expect(promptLines(all)[0]).toContain("Hex holder");
  });
});

describe("idea flow", () => {
  it("proposes text only, evaluates, and only an explicit approve moves forward", async () => {
    const root = tempRoot();
    const propose: JsonFn = async () => ({ title: "Spare key tray", what: "A small tray for keys.", why: "Keeps keys together.", template: "cable_clip" }) as never;
    const i = await proposeIdea(cfg, root, propose);
    expect(i.status).toBe("proposed");
    expect(() => approveIdea(root, i.id)).toThrow(/evaluate/);
    const e = await evaluateIdea(cfg, root, i.id, good);
    expect(e.status).toBe("evaluated");
    expect(e.evaluation!.ai_used).toBe(true);
    expect(approveIdea(root, i.id).status).toBe("approved");
    expect(() => editIdea(root, i.id, { title: "x" })).toThrow(/no longer/);
  });
  it("an edit voids the earlier evaluation", async () => {
    const root = tempRoot();
    const i = ownerIdea(root, { title: "Desk clip for thick desks", what: "Clamp for a 30 mm desk.", why: "Cables.", template: "cable_clip" });
    await evaluateIdea(cfg, root, i.id, good);
    const edited = editIdea(root, i.id, { what: "Clamp for a 20 mm desk." });
    expect(edited.status).toBe("proposed");
    expect(edited.evaluation).toBeUndefined();
  });
  it("a brand or copy word stops the idea and it cannot be approved", async () => {
    const root = tempRoot();
    const i = ownerIdea(root, { title: "Official replica logo stand", what: "A licensed replica.", why: "Fans.", template: "cable_clip" });
    const e = await evaluateIdea(cfg, root, i.id, good);
    expect(e.evaluation!.verdict).toBe("stop");
    expect(() => approveIdea(root, i.id)).toThrow(/stop/);
  });
  it("with AI down the evaluation says so, is not a go, and does not invent scores", async () => {
    const root = tempRoot();
    const i = ownerIdea(root, { title: "Pen cup for a workshop bench", what: "A cup.", why: "Pens.", template: "bit_holder" });
    const e = (await evaluateIdea(cfg, root, i.id, down)).evaluation!;
    expect(e.ai_used).toBe(false);
    expect(e.usefulness.score).toBe(0);
    expect(e.verdict).toBe("revise");
  });
  it("detects duplicates against printed and staged titles, and an idea with no template cannot be approved", async () => {
    const root = tempRoot();
    writeFileSync(join(root, "state/printed.json"), JSON.stringify([{ slug: "a", title: "Desk Edge Cable Clip", template: "cable_clip", printed_on: "2026-12-01", material: "PLA", result: "ok", notes: "" }]));
    expect(duplicateCheck(cfg, root, { title: "Desk edge cable clip" }).level).toBe("same");
    expect(duplicateCheck(cfg, root, { title: "Wall hook for coats" }).level).toBe("none");
    expect(similarity("a b c", "x y z")).toBe(0);
    expect(licenceCheck(cfg, { title: "Cup", what: "plain cup", why: "drinks" }).level).toBe("low");
    const i = ownerIdea(root, { title: "Plant stand", what: "A stand.", why: "Plants.", template: null });
    const e = await evaluateIdea(cfg, root, i.id, good);
    expect(e.evaluation!.verdict).toBe("revise");
    expect(() => approveIdea(root, i.id)).toThrow(/template/);
    expect(getIdea(root, i.id).status).toBe("evaluated");
  });
});

describe("support settings", () => {
  const floating = (): ReturnType<typeof box> => {
    const a = box(10, 10, 10), b = box(10, 10, 10), t = Float64Array.from(b.tris, (v, k) => (k % 3 === 2 ? v + 20 : v));
    return { tris: Float64Array.from([...a.tris, ...t]) };
  };
  const run = (noSupports: boolean): Report => { const rep: Report = { errors: [], warnings: [], stats: {} }; validatePart("body", floating(), true, cfg, rep, noSupports); return rep; };
  it("steep unsupported area is an ERROR for a no-supports design and a warning otherwise", () => {
    expect(run(true).errors.join(" ")).toMatch(/meant to print without supports/);
    expect(run(false).errors.join(" ")).not.toMatch(/supports/);
    expect(run(false).warnings.join(" ")).toMatch(/supports needed/);
  });
  it("the design rules allow supports and keep no-supports as a template preference", () => {
    const r = readFileSync("config/design-rules.md", "utf8");
    expect(r).toMatch(/Supports are allowed/);
    expect(r).not.toMatch(/goal is NO supports/);
  });
  it("reports a support level, a best orientation and Bambu Studio settings, all marked as estimates", () => {
    const rep = run(false), s = summarize(rep.stats)!;
    expect(s.level).toBe("needed");
    expect(s.estimate).toBe(true);
    expect(s.best.overhang_area_mm2).toBeLessThanOrEqual(s.overhang_area_mm2);
    const text = supportAdvice(s, cfg, false).join("\n");
    expect(text).toMatch(/Support > Enable support/);
    expect(text).toMatch(/Threshold angle/);
    expect(text).toMatch(/not a slicer result/);
  });
  it("a plain box needs no supports", () => {
    const rep: Report = { errors: [], warnings: [], stats: {} };
    validatePart("body", box(20, 20, 10), true, cfg, rep, true);
    const s = summarize(rep.stats)!;
    expect(s.level).toBe("none");
    expect(rep.errors.join(" ")).not.toMatch(/supports/);
    expect(supportAdvice(s, cfg, true)[0]).toMatch(/OFF/);
  });
  it("a model with supports is not rejected by the idea verdict logic", () => {
    expect(readFileSync("src/ideas.ts", "utf8")).not.toMatch(/needs supports/);
  });
});

describe("dashboard page", () => {
  it("builds with the limits, ideas and printed sections and no secrets", () => {
    const root = tempRoot(); mkdirSync(join(root, "site"), { recursive: true });
    writeFileSync(join(root, "state/printed.json"), "[]");
    buildDashboard(root, cfg, join(root, "site"), mon);
    const h = readFileSync(join(root, "site/dashboard/index.html"), "utf8");
    for (const s of ["Limits", "Generate new model", "Printed", "Copy table", "Propose an idea"]) expect(h).toContain(s);
    expect(h).not.toMatch(/github_pat|AIza|vcp_/);
  });
});

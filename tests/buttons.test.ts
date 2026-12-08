import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkRunCaps, checkUsageCaps, manualCallsLeft, parseInput } from "../api/_lib/caps.ts";
import { loadConfig } from "../src/config.ts";
import { POST as ideaPost, originProblem } from "../api/idea.ts";
import { GET as stateGet } from "../api/state.ts";

const cfg = loadConfig();
const now = new Date("2026-12-08T10:00:00Z");
const gem = (n: number, model = "gemini-3.5-flash-lite") => Array.from({ length: n }, () => ({ ts: now.toISOString(), kind: "gemini" as const, model, status: 200, purpose: "t" }));
const SECRET = "ghp_TESTSECRETVALUE";

describe("caps", () => {
  it("allows a first run and counts only manual models", () => {
    expect(checkUsageCaps(cfg, [], now, true).ok).toBe(true);
    expect(manualCallsLeft(cfg, gem(5, "gemini-3.6-flash"), now)).toBe(cfg.gemini.manual_max_calls);
  });
  it("stops at the daily manual call cap", () => {
    const r = checkUsageCaps(cfg, gem(cfg.buttons.manual_calls_per_day), now, true);
    expect(r.ok).toBe(false); expect(r.status).toBe(429);
    expect(checkUsageCaps(cfg, gem(cfg.buttons.manual_calls_per_day), now, false).reason).not.toMatch(/daily cap of 12 manual/);
  });
  it("refuses when the limits are RED", () => {
    expect(checkUsageCaps(cfg, gem(500), now, true).ok).toBe(false);
  });
  it("allows one run at a time, a cooldown and a daily number of runs", () => {
    const t = (s: number) => new Date(now.getTime() - s * 1000).toISOString();
    expect(checkRunCaps(cfg, [{ status: "in_progress", created_at: t(500) }], now).status).toBe(409);
    expect(checkRunCaps(cfg, [{ status: "completed", created_at: t(10) }], now).status).toBe(429);
    expect(checkRunCaps(cfg, [{ status: "completed", created_at: t(3600) }], now).ok).toBe(true);
    const many = Array.from({ length: cfg.buttons.max_dispatches_per_day }, (_, i) => ({ status: "completed", created_at: t(1000 + i * 60) }));
    expect(checkRunCaps(cfg, many, now).status).toBe(429);
  });
});

describe("input rules", () => {
  it("accepts only the fixed actions and strict ids", () => {
    expect(parseInput(cfg, { action: "delete" }).error).toBeTruthy();
    expect(parseInput(cfg, { action: "generate", id: "idea-20261208000000" }).error).toBeTruthy();
    expect(parseInput(cfg, { action: "approve", id: "idea-1; rm -rf /" }).error).toBeTruthy();
    expect(parseInput(cfg, { action: "approve", id: "idea-20261208000000" }).input?.id).toBe("idea-20261208000000");
    expect(parseInput(cfg, { action: "evaluate", id: "idea-20261208000000", title: "a\u0000b".repeat(100) }).input!.title.length).toBeLessThanOrEqual(80);
  });
});

const req = (o: Partial<{ origin: string | null; header: boolean; body: unknown; ct: string }> = {}) => {
  const h: Record<string, string> = { "content-type": o.ct ?? "application/json" };
  if (o.origin !== null) h.origin = o.origin ?? "https://x.example";
  if (o.header !== false) h["x-printforge"] = "1";
  return new Request("https://x.example/api/idea", { method: "POST", headers: h, body: JSON.stringify(o.body ?? { action: "propose", text: "a hook" }) });
};

describe("api/idea", () => {
  let calls: { url: string; init?: RequestInit }[];
  let runs: { status: string; conclusion: string | null; created_at: string }[];
  beforeEach(() => {
    calls = []; runs = []; process.env.GITHUB_DISPATCH_TOKEN = SECRET;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      if (url.includes("/dispatches")) return new Response(null, { status: 204 });
      if (url.includes("/runs")) return Response.json({ workflow_runs: runs });
      return new Response("", { status: 404 });
    }));
  });
  afterEach(() => { vi.unstubAllGlobals(); delete process.env.GITHUB_DISPATCH_TOKEN; });

  it("rejects cross-site, header-less and non-JSON calls before touching GitHub", async () => {
    expect((await ideaPost(req({ origin: "https://evil.example" }))).status).toBe(403);
    expect((await ideaPost(req({ origin: null }))).status).toBe(403);
    expect((await ideaPost(req({ header: false }))).status).toBe(403);
    expect((await ideaPost(req({ ct: "text/plain" }))).status).toBe(415);
    expect(originProblem(req())).toBeNull();
    expect(calls.length).toBe(0);
  });
  it("rejects bad actions without calling GitHub", async () => {
    expect((await ideaPost(req({ body: { action: "generate" } }))).status).toBe(400);
    expect((await ideaPost(req({ body: { action: "approve", id: "../../x" } }))).status).toBe(400);
    expect(calls.length).toBe(0);
  });
  it("says not configured when there is no token", async () => {
    delete process.env.GITHUB_DISPATCH_TOKEN;
    expect((await ideaPost(req())).status).toBe(503); expect(calls.length).toBe(0);
  });
  it("returns 409 while a run is open and does not dispatch", async () => {
    runs = [{ status: "in_progress", conclusion: null, created_at: new Date(Date.now() - 600000).toISOString() }];
    expect((await ideaPost(req())).status).toBe(409);
    expect(calls.some((c) => c.url.includes("/dispatches"))).toBe(false);
  });
  it("dispatches exactly one workflow on the configured ref and never leaks the token", async () => {
    const res = await ideaPost(req());
    expect(res.status).toBe(202);
    expect(JSON.stringify(await res.json())).not.toContain(SECRET);
    const d = calls.filter((c) => c.url.includes("/dispatches"));
    expect(d.length).toBe(1);
    expect(d[0].url).toContain(`/repos/${cfg.buttons.repo}/actions/workflows/${cfg.buttons.workflow}/dispatches`);
    expect(JSON.parse(String(d[0].init!.body)).ref).toBe(cfg.buttons.ref);
    expect(calls.every((c) => c.url.startsWith("https://api.github.com/repos/" + cfg.buttons.repo))).toBe(true);
  });
  it("state endpoint is read only and does not leak the token", async () => {
    const res = await stateGet();
    expect(JSON.stringify(await res.text())).not.toContain(SECRET);
    expect(calls.every((c) => !c.init?.method || c.init.method === "GET")).toBe(true);
  });
});

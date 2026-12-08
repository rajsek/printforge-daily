/** GitHub access for the dashboard functions. The token comes from the environment, is sent only to api.github.com and never appears in a response or log. */
import type { Config } from "../src/types.ts";
import cfgJson from "../config/config.json" with { type: "json" };
import type { RunStat } from "../src/caps.ts";
import type { UsageEntry } from "../src/usage.ts";

export const cfg = cfgJson as unknown as Config;
export const configured = () => !!process.env.GITHUB_DISPATCH_TOKEN;
const BASE = "https://api.github.com";

async function gh(path: string, init: RequestInit = {}, raw = false): Promise<Response> {
  return fetch(`${BASE}/repos/${cfg.buttons.repo}${path}`, {
    ...init, cache: "no-store", signal: AbortSignal.timeout(8000),
    headers: { Authorization: `Bearer ${process.env.GITHUB_DISPATCH_TOKEN ?? ""}`, Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "printforge-dashboard", ...(init.headers ?? {}) },
  });
}
const rawText = async (path: string, ref: string): Promise<string | null> => {
  const r = await gh(`/contents/${path}?ref=${encodeURIComponent(ref)}`, {}, true);
  return r.ok ? await r.text() : r.status === 404 ? null : (() => { throw new Error(`github ${r.status}`); })();
};

export async function listRuns(): Promise<(RunStat & { conclusion: string | null })[]> {
  const r = await gh(`/actions/workflows/${cfg.buttons.workflow}/runs?per_page=30`);
  if (!r.ok) throw new Error(`github ${r.status}`);
  const j = (await r.json()) as { workflow_runs: { status: string; conclusion: string | null; created_at: string }[] };
  return j.workflow_runs.map(({ status, conclusion, created_at }) => ({ status, conclusion, created_at }));
}

const parse = (t: string | null): UsageEntry[] => (t ?? "").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l) as UsageEntry);
export async function loadUsage(): Promise<UsageEntry[]> {
  const [a, b] = await Promise.all([rawText("state/usage.jsonl", cfg.buttons.ref), rawText("usage.jsonl", cfg.buttons.state_branch)]);
  return [...parse(a), ...parse(b)];
}

export async function loadIdeas(): Promise<import("../src/ideas.ts").Idea[]> {
  const r = await gh(`/contents/ideas?ref=${encodeURIComponent(cfg.buttons.state_branch)}`);
  if (r.status === 404) return [];
  if (!r.ok) throw new Error(`github ${r.status}`);
  const files = ((await r.json()) as { name: string }[]).filter((f) => /^idea-[0-9]{14}\.json$/.test(f.name)).sort((a, b) => b.name.localeCompare(a.name)).slice(0, cfg.buttons.max_ideas_listed);
  const all = await Promise.all(files.map((f) => rawText(`ideas/${f.name}`, cfg.buttons.state_branch)));
  return all.filter((t): t is string => !!t).map((t) => JSON.parse(t));
}
export async function loadLastRun(): Promise<unknown> { const t = await rawText("last-run.json", cfg.buttons.state_branch); return t ? JSON.parse(t) : null; }

/** Starts the one allowed workflow. Nothing else in the repo is ever called with write access. */
export async function dispatch(inputs: Record<string, string>): Promise<boolean> {
  const r = await gh(`/actions/workflows/${cfg.buttons.workflow}/dispatches`, { method: "POST", body: JSON.stringify({ ref: cfg.buttons.ref, inputs }) });
  return r.status === 204;
}

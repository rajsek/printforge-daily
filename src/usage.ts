/** Usage log: every Gemini HTTP call and every workflow run we start, appended to state/usage.jsonl. Only what we do ourselves is counted. */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";

export type UsageEntry =
  | { ts: string; kind: "gemini"; model: string; status: number; purpose: string }
  | { ts: string; kind: "actions"; workflow: string; minutes_est: number };

export const usagePath = (root: string) => `${root}/state/usage.jsonl`;

export function logUsage(path: string, e: UsageEntry) {
  mkdirSync(dirname(path), { recursive: true });
  appendFileSync(path, JSON.stringify(e) + "\n");
}

export const loadUsage = (path: string): UsageEntry[] =>
  existsSync(path) ? readFileSync(path, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l) as UsageEntry) : [];

/** Calendar day (YYYY-MM-DD) in a timezone: Gemini's daily quota resets at midnight Pacific. */
export const dayIn = (iso: string, tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));

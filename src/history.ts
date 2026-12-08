/** Append-only history for variety and duplicate checks. */
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import type { Params } from "./types.ts";

export interface Entry { date: string; template: string; params: Record<string, number | number[] | string>; title: string }

export const load = (path: string): Entry[] =>
  existsSync(path) ? readFileSync(path, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l) as Entry) : [];

export const append = (path: string, e: Entry) => appendFileSync(path, JSON.stringify(e) + "\n");

const r1 = (x: number) => Math.round(x * 10) / 10;
export const normalise = (p: Params) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, Array.isArray(v) ? v.map(r1) : typeof v === "number" ? r1(v) : v]));

const dayMs = 86_400_000;
export const recent = (entries: Entry[], today: string, days: number) =>
  entries.filter((e) => Date.parse(today) - Date.parse(e.date) <= days * dayMs);

export const isDuplicate = (entries: Entry[], template: string, params: Params, today: string, days: number) => {
  const want = JSON.stringify(normalise(params));
  return recent(entries, today, days).some((e) => e.template === template && JSON.stringify(e.params) === want);
};

/** Entries that count for variety: real past or same-day rows only. Future-dated rows (bad data) are ignored. */
const pastOrToday = (entries: Entry[], today: string) => entries.filter((e) => Date.parse(e.date) <= Date.parse(today));

/** Rotate templates: the one used longest ago (never used first), so output varies. */
export function leastUsedTemplate(entries: Entry[], names: string[], today?: string): string {
  const es = today ? pastOrToday(entries, today) : entries;
  const last = (n: string) => es.filter((e) => e.template === n).map((e) => e.date).sort().pop() ?? "";
  const count = (n: string) => es.filter((e) => e.template === n).length;
  return [...names].sort((a, b) => last(a).localeCompare(last(b)) || count(a) - count(b) || a.localeCompare(b))[0];
}

/** Strict variety rule: a kind of object (= template) already staged in the last `days` days is not allowed again. */
export function freshTemplates(entries: Entry[], names: string[], today: string, days: number): string[] {
  const used = new Set(pastOrToday(entries, today).filter((e) => Date.parse(today) - Date.parse(e.date) < days * dayMs).map((e) => e.template));
  return names.filter((n) => !used.has(n));
}

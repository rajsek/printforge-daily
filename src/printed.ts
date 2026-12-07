/** Models the owner actually printed. Feeds the generator (avoid repeats, learn what he prints) and the dashboard table with copy buttons. */
import { existsSync, readFileSync, writeFileSync } from "node:fs";

export type PrintResult = "ok" | "needs changes" | "failed";
export interface Printed { slug: string; title: string; template: string; printed_on: string; material: string; result: PrintResult; notes: string; params?: Record<string, unknown> }

export const printedPath = (root: string) => `${root}/state/printed.json`;
export const loadPrinted = (path: string): Printed[] => (existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as Printed[]) : []);

export function addPrinted(path: string, p: Printed): Printed[] {
  const all = loadPrinted(path).filter((x) => x.slug !== p.slug); // one row per model: re-marking replaces
  if (!["ok", "needs changes", "failed"].includes(p.result)) throw new Error(`result must be ok, needs changes or failed`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.printed_on)) throw new Error("printed_on must be YYYY-MM-DD");
  all.push(p);
  all.sort((a, b) => a.printed_on.localeCompare(b.printed_on));
  writeFileSync(path, JSON.stringify(all, null, 2) + "\n");
  return all;
}

const COLS: [keyof Printed, string][] = [["printed_on", "Printed"], ["title", "Title"], ["template", "Template"], ["material", "Material"], ["result", "Result"], ["notes", "Notes"]];
const cell = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();
export const rowTsv = (p: Printed) => COLS.map(([k]) => cell(p[k])).join("\t");
export const rowMarkdown = (p: Printed) => `| ${COLS.map(([k]) => cell(p[k]).replace(/\|/g, "/")).join(" | ")} |`;
export const tableTsv = (all: Printed[]) => [COLS.map(([, h]) => h).join("\t"), ...all.map(rowTsv)].join("\n");
export const tableMarkdown = (all: Printed[]) => [`| ${COLS.map(([, h]) => h).join(" | ")} |`, `|${COLS.map(() => " --- ").join("|")}|`, ...all.map(rowMarkdown)].join("\n");

/** Lines for the generator prompt: what he printed and how it went. */
export const promptLines = (all: Printed[]) => all.map((p) => `${p.title} (${p.template}, ${p.result}${p.notes ? `: ${cell(p.notes)}` : ""})`);

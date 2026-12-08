/** Dashboard page: limits tracker with green/amber/red, the idea flow, and the printed table with copy buttons. Static HTML built from state/ at deploy time. */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { esc, shell } from "./gallery.ts";
import { listIdeas } from "./ideas.ts";
import { limitsView } from "../api/_lib/limits.ts";
import { loadPrinted, printedPath, rowMarkdown, rowTsv, tableMarkdown, tableTsv, type Printed } from "./printed.ts";
import type { Config } from "./types.ts";
import { allUsage } from "../api/_lib/usage.ts";

export { ideasHtml, limitsHtml } from "../api/_lib/dashboard-html.ts";
import { ideasHtml, limitsHtml } from "../api/_lib/dashboard-html.ts";

export function printedHtml(all: Printed[]): string {
  const rows = all.map((p) => `<tr><td>${esc(p.printed_on)}</td><td>${esc(p.title)}</td><td>${esc(p.template)}</td><td>${esc(p.material)}</td><td>${esc(p.result)}</td><td>${esc(p.notes)}</td><td><button class="copy" type="button" data-copy="${esc(rowTsv(p))}">Copy row</button> <button class="copy" type="button" data-copy="${esc(rowMarkdown(p))}">Row (md)</button></td></tr>`).join("");
  return `<section class="page"><h2 style="margin-top:0">Printed</h2>
<p><button class="copy" type="button" data-copy="${esc(tableTsv(all))}">Copy table</button> <button class="copy" type="button" data-copy="${esc(tableMarkdown(all))}">Copy table (markdown)</button> <span class="meta">Paste into another session. The generator reads this list to avoid repeats and to learn what you print.</span></p>
<table class="tbl"><thead><tr><th>Printed</th><th>Title</th><th>Template</th><th>Material</th><th>Result</th><th>Notes</th><th></th></tr></thead><tbody>${rows || `<tr><td colspan="7" class="meta">Nothing printed yet. Mark a model as printed after you print it.</td></tr>`}</tbody></table></section>`;
}

export function buildDashboard(root: string, cfg: Config, site: string, now = new Date()): void {
  const body = `<h2>Dashboard</h2><div id="limits-live">${limitsHtml(limitsView(cfg, allUsage(root), now))}</div><div id="ideas-live">${ideasHtml(listIdeas(root))}</div><p id="last-run" class="meta"></p>${printedHtml(loadPrinted(printedPath(root)))}`;
  mkdirSync(join(site, "dashboard"), { recursive: true });
  writeFileSync(join(site, "dashboard/index.html"), shell("printforge dashboard", body, "../", { dashboard: true }));
}

/** Dashboard page: limits tracker with green/amber/red, the idea flow, and the printed table with copy buttons. Static HTML built from state/ at deploy time. */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { esc, shell } from "./gallery.ts";
import { listIdeas, type Idea } from "./ideas.ts";
import { limitsView, type LimitsView } from "./limits.ts";
import { loadPrinted, printedPath, rowMarkdown, rowTsv, tableMarkdown, tableTsv, type Printed } from "./printed.ts";
import type { Config } from "./types.ts";
import { loadUsage, usagePath } from "./usage.ts";

const LIGHT = { green: "#2e7d32", amber: "#b26a00", red: "#c62828" } as const;
const LABEL = { green: "GREEN: a manual generate fits in the free zone", amber: "AMBER: a manual generate is possible but close to a limit", red: "RED: do not generate now" } as const;

export function limitsHtml(v: LimitsView): string {
  const rows = v.rows.map((r) => `<tr><td>${esc(r.name)}</td><td>${esc(r.used)}</td><td>${esc(r.limit)}</td><td><span class="tag2 ${r.tag}">${r.tag}</span></td><td class="meta">${esc(r.note)}</td></tr>`).join("");
  return `<section class="page"><h2 style="margin-top:0">Limits</h2>
<div class="light" style="border-color:${LIGHT[v.verdict.light]}"><span class="dot" style="background:${LIGHT[v.verdict.light]}"></span><strong>${LABEL[v.verdict.light]}</strong><ul>${v.verdict.reasons.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
<table class="tbl"><thead><tr><th>Limit</th><th>Used</th><th>Free limit</th><th>Source</th><th>Note</th></tr></thead><tbody>${rows}</tbody></table>
<p class="meta">measured = read from a system or our own log. estimated = our count or a guess, may differ from the real figure. unknown = not read yet. Quota numbers: ${esc(v.source)}. Snapshot at build time ${esc(v.asOf)}.</p></section>`;
}

const evalHtml = (i: Idea) => !i.evaluation ? `<p class="meta">Not evaluated yet.</p>` : (() => {
  const e = i.evaluation;
  return `<table class="tbl"><tbody>
<tr><td>Verdict</td><td><strong>${esc(e.verdict.toUpperCase())}</strong>: ${esc(e.summary)}</td></tr>
<tr><td>Usefulness${e.ai_used ? " (AI opinion)" : ""}</td><td>${e.usefulness.score || "-"} / 5. ${esc(e.usefulness.note)}</td></tr>
<tr><td>Printability${e.ai_used ? " (AI opinion)" : ""}</td><td>${e.printability.score || "-"} / 5. Supports: ${esc(e.printability.supports)}. ${esc(e.printability.note)}</td></tr>
<tr><td>Template fit</td><td>${esc(e.template_fit.note)}</td></tr>
<tr><td>Licence / copy risk</td><td>${esc(e.licence_risk.level)}. ${esc(e.licence_risk.note)}</td></tr>
<tr><td>Duplicates</td><td>${esc(e.duplicates.level)}${e.duplicates.matches.length ? `: ${esc(e.duplicates.matches.join("; "))}` : ""}</td></tr></tbody></table>`;
})();

export function ideasHtml(ideas: Idea[]): string {
  const cards = ideas.filter((i) => i.status !== "rejected").map((i) => {
    const locked = i.status === "approved" || i.status === "generated";
    const canApprove = i.status === "evaluated" && i.evaluation && i.evaluation.verdict !== "stop" && !!i.template;
    const ta = (n: string, v: string, rows = 2) => `<label class="meta">${n}</label><textarea name="${n}" rows="${rows}" ${locked ? "disabled" : ""}>${esc(v)}</textarea>`;
    return `<div class="idea" data-idea="${esc(i.id)}"><div><span class="badge">${esc(i.status)}</span> <span class="meta">${esc(i.source === "owner" ? "your idea" : "AI idea")} &middot; ${esc(i.created.slice(0, 10))} &middot; template: ${esc(i.template ?? "none")}</span></div>
${ta("title", i.title, 1)}${ta("what", i.what)}${ta("why", i.why)}${evalHtml(i)}
<p><button type="button" data-action="evaluate" ${locked ? "disabled" : ""}>${i.evaluation ? "Edit and evaluate again" : "Evaluate"}</button> <button type="button" data-action="approve" ${canApprove ? "" : "disabled"}>Approve and generate</button> <button type="button" data-action="reject" ${locked ? "disabled" : ""}>Discard</button>
<button class="copy" type="button" data-copy="${esc(`${i.title}\n${i.what}\n${i.why}`)}">Copy idea</button>${i.result ? ` <span class="meta">Generated: ${esc(i.result)}</span>` : ""}</p></div>`;
  }).join("");
  return `<section class="page"><h2 style="margin-top:0">Generate new model</h2>
<p class="meta">Step 1: the system proposes an idea as text only. Step 2: you edit it or write your own. Step 3: it is evaluated (usefulness, printability and supports, licence or copy risk, duplicates). Step 4: only after you approve does it generate. Nothing is generated or published before approval.</p>
<p><button type="button" data-action="propose">Propose an idea</button></p>
<label class="meta">Or write your own idea (a sentence or two)</label><textarea id="own-idea" rows="3" placeholder="e.g. a small stand for my phone at 60 degrees"></textarea>
<p><button type="button" data-action="own">Use my idea</button> <span id="api-status" class="meta">The buttons need the generate service (not connected yet); until then use the ideas below read-only.</span></p>
${cards || `<p class="empty">No ideas yet.</p>`}</section>`;
}

export function printedHtml(all: Printed[]): string {
  const rows = all.map((p) => `<tr><td>${esc(p.printed_on)}</td><td>${esc(p.title)}</td><td>${esc(p.template)}</td><td>${esc(p.material)}</td><td>${esc(p.result)}</td><td>${esc(p.notes)}</td><td><button class="copy" type="button" data-copy="${esc(rowTsv(p))}">Copy row</button> <button class="copy" type="button" data-copy="${esc(rowMarkdown(p))}">Row (md)</button></td></tr>`).join("");
  return `<section class="page"><h2 style="margin-top:0">Printed</h2>
<p><button class="copy" type="button" data-copy="${esc(tableTsv(all))}">Copy table</button> <button class="copy" type="button" data-copy="${esc(tableMarkdown(all))}">Copy table (markdown)</button> <span class="meta">Paste into another session. The generator reads this list to avoid repeats and to learn what you print.</span></p>
<table class="tbl"><thead><tr><th>Printed</th><th>Title</th><th>Template</th><th>Material</th><th>Result</th><th>Notes</th><th></th></tr></thead><tbody>${rows || `<tr><td colspan="7" class="meta">Nothing printed yet. Mark a model as printed after you print it.</td></tr>`}</tbody></table></section>`;
}

export function buildDashboard(root: string, cfg: Config, site: string, now = new Date()): void {
  const body = `<h2>Dashboard</h2>${limitsHtml(limitsView(cfg, loadUsage(usagePath(root)), now))}${ideasHtml(listIdeas(root))}${printedHtml(loadPrinted(printedPath(root)))}`;
  mkdirSync(join(site, "dashboard"), { recursive: true });
  writeFileSync(join(site, "dashboard/index.html"), shell("printforge dashboard", body, "../", { dashboard: true }));
}

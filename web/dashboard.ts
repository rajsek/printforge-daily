/** Browser code for the dashboard: copy buttons, and idea actions that call /api/idea. State comes from /api/state (ideas and limits live on the state branch). */
const $ = (id: string): HTMLElement | null => document.getElementById(id);
const flash = (b: HTMLElement, t: string): void => { const o = b.textContent; b.textContent = t; setTimeout(() => (b.textContent = o), 1300); };
const status = (t: string): void => { const s = $("api-status"); if (s) s.textContent = t; };

document.addEventListener("click", async (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLButtonElement>("button");
  if (!b) return;
  if (b.dataset.copy !== undefined) {
    try { await navigator.clipboard.writeText(b.dataset.copy); flash(b, "Copied"); } catch { flash(b, "Copy failed"); }
    return;
  }
  const action = b.dataset.action;
  if (!action) return;
  const card = b.closest<HTMLElement>("[data-idea]");
  const val = (n: string): string => card?.querySelector<HTMLTextAreaElement>(`[name=${n}]`)?.value ?? "";
  const own = (($("own-idea") as HTMLTextAreaElement | null)?.value ?? "").trim();
  const body = action === "own" ? { action: "propose", text: own } : { action, id: card?.dataset.idea ?? "", title: val("title"), what: val("what"), why: val("why") };
  if (action === "own" && !own) { status("Write your idea first."); return; }
  if (action === "approve" && !confirm("Approve this idea? Approving starts a generation run and uses free quota.")) return;
  b.disabled = true;
  try {
    const res = await fetch("/api/idea", { method: "POST", headers: { "Content-Type": "application/json", "X-Printforge": "1" }, body: JSON.stringify(body) });
    const j = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
    status(res.ok ? (j.message ?? "Started.") : (j.error ?? `Request failed (${res.status}). Nothing was changed.`));
    if (res.ok) schedule(6000);
  } catch { status("Could not reach the service. Nothing was changed."); }
  finally { b.disabled = false; }
});

let timer: number | undefined;
function schedule(ms: number): void { if (timer) clearTimeout(timer); timer = window.setTimeout(refresh, ms); }
async function refresh(): Promise<void> {
  try {
    const res = await fetch("/api/state", { headers: { "X-Printforge": "1" } });
    if (!res.ok) { return; }
    const j = (await res.json()) as { limitsHtml: string; ideasHtml: string; running: boolean; lastRun: { at: string; ok: boolean; message: string } | null };
    const typing = document.activeElement instanceof HTMLTextAreaElement;
    if (!typing) { const l = $("limits-live"), i = $("ideas-live"), keep = ($("own-idea") as HTMLTextAreaElement | null)?.value ?? ""; if (l) l.innerHTML = j.limitsHtml; if (i) i.innerHTML = j.ideasHtml; const o = $("own-idea") as HTMLTextAreaElement | null; if (o) o.value = keep; }
    const lr = $("last-run"); if (lr) lr.textContent = j.lastRun ? `Last run ${j.lastRun.at.slice(0, 16).replace("T", " ")} UTC: ${j.lastRun.ok ? "ok" : "problem"}. ${j.lastRun.message}` : "";
    if (j.running) schedule(10000);
  } catch { /* offline or not connected: keep the build-time page */ }
}
void refresh();
export {};

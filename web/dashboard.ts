/** Browser code for the dashboard: copy buttons, and idea actions that call /api/* once the generate service is connected. */
const flash = (b: HTMLElement, t: string): void => { const o = b.textContent; b.textContent = t; setTimeout(() => (b.textContent = o), 1300); };

for (const b of document.querySelectorAll<HTMLButtonElement>("button[data-copy]")) {
  b.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy ?? ""); flash(b, "Copied"); } catch { flash(b, "Copy failed"); }
  });
}

const apiStatus = document.getElementById("api-status");
async function call(path: string, body: unknown): Promise<unknown> {
  const res = await fetch(`/api/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (res.status === 404) throw new Error("The generate service is not connected yet (it needs the GitHub token). Nothing was started.");
  if (!res.ok) throw new Error(`Request failed (${res.status}). Nothing was changed.`);
  return res.json();
}
for (const b of document.querySelectorAll<HTMLButtonElement>("button[data-action]")) {
  b.addEventListener("click", async () => {
    const card = b.closest<HTMLElement>("[data-idea]");
    const id = card?.dataset.idea ?? "";
    const val = (n: string): string => card?.querySelector<HTMLTextAreaElement>(`[name=${n}]`)?.value ?? "";
    const payload = { action: b.dataset.action, id, title: val("title"), what: val("what"), why: val("why"), text: (document.getElementById("own-idea") as HTMLTextAreaElement | null)?.value ?? "" };
    if (b.dataset.action === "approve" && !confirm("Approve this idea? Approving starts a generation run and uses free quota.")) return;
    b.disabled = true;
    try { await call("idea", payload); if (apiStatus) apiStatus.textContent = "Started. Reload in a minute."; }
    catch (e) { if (apiStatus) apiStatus.textContent = (e as Error).message; }
    finally { b.disabled = false; }
  });
}
export {};

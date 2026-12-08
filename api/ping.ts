export async function GET(): Promise<Response> {
  const o: Record<string, string> = {};
  for (const [n, f] of [["usage", () => import("./_lib/usage.js")], ["limits", () => import("./_lib/limits.js")], ["caps", () => import("./_lib/caps.js")], ["html", () => import("./_lib/dashboard-html.js")], ["gh", () => import("./_gh.js")], ["state", () => import("./state.js")]] as const) {
    try { await f(); o[n] = "ok"; } catch (e) { o[n] = String(e).slice(0, 300); }
  }
  return Response.json(o);
}

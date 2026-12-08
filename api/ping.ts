export async function GET(): Promise<Response> {
  const o: Record<string, string> = {};
  for (const [n, f] of [["usage", () => import("./_lib/usage")], ["limits", () => import("./_lib/limits")], ["caps", () => import("./_lib/caps")], ["html", () => import("./_lib/dashboard-html")], ["gh", () => import("./_gh")], ["state", () => import("./state")]] as const) {
    try { await f(); o[n] = "ok"; } catch (e) { o[n] = String(e).slice(0, 300); }
  }
  return Response.json(o);
}

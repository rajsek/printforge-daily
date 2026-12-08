export async function GET(): Promise<Response> {
  const o: Record<string, string> = {};
  for (const [n, f] of [["usage", () => import("../src/usage")], ["usage_ts", () => import("../src/usage.ts")], ["limits", () => import("../src/limits")], ["caps", () => import("../src/caps")]] as const) {
    try { await f(); o[n] = "ok"; } catch (e) { o[n] = String(e).slice(0, 300); }
  }
  return Response.json(o);
}

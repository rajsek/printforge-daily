/** POST /api/idea: validates, checks caps, then starts the idea workflow. It never calls Gemini and never builds a model. */
import { checkRunCaps, checkUsageCaps, needsAi, parseInput } from "../src/caps.ts";
import { cfg, configured, dispatch, listRuns, loadUsage } from "./_gh.ts";

const reply = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

/** Same-origin browser calls only: Origin must match this host, and a custom header must be present (a cross-site form cannot set it). */
export function originProblem(req: Request): string | null {
  const origin = req.headers.get("origin");
  if (!origin || origin !== new URL(req.url).origin) return "bad origin";
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return "bad origin";
  if (req.headers.get("x-printforge") !== "1") return "missing header";
  return null;
}

export async function POST(req: Request): Promise<Response> {
  const bad = originProblem(req);
  if (bad) return reply(403, { error: "Forbidden" });
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) return reply(415, { error: "JSON only" });
  const text = await req.text();
  if (text.length > 4096) return reply(413, { error: "Too large" });
  let raw: unknown; try { raw = JSON.parse(text); } catch { return reply(400, { error: "Bad JSON" }); }
  const p = parseInput(cfg, raw);
  if (!p.input) return reply(400, { error: p.error });
  if (!configured()) return reply(503, { error: "The generate service is not configured yet. Nothing was started." });
  try {
    const now = new Date();
    const runCaps = checkRunCaps(cfg, await listRuns(), now);
    if (!runCaps.ok) return reply(runCaps.status, { error: runCaps.reason });
    const useCaps = checkUsageCaps(cfg, await loadUsage(), now, needsAi(p.input.action) || p.input.action === "approve");
    if (!useCaps.ok) return reply(useCaps.status, { error: useCaps.reason });
    if (!(await dispatch(p.input as unknown as Record<string, string>))) return reply(502, { error: "Could not start the run. Nothing was changed." });
    return reply(202, { ok: true, message: "Started. The list refreshes when the run finishes (about a minute)." });
  } catch { return reply(502, { error: "GitHub is not reachable right now. Nothing was changed." }); }
}
export const GET = () => reply(405, { error: "POST only" });

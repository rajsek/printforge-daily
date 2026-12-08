/** GET /api/state: the ideas, limits and last run, rendered as HTML fragments for the dashboard. Read only. */
import { ideasHtml, limitsHtml } from "../src/dashboard-html.ts";
import { limitsView } from "../src/limits.ts";
import { cfg, configured, listRuns, loadIdeas, loadLastRun, loadUsage } from "./_gh.ts";

const reply = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "private, s-maxage=5" } });

export async function GET(): Promise<Response> {
  if (!configured()) return reply(503, { error: "The generate service is not configured yet." });
  try {
    const [usage, ideas, lastRun, runs] = await Promise.all([loadUsage(), loadIdeas(), loadLastRun(), listRuns()]);
    const open = runs.some((r) => ["queued", "in_progress", "waiting", "requested", "pending"].includes(r.status));
    return reply(200, { limitsHtml: limitsHtml(limitsView(cfg, usage, new Date())), ideasHtml: ideasHtml(ideas), lastRun, running: open, asOf: new Date().toISOString() });
  } catch { return reply(502, { error: "GitHub is not reachable right now." }); }
}
export const POST = () => reply(405, { error: "GET only" });

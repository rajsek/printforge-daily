/** Limits tracker: what is measured, what is estimated, and whether a manual "generate" fits in the free zone without eating the scheduled runs' reserve. */
import type { Config } from "../../src/types";
import { dayIn, type UsageEntry } from "./usage.js";

export type Tag = "measured" | "estimated" | "unknown";
export type Light = "green" | "amber" | "red";
export interface Row { name: string; used: string; limit: string; tag: Tag; note: string }
export interface Verdict { light: Light; reasons: string[] }
export interface LimitsView { rows: Row[]; verdict: Verdict; asOf: string; source: string }

const OK_STATUS = (s: number) => s >= 200 && s < 300;

export function limitsView(cfg: Config, usage: UsageEntry[], now: Date): LimitsView {
  const L = cfg.limits, tz = L.gemini.reset_timezone, today = dayIn(now.toISOString(), tz);
  const gem = usage.filter((u): u is Extract<UsageEntry, { kind: "gemini" }> => u.kind === "gemini" && dayIn(u.ts, tz) === today);
  const rows: Row[] = [];
  const callsFor = (m: string) => gem.filter((u) => u.model === m).length; // every HTTP call counts toward quota, including 429 and 503
  const reasons: string[] = [];
  let light: Light = "green";
  const worsen = (l: Light, why: string) => { reasons.push(why); if (l === "red" || (l === "amber" && light === "green")) light = l; };

  for (const [m, lim] of Object.entries(L.gemini.models))
    rows.push({ name: `${m} calls today`, used: String(callsFor(m)), limit: `${lim.rpd}/day, ${lim.rpm}/min`, tag: "estimated",
      note: "Our own count only (quota is per project; calls made elsewhere with this key are not seen). Day resets midnight Pacific." });

  // Scheduled-run reserve on the primary model.
  const primary = cfg.gemini.model, pl = L.gemini.models[primary];
  const day = new Date(now.toLocaleString("en-US", { timeZone: tz })).getDay(); // 0 = Sunday
  const scheduledToday = L.reserve.scheduled_weekdays.includes(day);
  const primaryLeft = pl ? pl.rpd - callsFor(primary) : 0;
  const need = L.reserve.scheduled_calls_on_primary_model;
  // Manual runs use the manual models. If one ever has to use the primary model, it must not dip below the reserve.
  const manual = cfg.gemini.manual_models.find((m) => L.gemini.models[m]);
  const ml = manual ? L.gemini.models[manual] : undefined;
  if (!ml) worsen("red", "no manual model has a known free limit in config");
  else {
    const left = ml.rpd - callsFor(manual!), want = L.reserve.generate_calls_per_idea;
    if (left < want) worsen("red", `${manual}: only ${left} calls left today, one idea needs about ${want}`);
    else if (left < want * 5) worsen("amber", `${manual}: ${left} calls left today (one idea needs about ${want})`);
  }
  if (scheduledToday && primaryLeft < need) worsen("red", `scheduled run today needs ${need} calls on ${primary}, only ${primaryLeft} left`);
  else if (primaryLeft < need * 2) worsen("amber", `${primary} has ${primaryLeft} of ${pl?.rpd} calls left today (scheduled run needs ${need})`);

  // Minutes: estimated from our own run log (GitHub's real number needs the Actions API and a token).
  const month = now.toISOString().slice(0, 7);
  const act = usage.filter((u): u is Extract<UsageEntry, { kind: "actions" }> => u.kind === "actions" && u.ts.startsWith(month));
  const usedMin = act.reduce((s, u) => s + u.minutes_est, 0);
  const R = L.reserve, A = L.actions;
  const reservedMin = R.scheduled_runs_per_month * A.est_minutes_scheduled_run + R.ci_runs_per_month * A.est_minutes_ci_run;
  const freeMin = A.free_minutes_per_month - reservedMin - usedMin;
  rows.push({ name: "Actions minutes this month", used: `${usedMin} (logged runs)`, limit: `${A.free_minutes_per_month} free, ${reservedMin} reserved for scheduled runs and CI`, tag: "estimated",
    note: `Estimate from our run log and per-run guesses; GitHub's real figure is not read yet. ${A.source}` });
  if (freeMin < A.est_minutes_generate_run) worsen("red", `about ${Math.max(0, Math.round(freeMin))} Actions minutes left after the reserve (estimate)`);
  else if (freeMin < A.est_minutes_generate_run * 10) worsen("amber", `about ${Math.round(freeMin)} Actions minutes left after the reserve (estimate)`);

  rows.push({ name: "Vercel deploys today", used: "not measured", limit: `${L.vercel.deploys_per_day}/day`, tag: "unknown", note: `Needs the Vercel API; not read yet. Expected use is a few per day. ${L.vercel.source}` });
  rows.push({ name: "Vercel deploys reserved for scheduled runs", used: "-", limit: `${R.deploys_per_day} of ${L.vercel.deploys_per_day}`, tag: "estimated", note: "Each push to main redeploys; a manual generate adds one." });
  const failed = gem.filter((u) => !OK_STATUS(u.status)).length;
  rows.push({ name: "Gemini failed calls today (429/503/timeouts)", used: String(failed), limit: "-", tag: "measured", note: "Counted from our own log." });
  if (!reasons.length) reasons.push("within free limits and the scheduled-run reserve (estimates, see tags)");
  return { rows, verdict: { light, reasons }, asOf: now.toISOString(), source: L.gemini.measured_from };
}

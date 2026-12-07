/** Event calendar (off by default, week 2). Returns a GENERIC theme for the nearest event inside the lead window. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Config } from "./types.ts";

export function upcomingTheme(cfg: Config, today: string, root: string): string | null {
  const c = cfg.calendar;
  if (!c.enabled) return null;
  const data = JSON.parse(readFileSync(join(root, c.events_file), "utf8")) as { events: { date: string; generic_theme: string }[] };
  const day = 86_400_000, t = Date.parse(today);
  const due = data.events.filter((e) => { const d = Date.parse(e.date); return d >= t + c.lead_days_min * day && d <= t + c.lead_days_max * day; }).sort((a, b) => a.date.localeCompare(b.date));
  return due[0]?.generic_theme ?? null;
}

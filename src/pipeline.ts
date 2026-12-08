/** One run: pick template -> get parameters -> compile -> validate -> repair on failure -> stage. */
import { join } from "node:path";
import * as calendar from "./calendar.ts";
import { checkListing } from "./content.ts";
import * as history from "./history.ts";
import { loadPrinted, printedPath, promptLines } from "./printed.ts";
import { LlmUnavailable, type Proposer } from "./llm.ts";
import { parseAsciiStl } from "./mesh.ts";
import { writeBundle } from "./package.ts";
import { renderPreview } from "./render.ts";
import { ScadError, renderPart } from "./scad.ts";
import { ParamError, defaults, loadTemplates, validateParams } from "./templates.ts";
import type { Config, Proposal } from "./types.ts";
import { validateModel } from "./validate.ts";

/** The LLM could not be reached. Nothing is staged and nothing is wrong with the repo: skip today. */
export class RunSkipped extends Error {}
export class RunFailed extends Error {}

export interface RunOptions { cfg: Config; root: string; today: string; proposer?: Proposer; templateName?: string; idea?: string; log?: (s: string) => void }

export async function run(o: RunOptions): Promise<string> {
  const { cfg, root, today } = o, log = o.log ?? console.log;
  const templates = loadTemplates(join(root, cfg.paths.templates));
  const histPath = join(root, cfg.paths.history), entries = history.load(histPath);
  let name = o.templateName;
  if (!name) {
    // Strict variety: never the same kind of object twice in unique_kind_days. If every kind was used, skip the run (nothing staged) rather than repeat.
    const fresh = history.freshTemplates(entries, [...templates.keys()], today, cfg.dedup.unique_kind_days);
    if (!fresh.length) throw new RunSkipped(`every kind of object was already staged in the last ${cfg.dedup.unique_kind_days} days (${[...templates.keys()].join(", ")}); nothing staged to avoid a repeat. Add a new template or free-form generate for more variety.`);
    name = history.leastUsedTemplate(entries, fresh, today);
  }
  const t = templates.get(name);
  if (!t) throw new RunFailed(`unknown template '${name}'`);
  const theme = o.idea ? `Build this owner-approved idea (stay within the template): ${o.idea}` : calendar.upcomingTheme(cfg, today, root);
  const titles = history.recent(entries, today, cfg.dedup.window_days).map((e) => e.title);
  const printed = promptLines(loadPrinted(printedPath(root)));
  const problems: string[] = [], log_: string[] = [];
  log(`template=${name} theme=${theme ?? "none"} mode=${o.proposer ? "gemini" : "offline"}`);
  for (let attempt = 1; attempt <= cfg.repair.max_attempts; attempt++) {
    try {
      const proposal: Proposal = o.proposer ? await o.proposer(t, titles, theme, problems, printed) : { params: defaults(t), ...t.schema.offline };
      const params = validateParams(t, proposal.params ?? {});
      const bad = checkListing(proposal, cfg);
      if (bad.length) throw new ParamError(bad.join("; "));
      if (history.isDuplicate(entries, name, params, today, cfg.dedup.window_days)) throw new ParamError(`identical to a model staged in the last ${cfg.dedup.window_days} days, change the parameters`);
      const stls: Record<string, string> = {};
      for (const p of t.schema.parts) stls[p.name] = await renderPart(t, params, p.name, cfg.openscad.timeout_seconds * 1000);
      const meshes = Object.fromEntries(Object.entries(stls).map(([k, v]) => [k, parseAsciiStl(v)]));
      const report = validateModel(t, meshes, cfg);
      if (report.errors.length) throw new ParamError(report.errors.join("; "));
      const out = writeBundle({ root, cfg, today, template: t, params, listing: proposal, stls, preview: renderPreview(meshes, proposal.title), report });
      history.append(histPath, { date: today, template: name, params: history.normalise(params), title: proposal.title });
      log(`staged ${out} after ${attempt} attempt(s)`);
      return out;
    } catch (e) {
      if (e instanceof LlmUnavailable) throw new RunSkipped(e.message);
      if (!(e instanceof ParamError || e instanceof ScadError)) throw e;
      problems.splice(0, problems.length, e.message);
      log_.push(`attempt ${attempt}: ${e.message}`);
      log(log_[log_.length - 1]);
    }
  }
  throw new RunFailed(`all attempts failed: ${log_.join(" | ")}`);
}

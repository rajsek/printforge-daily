import { loadConfig, ROOT } from "./config.ts";
import { Budget, geminiProposer } from "./llm.ts";
import { buildGallery } from "./gallery.ts";
import { listBundles, refreshBundle } from "./refresh.ts";
import { RunFailed, RunSkipped, run } from "./pipeline.ts";

const args = process.argv.slice(2);
const flag = (n: string) => args.includes(`--${n}`);
const opt = (n: string) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };

async function main(): Promise<number> {
  const cfg = loadConfig(opt("config"));
  if (args[0] === "refresh") {
    for (const d of listBundles(ROOT, cfg)) { const r = refreshBundle(ROOT, cfg, d); console.log(`${d}: licence ${r.licence}${r.changed ? " (updated)" : ""}`); }
    return 0;
  }
  if (args[0] === "gallery") {
    for (const d of listBundles(ROOT, cfg)) refreshBundle(ROOT, cfg, d);
    const items = buildGallery(ROOT, cfg);
    console.log(`gallery built: ${items.length} models in ${cfg.paths.site}/`);
    return 0;
  }
  if (args[0] !== "run") { console.error("usage: cli.ts run [--offline] [--template NAME] [--date YYYY-MM-DD] [--config PATH] | refresh | gallery"); return 2; }
  const today = opt("date") ?? new Date().toISOString().slice(0, 10);
  const proposer = flag("offline") ? undefined : geminiProposer(cfg, new Budget(cfg.gemini.max_calls_per_run));
  try { await run({ cfg, root: ROOT, today, proposer, templateName: opt("template") }); return 0; }
  catch (e) {
    if (e instanceof RunSkipped) { console.log(`::warning::run skipped, nothing staged: ${e.message}`); return 0; }
    if (e instanceof RunFailed) { console.error(`::error::${e.message}`); return 1; }
    throw e;
  }
}
main().then((c) => process.exit(c));

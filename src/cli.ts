import { loadConfig, ROOT } from "./config.ts";
import { Budget, geminiProposer } from "./llm.ts";
import { logUsage, usagePath } from "./usage.ts";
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
  if (args[0] === "rebuild") {
    const { rebuild } = await import("./rebuild.ts");
    for (const d of listBundles(ROOT, cfg)) console.log(`rebuilt ${await rebuild(ROOT, cfg, d)}`);
    return 0;
  }
  if (args[0] === "compat") {
    const { compat } = await import("./compat.ts"); const { loadTemplates } = await import("./templates.ts"); const { join } = await import("node:path");
    const bin = process.env.OPENSCAD_BIN;
    if (!bin) throw new Error("set OPENSCAD_BIN to an official OpenSCAD 2021.01 binary");
    const only = args[1];
    let bad = 0;
    for (const [name, t] of loadTemplates(join(ROOT, cfg.paths.templates))) {
      if (only && only !== name) continue;
      for (const r of await compat(t, bin)) { if (!r.ok) bad++; console.log(`${r.ok ? "ok  " : "FAIL"} ${name} | ${r.label} | ${r.part} | ${r.path} | ${r.detail}`); }
    }
    return bad ? 1 : 0;
  }
  if (args[0] === "sweep") {
    const { sweep } = await import("./sweep.ts");
    const { loadTemplates } = await import("./templates.ts");
    const { join } = await import("node:path");
    const all = loadTemplates(join(ROOT, cfg.paths.templates));
    const only = opt("template"), n = Number(opt("random") ?? 12), seed = Number(opt("seed") ?? 1);
    let failed = 0, total = 0;
    for (const t of all.values()) {
      if (only && t.name !== only) continue;
      const sh = (opt("shard") ?? "0/1").split("/").map(Number) as [number, number];
      const res = await sweep(t, cfg, n, seed, console.log, sh);
      total += res.length; failed += res.filter((r) => !r.ok).length;
    }
    console.log(`sweep: ${total - failed}/${total} points passed`);
    return failed ? 1 : 0;
  }
  if (args[0] === "printed") {
    const { addPrinted, loadPrinted, printedPath, tableMarkdown } = await import("./printed.ts");
    if (args[1] === "add") {
      const slug = opt("slug") ?? "", all = loadPrinted(printedPath(ROOT));
      const meta = listBundles(ROOT, cfg).includes(slug) ? JSON.parse((await import("node:fs")).readFileSync(`${ROOT}/${cfg.paths.staged}/${slug}/metadata.json`, "utf8")) : null;
      if (!meta) throw new Error(`unknown staged model '${slug}'`);
      addPrinted(printedPath(ROOT), { slug, title: meta.title, template: meta.template, printed_on: opt("date") ?? new Date().toISOString().slice(0, 10), material: opt("material") ?? "PLA", result: (opt("result") ?? "ok") as "ok", notes: opt("notes") ?? "", params: meta.params });
      console.log(`marked printed: ${slug} (${all.length + 1} rows)`);
    } else console.log(tableMarkdown(loadPrinted(printedPath(ROOT))));
    return 0;
  }
  if (args[0] === "idea") {
    const ideas = await import("./ideas.ts"), { geminiJson } = await import("./llm.ts");
    const budget = new Budget(cfg.gemini.manual_max_calls, (e) => logUsage(usagePath(ROOT), { ts: new Date().toISOString(), kind: "gemini", ...e }));
    const llm: import("./ideas.ts").JsonFn = (c) => geminiJson(cfg, budget, c);
    const id = opt("id") ?? "", cmd = args[1];
    if (cmd === "list") { for (const i of ideas.listIdeas(ROOT)) console.log(`${i.id} [${i.status}] ${i.title}${i.evaluation ? ` (${i.evaluation.verdict})` : ""}`); return 0; }
    if (cmd === "propose") { console.log(JSON.stringify(await ideas.proposeIdea(cfg, ROOT, llm, { ownerText: opt("text") }), null, 2)); return 0; }
    if (cmd === "edit") { console.log(JSON.stringify(ideas.editIdea(ROOT, id, { ...(opt("title") ? { title: opt("title")! } : {}), ...(opt("what") ? { what: opt("what")! } : {}), ...(opt("why") ? { why: opt("why")! } : {}) }), null, 2)); return 0; }
    if (cmd === "evaluate") { console.log(JSON.stringify(await ideas.evaluateIdea(cfg, ROOT, id, llm), null, 2)); return 0; }
    if (cmd === "approve") { console.log(JSON.stringify(ideas.approveIdea(ROOT, id), null, 2)); return 0; }
    if (cmd === "generate") {
      const i = ideas.getIdea(ROOT, id);
      if (i.status !== "approved") throw new Error(`idea is '${i.status}': only an approved idea can be generated`);
      logUsage(usagePath(ROOT), { ts: new Date().toISOString(), kind: "actions", workflow: "generate", minutes_est: cfg.limits.actions.est_minutes_generate_run });
      const gcfg = { ...cfg, gemini: { ...cfg.gemini, model: cfg.gemini.manual_models[0], fallback_models: cfg.gemini.manual_models.slice(1) } };
      const out = await run({ cfg: gcfg, root: ROOT, today: new Date().toISOString().slice(0, 10), proposer: geminiProposer(gcfg, budget), templateName: i.template!, idea: `${i.title}: ${i.what}` });
      ideas.markGenerated(ROOT, id, out.split("/").pop()!); console.log(`generated ${out}`); return 0;
    }
    console.error("usage: cli.ts idea list|propose [--text T]|edit --id I [--title --what --why]|evaluate --id I|approve --id I|generate --id I"); return 2;
  }
  if (args[0] === "gallery") {
    for (const d of listBundles(ROOT, cfg)) refreshBundle(ROOT, cfg, d);
    const items = buildGallery(ROOT, cfg);
    console.log(`gallery built: ${items.length} models in ${cfg.paths.site}/`);
    return 0;
  }
  if (args[0] !== "run") { console.error("usage: cli.ts run [--offline] [--template NAME] [--date YYYY-MM-DD] [--config PATH] | refresh | gallery"); return 2; }
  const today = opt("date") ?? new Date().toISOString().slice(0, 10);
  const proposer = flag("offline") ? undefined : geminiProposer(cfg, new Budget(cfg.gemini.max_calls_per_run, (e) => logUsage(usagePath(ROOT), { ts: new Date().toISOString(), kind: "gemini", ...e })));
  if (!flag("offline")) logUsage(usagePath(ROOT), { ts: new Date().toISOString(), kind: "actions", workflow: "daily-stage", minutes_est: cfg.limits.actions.est_minutes_scheduled_run });
  try { await run({ cfg, root: ROOT, today, proposer, templateName: opt("template") }); return 0; }
  catch (e) {
    if (e instanceof RunSkipped) { console.log(`::warning::run skipped, nothing staged: ${e.message}`); return 0; }
    if (e instanceof RunFailed) { console.error(`::error::${e.message}`); return 1; }
    throw e;
  }
}
main().then((c) => process.exit(c));

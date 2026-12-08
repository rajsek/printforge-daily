import { loadConfig, ROOT } from "./config.ts";
import { Budget, geminiProposer } from "./llm.ts";
import { allUsage, logUsage, manualUsagePath, stateDir, usagePath } from "../api/_lib/usage.ts";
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
  if (args[0] === "caps" || args[0] === "idea-run") {
    // Entry point for the idea workflow. Inputs come from environment variables, never from a shell string.
    const caps = await import("../api/_lib/caps.ts"), ideas = await import("./ideas.ts"), { geminiJson } = await import("./llm.ts"), fs = await import("node:fs"), path = await import("node:path");
    const p = caps.parseInput(cfg, { action: process.env.IDEA_ACTION, id: process.env.IDEA_ID, title: process.env.IDEA_TITLE, what: process.env.IDEA_WHAT, why: process.env.IDEA_WHY, text: process.env.IDEA_TEXT });
    const note = (ok: boolean, message: string) => { fs.mkdirSync(stateDir(ROOT), { recursive: true }); fs.writeFileSync(path.join(stateDir(ROOT), "last-run.json"), JSON.stringify({ at: new Date().toISOString(), action: process.env.IDEA_ACTION ?? "", ok, message }, null, 2) + "\n"); };
    if (!p.input) { note(false, p.error ?? "bad input"); console.log(`::error::${p.error}`); return 1; }
    const now = new Date(), cr = caps.checkUsageCaps(cfg, allUsage(ROOT), now, caps.needsAi(p.input.action) || p.input.action === "approve");
    if (!cr.ok) { note(false, `Refused, nothing spent: ${cr.reason}`); console.log(`::warning::${cr.reason}`); return args[0] === "caps" ? 1 : 0; }
    if (args[0] === "caps") return 0;
    const i = p.input, budget = new Budget(caps.manualCallsLeft(cfg, allUsage(ROOT), now), (e) => logUsage(manualUsagePath(ROOT), { ts: new Date().toISOString(), kind: "gemini", ...e }));
    const llm: import("./ideas.ts").JsonFn = (c) => geminiJson(cfg, budget, c);
    logUsage(manualUsagePath(ROOT), { ts: now.toISOString(), kind: "actions", workflow: "idea", minutes_est: cfg.limits.actions.est_minutes_generate_run });
    try {
      if (i.action === "propose") { const r = await ideas.proposeIdea(cfg, ROOT, llm, { ownerText: i.text || undefined }); note(true, `Proposed: ${r.title}`); }
      else if (i.action === "evaluate") {
        if (i.title || i.what || i.why) ideas.editIdea(ROOT, i.id, { ...(i.title ? { title: i.title } : {}), ...(i.what ? { what: i.what } : {}), ...(i.why ? { why: i.why } : {}) });
        const r = await ideas.evaluateIdea(cfg, ROOT, i.id, llm); note(true, `Evaluated: verdict ${r.evaluation?.verdict}`);
      } else if (i.action === "reject") { ideas.rejectIdea(ROOT, i.id); note(true, "Discarded"); }
      else if (i.action === "approve") {
        ideas.approveIdea(ROOT, i.id); const g = ideas.getIdea(ROOT, i.id);
        const gcfg = { ...cfg, gemini: { ...cfg.gemini, model: cfg.gemini.manual_models[0], fallback_models: cfg.gemini.manual_models.slice(1) } };
        const out = await run({ cfg: gcfg, root: ROOT, today: now.toISOString().slice(0, 10), proposer: geminiProposer(gcfg, budget), templateName: g.template!, idea: `${g.title}: ${g.what}` });
        ideas.markGenerated(ROOT, i.id, out.split("/").pop()!); note(true, `Generated ${out.split("/").pop()}`);
      }
      return 0;
    } catch (e) {
      const msg = e instanceof RunSkipped ? `Skipped, quota or outage: ${e.message}` : (e as Error).message.slice(0, 300);
      note(false, msg); console.log(`::warning::${msg}`); return e instanceof RunSkipped || e instanceof RunFailed || /idea|evaluate|template/.test(msg) ? 0 : 1;
    }
  }
  if (args[0] === "idea") {
    const ideas = await import("./ideas.ts"), { geminiJson } = await import("./llm.ts");
    const { manualCallsLeft } = await import("../api/_lib/caps.ts");
    const budget = new Budget(manualCallsLeft(cfg, allUsage(ROOT), new Date()), (e) => logUsage(manualUsagePath(ROOT), { ts: new Date().toISOString(), kind: "gemini", ...e }));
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
      logUsage(manualUsagePath(ROOT), { ts: new Date().toISOString(), kind: "actions", workflow: "generate", minutes_est: cfg.limits.actions.est_minutes_generate_run });
      const gcfg = { ...cfg, gemini: { ...cfg.gemini, model: cfg.gemini.manual_models[0], fallback_models: cfg.gemini.manual_models.slice(1) } };
      const out = await run({ cfg: gcfg, root: ROOT, today: new Date().toISOString().slice(0, 10), proposer: geminiProposer(gcfg, budget), templateName: i.template!, idea: `${i.title}: ${i.what}` });
      ideas.markGenerated(ROOT, id, out.split("/").pop()!); console.log(`generated ${out}`); return 0;
    }
    if (cmd === "reject") { console.log(JSON.stringify(ideas.rejectIdea(ROOT, id), null, 2)); return 0; }
    console.error("usage: cli.ts idea list|propose [--text T]|edit --id I [--title --what --why]|evaluate --id I|approve --id I|generate --id I"); return 2;
  }
  if (args[0] === "freeform") {
    // freeform --idea "text" [--date YYYY-MM-DD]. Makes ONE preview (never published, never in the publish guide).
    const { generateFreeform } = await import("./freeform.ts");
    const { capCheck, kindTaken, logAttempt, writePreview } = await import("./previews.ts");
    const cfg = loadConfig(), get = (f: string) => { const k = args.indexOf(f); return k >= 0 ? args[k + 1] : undefined; };
    const idea = get("--idea"), today = get("--date") ?? new Date().toISOString().slice(0, 10);
    if (!idea) { console.error('usage: cli.ts freeform --idea "text" [--date YYYY-MM-DD]'); return 2; }
    const cap = capCheck(ROOT, cfg, today);
    if (!cap.ok) { console.log(`::warning::${cap.reason}`); return 0; }
    const logu = (e: { model: string; status: number; purpose: string }) => logUsage(usagePath(ROOT), { ts: new Date().toISOString(), kind: "gemini", ...e });
    const r = await generateFreeform({ cfg, idea, budget: new Budget((cfg.freeform.max_retries + 1) * 2, logu), models: get("--models")?.split(",") ?? cfg.freeform.models, maxRetries: cfg.freeform.max_retries, log: console.log });
    logAttempt(ROOT, { date: today, idea, ok: r.ok, calls: r.calls, attempts: r.attempts, kind: r.sale?.kind });
    if (!r.ok) { console.log(`::warning::free-form failed after ${r.attempts} attempt(s): ${r.failures.at(-1) ?? "no result"}`); return 0; }
    if (r.sale && kindTaken(ROOT, cfg, r.sale.kind, today)) { console.log(`::warning::kind '${r.sale.kind}' already made in the last ${cfg.dedup.unique_kind_days} days; not saved (variety rule)`); return 0; }
    console.log(`preview written: ${writePreview(ROOT, cfg, today, r)} after ${r.attempts} attempt(s), ${r.calls} call(s)`);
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

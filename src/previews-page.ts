/** Static pages for free-form previews: picture, sale estimates, supports advice, and the AI-written warning. STL and .scad stay in the repo. */
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { esc, shell } from "./gallery.ts";
import { loadPreviews } from "./previews.ts";
import type { Config } from "./types.ts";

interface Cost { grams: number; print_hours: number; unit_cost_inr: number; shipping_inr: [number, number]; margin_inr: [number, number]; assumptions: string }
interface Sale { buyer: string; price_min_inr: number; price_max_inr: number; colours: string[]; personalisation: string; source: string }

export function buildPreviewPages(root: string, cfg: Config, site: string): number {
  const items = loadPreviews(root, cfg).sort((a, b) => b.meta.date.localeCompare(a.meta.date));
  const base = join(site, "previews"); mkdirSync(base, { recursive: true });
  const cards = items.map(({ dir, meta }) => {
    const out = join(base, dir); mkdirSync(out, { recursive: true });
    copyFileSync(join(root, cfg.freeform.previews_dir, dir, "preview.png"), join(out, "preview.png"));
    const s = meta.sale as Sale, c = meta.cost as Cost, adv = meta.supports_advice;
    const body = `<div class="page"><p><a href="../">Previews</a> &middot; <a href="../../">Gallery</a></p><h1>${esc(meta.title)}</h1><p class="meta"><span class="badge">PREVIEW: AI-written, not approved</span> ${esc(meta.date)} &middot; kind: ${esc(meta.kind)}</p>
<img class="hero" src="preview.png" alt="Rendered preview of ${esc(meta.title)}"><p class="meta">A render, not a photo.</p>
<div class="field"><h2>Description</h2><pre>${esc(meta.description)}</pre></div>
<div class="field"><h2>Sale fit (estimates, ${esc(s.source)})</h2><pre>${esc(`Buyer: ${s.buyer}\nPrice range: ${s.price_min_inr} to ${s.price_max_inr} INR\nEstimated cost to make: about ${c.unit_cost_inr} INR (${c.grams} g, about ${c.print_hours} h)\nShipping: ${c.shipping_inr[0]} to ${c.shipping_inr[1]} INR per parcel\nEstimated margin per sale: ${c.margin_inr[0]} to ${c.margin_inr[1]} INR\nColours: ${s.colours.join(", ") || "any"}\nPersonalisation: ${s.personalisation}\n\n${c.assumptions}`)}</pre></div>
<div class="field"><h2>Supports and orientation (estimates)</h2><pre>${esc(adv.join("\n"))}</pre></div>
<div class="field"><h2>Read before trusting this</h2><pre>${esc(meta.disclosure)}</pre></div>
<p class="meta">Files (STL, OpenSCAD) are in the private repo under ${esc(cfg.freeform.previews_dir)}/${esc(dir)}/. Not in the publish guide until the owner approves it a second time.</p></div>`;
    writeFileSync(join(out, "index.html"), shell(meta.title, body, "../../"));
    return `<a class="card" href="${esc(dir)}/"><img src="${esc(dir)}/preview.png" alt=""><div><h3>${esc(meta.title)}</h3><p class="meta">${esc(meta.kind)} &middot; ${esc(String(s.price_min_inr))}-${esc(String(s.price_max_inr))} INR (est.) &middot; <span class="badge">preview</span></p></div></a>`;
  });
  writeFileSync(join(base, "index.html"), shell("printforge previews", `<h1>Free-form previews</h1><p class="meta">AI-written models held for your review. Nothing here is approved or published.</p><div class="grid">${cards.join("") || '<p class="empty">No previews yet.</p>'}</div>`, "../"));
  return items.length;
}

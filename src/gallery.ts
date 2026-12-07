/** Builds a host-neutral static gallery into cfg.paths.site. Previews and publish guides only; STL files stay in the repo. */
import { zip } from "./zip.ts";
import { buildDashboard } from "./dashboard.ts";
import { copyFileSync, readdirSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./config.ts";
import { AI_DISCLOSURE, CHECKLIST } from "./guide.ts";
import { resolveLicence } from "./licence.ts";
import { listBundles } from "./refresh.ts";
import type { Config } from "./types.ts";

export type Status = "staged" | "printed" | "uploaded";
export interface GalleryItem {
  slug: string; title: string; description: string; tags: string[]; template: string; date: string;
  licence: string; licence_id: string; status: Status; note: string; image: string; page: string;
}

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function readStatus(root: string, cfg: Config): Record<string, { status: Status; note?: string }> {
  const p = join(root, cfg.paths.status);
  return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : {};
}

const CSS = `:root{--bg:#f6f7f9;--fg:#1c2330;--mut:#667085;--card:#fff;--line:#e3e7ee;--acc:#2455d6}
*{box-sizing:border-box}body{margin:0;font:15px/1.5 system-ui,sans-serif;background:var(--bg);color:var(--fg)}
header{padding:18px 24px;background:#fff;border-bottom:1px solid var(--line)}h1{margin:0;font-size:20px}header p{margin:2px 0 0;color:var(--mut);font-size:13px}
main{max-width:1100px;margin:0 auto;padding:20px 24px 60px}
.bar{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px}.bar input,.bar select{padding:9px 11px;border:1px solid var(--line);border-radius:8px;font:inherit;background:#fff}.bar input{flex:1;min-width:220px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:16px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;overflow:hidden;text-decoration:none;color:inherit;display:block}.card:hover{border-color:var(--acc)}
.card img{width:100%;aspect-ratio:4/3;object-fit:contain;background:#eef1f6;display:block}.card>div{padding:12px 14px}.card h3{margin:0 0 4px;font-size:15px}
.meta{color:var(--mut);font-size:12.5px}.tag{display:inline-block;background:#eef1f6;border-radius:99px;padding:1px 8px;margin:2px 4px 0 0;font-size:12px}
.badge{display:inline-block;border-radius:6px;padding:1px 7px;font-size:12px;background:#fff3cd}.badge.printed{background:#d1ecf1}.badge.uploaded{background:#d4edda}
.empty{color:var(--mut);padding:30px 0}
.page{background:#fff;border:1px solid var(--line);border-radius:12px;padding:20px;margin-top:14px}.page img.hero{max-width:100%;border-radius:8px;background:#eef1f6}
.field{margin:16px 0}.field h2{font-size:13px;text-transform:uppercase;letter-spacing:.04em;color:var(--mut);margin:0 0 6px;display:flex;gap:10px;align-items:center}
.field pre{white-space:pre-wrap;margin:0;background:#f6f7f9;border:1px solid var(--line);border-radius:8px;padding:10px 12px;font:inherit}
button.copy{font:12px system-ui;padding:2px 9px;border:1px solid var(--line);border-radius:6px;background:#fff;cursor:pointer}
#viewer canvas{width:100%;display:block;border-radius:8px;background:#eef1f6;touch-action:none}.vmsg{margin:6px 0 0}
.tbl{border-collapse:collapse;width:100%;font-size:13.5px}.tbl th,.tbl td{border-bottom:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:top}
.tag2{border-radius:6px;padding:1px 7px;font-size:12px;background:#eef1f6}.tag2.measured{background:#d4edda}.tag2.estimated{background:#fff3cd}.tag2.unknown{background:#e2e3e5}
.light{border:2px solid;border-radius:10px;padding:10px 14px;margin-bottom:14px}.light ul{margin:6px 0 0;padding-left:18px}.dot{display:inline-block;width:12px;height:12px;border-radius:50%;margin-right:8px}
.idea{border:1px solid var(--line);border-radius:10px;padding:12px;margin:12px 0}textarea{width:100%;font:inherit;border:1px solid var(--line);border-radius:8px;padding:8px;margin:2px 0 8px}
button{font:inherit;padding:6px 12px;border:1px solid var(--line);border-radius:8px;background:#fff;cursor:pointer}button:disabled{opacity:.45;cursor:not-allowed}
a{color:var(--acc)}ul.check{list-style:none;padding:0}ul.check li{margin:6px 0}`;

export interface ShellOpts { viewer?: boolean; dashboard?: boolean }
export const shell = (title: string, body: string, root = "", o: ShellOpts = {}) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${esc(title)}</title><style>${CSS}</style>${o.viewer ? `<script type="importmap">{"imports":{"three":"${root}vendor/three.module.min.js"}}</script>` : ""}</head><body><header><h1><a href="${root}./" style="color:inherit;text-decoration:none">printforge gallery</a></h1><p>Private. Staged models only, nothing here is published. &middot; <a href="${root}./">Gallery</a> &middot; <a href="${root}dashboard/">Dashboard</a></p></header><main>${body}</main><script type="module" src="${root}app.js"></script>${o.viewer ? `<script type="module" src="${root}viewer.js"></script>` : ""}${o.dashboard ? `<script type="module" src="${root}dashboard.js"></script>` : ""}</body></html>`;

function field(label: string, text: string, copy = true): string {
  return `<div class="field"><h2>${esc(label)}${copy ? `<button class="copy" type="button">Copy</button>` : ""}</h2><pre>${esc(text)}</pre></div>`;
}

/** three.js (MIT) files copied from node_modules so the viewer needs no CDN. */
function copyVendor(site: string) {
  const v = join(site, "vendor"); mkdirSync(v, { recursive: true });
  const t = join(ROOT, "node_modules/three"); // the tool's own dependency, not the data root
  copyFileSync(join(t, "build/three.module.min.js"), join(v, "three.module.min.js"));
  copyFileSync(join(t, "examples/jsm/loaders/STLLoader.js"), join(v, "STLLoader.js"));
  copyFileSync(join(t, "examples/jsm/controls/OrbitControls.js"), join(v, "OrbitControls.js"));
  copyFileSync(join(t, "LICENSE"), join(v, "THREE-LICENSE.txt"));
}

export function buildGallery(root: string, cfg: Config): GalleryItem[] {
  const site = join(root, cfg.paths.site);
  rmSync(site, { recursive: true, force: true });
  mkdirSync(join(site, "m"), { recursive: true });
  const status = readStatus(root, cfg);
  const items: GalleryItem[] = [];
  for (const dir of listBundles(root, cfg)) {
    const src = join(root, cfg.paths.staged, dir);
    const meta = JSON.parse(readFileSync(join(src, "metadata.json"), "utf8"));
    const lic = resolveLicence(cfg, meta.template, meta.licence);
    const out = join(site, "m", dir);
    mkdirSync(out, { recursive: true });
    if (existsSync(join(src, "preview.png"))) copyFileSync(join(src, "preview.png"), join(out, "preview.png"));
    const files = readdirSync(src).filter((f) => /\.(stl|scad|json|txt)$/i.test(f) && f !== "metadata.json").sort();
    for (const f of files) copyFileSync(join(src, f), join(out, f));
    writeFileSync(join(out, `${dir}.zip`), zip(files.map((f) => ({ name: f, data: readFileSync(join(src, f)) }))));
    const st = status[dir]?.status ?? "staged";
    const note = status[dir]?.note ?? "";
    const pr = meta.print;
    const guide = readFileSync(join(src, "publish.md"), "utf8");
    const body = `<p><a href="../../">&larr; All models</a></p><div class="page">
<h1 style="margin-top:0">${esc(meta.title)} <span class="badge ${st}">${st}</span></h1>
<div id="viewer" data-root="../../" data-files="${esc(JSON.stringify((meta.parts as { file: string; colour_hint: string }[]).map((p, n) => ({ url: p.file, name: p.file.replace(/\.stl$/, ""), colour: ["#3b82c4", "#e8a33d", "#6aa84f", "#c0504d"][n % 4] }))))}"><canvas></canvas><p class="meta vmsg">Loading the 3D viewer...</p></div>
<details><summary class="meta">Static preview image</summary><img class="hero" src="preview.png" alt="Rendered preview of ${esc(meta.title)}"></details>
<p class="meta">A render, not a photo. ${esc(meta.template)} &middot; ${esc(meta.date)} &middot; ${esc(lic.option.name)}</p>
${field("Title", meta.title)}${field("Description", meta.description)}${field("Tags", (meta.tags as string[]).join(", "))}
${field("Category (suggestion)", cfg.publish.categories[meta.template] ?? "Pick the closest category", false)}
${field("Licence to tick", `${lic.option.name}. ${lic.option.summary}${lic.fallback ? ` Fallback if not listed: ${lic.fallback.option.name}.` : ""} Check the dropdown on the live form.`)}
${field("AI disclosure", AI_DISCLOSURE)}
${field("Supports and orientation", `${pr.supports ? "Supports: ON, see the print notes for where." : "Supports: OFF (no support material needed)."} Orientation: ${pr.notes.split(/(?<=\.)\s/)[0]} Overhangs are limited to 45 degrees by the generator and checked on the mesh; this is an estimate, not a slicer result. In Bambu Studio: Support off, brim only if the part is tall and thin.`)}${field("Print settings", `Layer height ${pr.layer_height} mm, infill ${pr.infill_percent}%, ${pr.walls} walls, supports ${pr.supports ? "yes" : "no"}. ${pr.notes}`)}
<div class="field"><h2>Download</h2><p>${files.map((f) => `<a href="${esc(f)}" download>${esc(f)}</a>`).join(" &middot; ")}</p><p><a href="${esc(dir)}.zip" download><strong>Download everything (.zip)</strong></a></p><p class="meta">${esc(lic.option.name)}: personal printing use only. Do not redistribute or sell. ${meta.customizable ? "The .scad opens in OpenSCAD 2021.01 or newer (Customizer panel); it is not for Bambu Studio." : "STL files only: this design is fixed-size."}</p></div>
<div class="field"><h2>Parts</h2><pre>${esc((meta.parts as { file: string; colour_hint: string }[]).map((p) => `${p.file}${p.colour_hint ? ` (${p.colour_hint})` : ""}`).join("\n"))}</pre></div>
<div class="field"><h2>Upload steps</h2><ul class="check">${CHECKLIST.map((c, i) => `<li><label><input type="checkbox" data-key="${esc(dir)}:${i}"> ${esc(c)}</label></li>`).join("")}</ul>
<p>MakerWorld: <a href="${esc(cfg.publish.makerworld_upload_url)}" rel="noreferrer">${esc(cfg.publish.makerworld_upload_url)}</a> (website upload only, log in, then Upload). Printables: <a href="${esc(cfg.publish.printables_upload_url)}" rel="noreferrer">${esc(cfg.publish.printables_upload_url)}</a>.</p></div>
${field("Full publish guide (publish.md)", guide)}
${note ? field("Note", note, false) : ""}
<p class="meta">Files are also in the private repo under staged/${esc(dir)}/.</p></div>`;
    writeFileSync(join(out, "index.html"), shell(meta.title, body, "../../", { viewer: true }));
    items.push({ slug: dir, title: meta.title, description: meta.description, tags: meta.tags, template: meta.template, date: meta.date,
      licence: lic.option.name, licence_id: lic.id, status: st, note, image: `m/${dir}/preview.png`, page: `m/${dir}/` });
  }
  items.sort((a, b) => b.date.localeCompare(a.date));
  copyVendor(site);
  writeFileSync(join(site, "gallery.json"), JSON.stringify(items, null, 2));
  writeFileSync(join(site, "robots.txt"), "User-agent: *\nDisallow: /\n");
  writeFileSync(join(site, "index.html"), shell("printforge gallery", `<div class="bar"><input id="q" type="search" placeholder="Search title, tags, description" autocomplete="off"><select id="f-template"><option value="">All templates</option></select><select id="f-licence"><option value="">All licences</option></select><select id="f-status"><option value="">Any status</option><option>staged</option><option>printed</option><option>uploaded</option></select></div><p class="meta" id="count"></p><div class="grid" id="grid"></div>`));
  buildDashboard(root, cfg, site);
  return items;
}

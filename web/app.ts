/** Browser code for the gallery. Compiled to site/app.js by `tsc -p web`. No dependencies. */
interface Item { slug: string; title: string; description: string; tags: string[]; template: string; date: string; licence: string; status: string; image: string; page: string }

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;
const text = (s: string) => document.createTextNode(s);

function el(tag: string, cls?: string, children: (Node | string)[] = []): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const c of children) e.append(typeof c === "string" ? text(c) : c);
  return e;
}

async function gallery(): Promise<void> {
  const grid = $<HTMLDivElement>("grid");
  if (!grid) return;
  const items: Item[] = await (await fetch("gallery.json")).json();
  const q = $<HTMLInputElement>("q")!, ft = $<HTMLSelectElement>("f-template")!, fl = $<HTMLSelectElement>("f-licence")!, fs = $<HTMLSelectElement>("f-status")!;
  for (const t of [...new Set(items.map((i) => i.template))]) ft.append(new Option(t, t));
  for (const l of [...new Set(items.map((i) => i.licence))]) fl.append(new Option(l, l));
  const hay = (i: Item) => [i.title, i.description, i.tags.join(" "), i.template, i.date].join(" ").toLowerCase();
  const render = (): void => {
    const terms = q.value.toLowerCase().split(/\s+/).filter(Boolean);
    const shown = items.filter((i) => terms.every((t) => hay(i).includes(t)) && (!ft.value || i.template === ft.value) && (!fl.value || i.licence === fl.value) && (!fs.value || i.status === fs.value));
    grid.replaceChildren(...shown.map((i) => {
      const a = el("a", "card") as HTMLAnchorElement;
      a.href = i.page;
      const img = el("img") as HTMLImageElement;
      img.src = i.image; img.alt = `Preview of ${i.title}`; img.loading = "lazy";
      a.append(img, el("div", "", [el("h3", "", [i.title]), el("div", "meta", [`${i.date} · ${i.template} `, el("span", `badge ${i.status}`, [i.status])]), el("div", "", i.tags.slice(0, 4).map((t) => el("span", "tag", [t])))]));
      return a;
    }));
    if (!shown.length) grid.append(el("p", "empty", ["No models match."]));
    const c = $("count"); if (c) c.textContent = `${shown.length} of ${items.length} models`;
  };
  for (const e of [q, ft, fl, fs]) e.addEventListener("input", render);
  q.value = new URLSearchParams(location.search).get("q") ?? "";
  render();
}

function page(): void {
  for (const b of document.querySelectorAll<HTMLButtonElement>("button.copy")) {
    b.addEventListener("click", async () => {
      const pre = b.closest(".field")?.querySelector("pre");
      if (!pre) return;
      await navigator.clipboard.writeText(pre.textContent ?? "");
      b.textContent = "Copied"; setTimeout(() => (b.textContent = "Copy"), 1200);
    });
  }
  for (const c of document.querySelectorAll<HTMLInputElement>("input[type=checkbox][data-key]")) {
    const k = `pf:${c.dataset.key}`;
    c.checked = localStorage.getItem(k) === "1";
    c.addEventListener("change", () => localStorage.setItem(k, c.checked ? "1" : "0"));
  }
}

void gallery();
page();

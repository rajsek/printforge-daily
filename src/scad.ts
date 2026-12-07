/** OpenSCAD via the WebAssembly build: same binary everywhere (laptop and CI), nothing to apt-install. */
import { createOpenSCAD } from "openscad-wasm-prebuilt";
import type { Params } from "./types.ts";
import type { Template } from "./templates.ts";

export class ScadError extends Error {}

export function literal(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(literal).join(",")}]`;
  if (typeof v === "string") return JSON.stringify(v.replace(/"/g, ""));
  return String(v);
}

/** Overrides are appended after the template: in OpenSCAD the last assignment to a variable wins. */
export function buildSource(t: Template, params: Params, part: string): string {
  const overrides = Object.entries({ ...params, part }).map(([k, v]) => `${k} = ${literal(v)};`).join("\n");
  return `${t.scadSource}\n// overrides\n${overrides}\n`;
}

export async function renderPart(t: Template, params: Params, part: string, timeoutMs = 120_000): Promise<string> {
  const errors: string[] = [];
  const work = (async () => {
    const scad = await createOpenSCAD({ print: () => {}, printErr: (s: string) => errors.push(s) });
    return scad.renderToStl(buildSource(t, params, part));
  })();
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new ScadError(`openscad timed out on part '${part}'`)), timeoutMs); });
  try {
    const stl = await Promise.race([work, timeout]);
    if (!stl || !stl.includes("facet")) throw new Error("no geometry");
    return stl;
  } catch (e) {
    if (e instanceof ScadError) throw e;
    const tail = errors.filter((l) => /ERROR|WARNING|error/.test(l)).slice(-5).join(" | ") || (e as Error).message;
    throw new ScadError(`openscad failed for part '${part}': ${tail}`);
  } finally { clearTimeout(timer); }
}

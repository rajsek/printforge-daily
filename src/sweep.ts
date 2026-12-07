/** Range sweep: compile and validate a template across presets, every style, every parameter extreme and seeded random points. */
import { parseAsciiStl } from "./mesh.ts";
import { renderPart } from "./scad.ts";
import { ParamError, defaults, validateParams, type Template } from "./templates.ts";
import type { Config, ParamSpec, ParamValue, Params } from "./types.ts";
import { validateModel } from "./validate.ts";

export interface Point { label: string; params: Params }
export interface Result { label: string; ok: boolean; problems: string[]; warnings: string[]; params: Params }

function rng(seed: number) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32); }
const round = (x: number, step: number) => Math.round(x / step) * step;
const fix = (x: number) => Math.round(x * 1000) / 1000;

function randomValue(s: ParamSpec, r: () => number): ParamValue {
  const step = s.step ?? (s.type === "int" ? 1 : 0.1);
  if (s.type === "choice") return s.options![Math.floor(r() * s.options!.length)];
  if (s.type === "list") {
    const n = s.min_len! + Math.floor(r() * (s.max_len! - s.min_len! + 1));
    return Array.from({ length: n }, () => fix(Math.min(s.item_max!, Math.max(s.item_min!, round(s.item_min! + r() * (s.item_max! - s.item_min!), step)))));
  }
  return fix(Math.min(s.max!, Math.max(s.min!, round(s.min! + r() * (s.max! - s.min!), step))));
}

export function points(t: Template, randomCount: number, seed = 1): Point[] {
  const base = defaults(t), out: Point[] = [{ label: "defaults", params: base }];
  for (const p of t.schema.presets ?? []) out.push({ label: `preset: ${p.name}`, params: { ...base, ...p.params } });
  for (const [k, s] of Object.entries(t.schema.params)) {
    if (s.type === "choice") for (const o of s.options!) out.push({ label: `${k}=${o}`, params: { ...base, [k]: o } });
    else if (s.type === "list") {
      out.push({ label: `${k} smallest`, params: { ...base, [k]: Array(s.min_len).fill(s.item_min) } });
      out.push({ label: `${k} largest`, params: { ...base, [k]: Array(s.max_len).fill(s.item_max) } });
    } else {
      out.push({ label: `${k}=min`, params: { ...base, [k]: s.min! } });
      out.push({ label: `${k}=max`, params: { ...base, [k]: s.max! } });
    }
  }
  const r = rng(seed);
  for (let i = 0; i < randomCount; i++)
    out.push({ label: `random #${i + 1}`, params: Object.fromEntries(Object.entries(t.schema.params).map(([k, s]) => [k, randomValue(s, r)])) as Params });
  return out;
}

export async function checkPoint(t: Template, cfg: Config, pt: Point): Promise<Result> {
  const res: Result = { label: pt.label, ok: false, problems: [], warnings: [], params: pt.params };
  try {
    const params = validateParams(t, pt.params);
    const meshes: Record<string, ReturnType<typeof parseAsciiStl>> = {};
    for (const p of t.schema.parts) meshes[p.name] = parseAsciiStl(await renderPart(t, params, p.name, cfg.openscad.timeout_seconds * 1000));
    const rep = validateModel(t, meshes, cfg);
    res.problems = rep.errors; res.warnings = rep.warnings; res.ok = rep.errors.length === 0;
  } catch (e) {
    if (!(e instanceof Error)) throw e;
    res.problems = [e instanceof ParamError ? `parameters: ${e.message}` : e.message];
  }
  return res;
}

export async function sweep(t: Template, cfg: Config, randomCount: number, seed = 1, log: (s: string) => void = () => {}, shard: [number, number] = [0, 1]): Promise<Result[]> {
  const results: Result[] = [];
  for (const [i, pt] of points(t, randomCount, seed).entries()) {
    if (i % shard[1] !== shard[0]) continue;
    const r = await checkPoint(t, cfg, pt);
    results.push(r);
    log(`${r.ok ? "ok  " : "FAIL"} ${t.name} ${pt.label}${r.ok ? "" : `: ${r.problems.join("; ")}`}`);
  }
  return results;
}

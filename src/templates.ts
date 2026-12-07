/** Template library: each template is a .scad file plus schema.json describing its parameters. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ParamSpec, ParamValue, Params, Schema } from "./types.ts";

export class ParamError extends Error {}

export interface Template { name: string; schema: Schema; scadPath: string; scadSource: string }

export function loadTemplates(dir: string): Map<string, Template> {
  const out = new Map<string, Template>();
  for (const d of readdirSync(dir).sort()) {
    const schemaPath = join(dir, d, "schema.json");
    if (!existsSync(schemaPath)) continue;
    const schema = JSON.parse(readFileSync(schemaPath, "utf8")) as Schema;
    const scadPath = join(dir, d, "template.scad");
    out.set(schema.name, { name: schema.name, schema, scadPath, scadSource: readFileSync(scadPath, "utf8") });
  }
  return out;
}

export function defaults(t: Template): Params {
  return Object.fromEntries(Object.entries(t.schema.params).map(([k, s]) => [k, s.default]));
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function check(key: string, v: unknown, s: ParamSpec): ParamValue {
  if (s.type === "list") {
    if (!Array.isArray(v)) throw new ParamError(`${key} must be a list`);
    if (v.length < s.min_len! || v.length > s.max_len!) throw new ParamError(`${key} needs ${s.min_len}-${s.max_len} items, got ${v.length}`);
    for (const x of v) {
      if (!isNum(x)) throw new ParamError(`${key} must hold numbers, got ${JSON.stringify(x)}`);
      if (x < s.item_min! || x > s.item_max!) throw new ParamError(`${key} item ${x} outside ${s.item_min}-${s.item_max}`);
    }
    return [...v];
  }
  if (s.type === "choice") {
    if (typeof v !== "string" || !s.options!.includes(v)) throw new ParamError(`${key} must be one of ${s.options!.join(", ")}, got ${JSON.stringify(v)}`);
    return v;
  }
  if (!isNum(v)) throw new ParamError(`${key} must be a number, got ${JSON.stringify(v)}`);
  if (s.type === "int" && !Number.isInteger(v)) throw new ParamError(`${key} must be a whole number`);
  if (v < s.min! || v > s.max!) throw new ParamError(`${key}=${v} outside ${s.min}-${s.max}`);
  return v;
}

/** Returns a cleaned copy, or throws ParamError listing every problem. Missing keys take the default. */
export function validateParams(t: Template, params: Record<string, unknown>): Params {
  const errors: string[] = [];
  const clean: Params = {};
  for (const k of Object.keys(params)) if (!(k in t.schema.params)) errors.push(`unknown parameter '${k}'`);
  for (const [k, s] of Object.entries(t.schema.params)) {
    try { clean[k] = check(k, k in params ? params[k] : s.default, s); } catch (e) { errors.push((e as Error).message); }
  }
  if (errors.length) throw new ParamError(errors.join("; "));
  return clean;
}

export function promptDescription(t: Template): string {
  const lines = [`template '${t.name}': ${t.schema.summary}`];
  for (const [k, s] of Object.entries(t.schema.params)) {
    const range = s.type === "choice" ? `one of ${s.options!.map((o) => `"${o}"${s.option_notes?.[o] ? ` (${s.option_notes[o]})` : ""}`).join(", ")}` : s.type === "list" ? `list of ${s.min_len}-${s.max_len} numbers, each ${s.item_min}-${s.item_max}` : `${s.type} ${s.min}-${s.max}`;
    lines.push(`  - ${k}: ${range}, default ${JSON.stringify(s.default)}. ${s.description}`);
  }
  if (t.schema.presets?.length) lines.push(`  presets (known good starting points): ${t.schema.presets.map((p) => `${p.name} ${JSON.stringify(p.params)}`).join("; ")}`);
  return lines.join("\n");
}

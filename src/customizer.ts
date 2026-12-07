/** Generates the OpenSCAD Customizer parameter block from schema.json, so schema and .scad can never drift apart. */
import type { ParamSpec, ParamValue, Schema } from "./types.ts";

export const BEGIN = "// @params-begin (generated from schema.json by `npm run customizer`, do not edit by hand)";
export const END = "// @params-end";

const lit = (v: unknown): string => (typeof v === "string" ? JSON.stringify(v) : String(v));
const range = (min: number, step: number, max: number) => `// [${min}:${step}:${max}]`;
const stepOf = (s: ParamSpec) => s.step ?? (s.type === "int" ? 1 : 0.1);
const num = (n: number) => String(Math.round(n * 1000) / 1000);

/** Variable names the customizable file exposes for one parameter (lists become count + one value per slot). */
export function exposedNames(key: string, s: ParamSpec): string[] {
  if (s.type !== "list") return [key];
  return [`${key}_count`, ...Array.from({ length: s.max_len! }, (_, i) => `${key}_${i + 1}`)];
}

/** values override the defaults, so each staged model ships a file that opens on exactly that model. */
export function customizerBlock(schema: Schema, values: Record<string, ParamValue> = {}): string {
  const out: string[] = [BEGIN];
  const hidden: string[] = [];
  let group = "";
  for (const [key, s] of Object.entries(schema.params)) {
    const g = s.group ?? "Parameters";
    if (g !== group) { out.push("", `/* [${g}] */`); group = g; }
    const v = key in values ? values[key] : s.default;
    const unit = s.unit ? ` (${s.unit})` : "";
    if (s.type === "list") {
      const arr = v as number[];
      out.push(`// ${s.description}: how many`, `${key}_count = ${arr.length}; ${range(s.min_len!, 1, s.max_len!)}`);
      for (let i = 0; i < s.max_len!; i++) {
        const x = arr[i] ?? arr[arr.length - 1];
        out.push(`// ${s.description}: number ${i + 1}${unit}`, `${key}_${i + 1} = ${num(x)}; ${range(s.item_min!, stepOf(s), s.item_max!)}`);
      }
      const slots = Array.from({ length: s.max_len! }, (_, i) => `${key}_${i + 1}`).join(", ");
      hidden.push(`${key} = [for (i = [0 : ${key}_count - 1]) [${slots}][i]];`);
    } else if (s.type === "choice") {
      out.push(`// ${s.description}`, `${key} = ${lit(v)}; // [${s.options!.join(", ")}]`);
    } else {
      out.push(`// ${s.description}${unit}`, `${key} = ${num(v as number)}; ${range(s.min!, stepOf(s), s.max!)}`);
    }
  }
  out.push("", "/* [Hidden] */", 'part = "body";', ...hidden, END);
  return out.join("\n");
}

export function applyBlock(scad: string, block: string): string {
  const a = scad.indexOf("// @params-begin"), b = scad.indexOf(END);
  if (a < 0 || b < 0) throw new Error("template.scad has no @params-begin/@params-end markers");
  return scad.slice(0, a) + block + scad.slice(b + END.length);
}

/** True when a template's committed parameter block matches its schema. */
export const isCurrent = (scad: string, schema: Schema) => applyBlock(scad, customizerBlock(schema)) === scad;

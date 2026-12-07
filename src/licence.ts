/** Per-model licence choice. Default and per-template overrides live in config; nothing is hard coded. */
import type { Config, LicenceOption } from "./types.ts";

export interface Resolved { id: string; option: LicenceOption; fallback?: { id: string; option: LicenceOption } }

export function resolveLicence(cfg: Config, template: string, current?: string): Resolved {
  const l = cfg.content.licence;
  // An id already stored on the model wins if it is still a known option; legacy free-text values fall back to config.
  const id = (current && l.options[current] ? current : undefined) ?? l.by_template[template] ?? l.default;
  const option = l.options[id];
  if (!option) throw new Error(`unknown licence id "${id}" in config.content.licence`);
  const fb = option.fallback ? l.options[option.fallback] : undefined;
  return { id, option, fallback: fb && option.fallback ? { id: option.fallback, option: fb } : undefined };
}

export function licenceFile(cfg: Config, r: Resolved, year: string): string {
  return [`${r.option.name}`, `Copyright (c) ${year} ${cfg.content.owner}`, "", r.option.terms, "",
    "This file set is a personal-use design. Nothing here is published or licensed to anyone else unless the owner says so.", ""].join("\n");
}

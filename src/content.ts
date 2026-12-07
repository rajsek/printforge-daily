import type { Config, Listing } from "./types.ts";

export function checkListing(l: Partial<Listing>, cfg: Config): string[] {
  const errors: string[] = [];
  const { title, description, tags } = l;
  if (typeof title !== "string" || title.length < 5 || title.length > 80) errors.push("title must be 5-80 characters");
  if (typeof description !== "string" || description.length < 40 || description.length > 900) errors.push("description must be 40-900 characters");
  if (!Array.isArray(tags) || tags.length < 3 || tags.length > 10 || !tags.every((t) => typeof t === "string")) errors.push("tags must be 3-10 strings");
  const text = [title, description, ...(Array.isArray(tags) ? tags : [])].join(" ").toLowerCase();
  for (const term of cfg.content.blocked_terms)
    if (new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(text)) errors.push(`blocked brand term '${term}' in listing text`);
  return errors;
}

export const slugify = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "model";

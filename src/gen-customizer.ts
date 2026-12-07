import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./config.ts";
import { applyBlock, customizerBlock } from "./customizer.ts";
import { loadTemplates } from "./templates.ts";

for (const t of loadTemplates(join(ROOT, "templates")).values()) {
  const next = applyBlock(readFileSync(t.scadPath, "utf8"), customizerBlock(t.schema));
  writeFileSync(t.scadPath, next);
  console.log(`customizer block written for ${t.name}`);
}

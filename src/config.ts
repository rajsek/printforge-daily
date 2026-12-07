import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Config } from "./types.ts";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function loadConfig(path?: string): Config {
  return JSON.parse(readFileSync(path ?? resolve(ROOT, "config/config.json"), "utf8")) as Config;
}

/** Gemini REST client. Key comes from GEMINI_API_KEY and is never logged. Retries with backoff, then falls back to the next model. */
import { promptDescription, type Template } from "./templates.ts";
import type { Config, Proposal } from "./types.ts";

export class LlmUnavailable extends Error {}

export class Budget {
  constructor(public left: number) {}
  take() { if (this.left <= 0) throw new LlmUnavailable("call budget for this run is used up"); this.left--; }
}

import { existsSync, readFileSync } from "node:fs";
const rulesFile = new URL("../config/design-rules.md", import.meta.url);
const RULES = existsSync(rulesFile) ? "\n\n" + readFileSync(rulesFile, "utf8").trim() : "";

export const SYSTEM =
  "You fill in parameters for a parametric 3D-printable tool and write its listing text. " +
  'Reply with JSON only: {"params": {...}, "title": str, "description": str, "tags": [str]}. ' +
  "Rules: use only the listed parameters and respect their ranges; pick values a real user would want; " +
  "make this version clearly different from the recent models listed; no brand, team, player, league or " +
  "character names; description is 2 to 4 plain sentences about what it is for and how to use it, no hype; " +
  "4 to 8 lowercase tags." + RULES;

export function buildPrompt(t: Template, recent: string[], theme: string | null, errors: string[]): string {
  const parts = [`Template:\n${promptDescription(t)}`];
  if (recent.length) parts.push(`Recent models (do not repeat): ${recent.join("; ")}`);
  if (theme) parts.push(`Generic theme to lean towards (no names or marks): ${theme}`);
  if (errors.length) parts.push(`Your previous attempt failed. Fix these problems: ${errors.join(" | ")}`);
  return parts.join("\n\n");
}

export type Proposer = (t: Template, recent: string[], theme: string | null, errors: string[]) => Promise<Proposal>;
type Fetch = typeof fetch;
const RETRYABLE = new Set([429, 500, 502, 503, 504]);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function geminiProposer(cfg: Config, budget: Budget, env = process.env, fetchImpl: Fetch = fetch, wait = sleep): Proposer {
  return async (t, recent, theme, errors) => {
    const key = env.GEMINI_API_KEY;
    if (!key) throw new LlmUnavailable("GEMINI_API_KEY is not set");
    const g = cfg.gemini, prompt = buildPrompt(t, recent, theme, errors), notes: string[] = [];
    for (const model of [g.model, ...g.fallback_models]) {
      for (let attempt = 0; attempt <= g.retries_per_model; attempt++) {
        budget.take();
        let status = 0;
        try {
          const res = await fetchImpl(`${g.base_url}/models/${model}:generateContent`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": key },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: SYSTEM }] },
              contents: [{ role: "user", parts: [{ text: prompt }] }],
              generationConfig: { responseMimeType: "application/json", temperature: 0.8 },
            }),
            signal: AbortSignal.timeout(g.timeout_seconds * 1000),
          });
          status = res.status;
          if (res.ok) {
            const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
            const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
            if (!text) { notes.push(`${model}: empty reply`); break; }
            return JSON.parse(text) as Proposal;
          }
        } catch (e) { status = -1; notes.push(`${model}: ${(e as Error).name}`); }
        if (status > 0) notes.push(`${model}: HTTP ${status}`);
        if (status > 0 && !RETRYABLE.has(status)) break; // real fault (bad key, bad request): stop retrying this model
        if (attempt < g.retries_per_model) await wait(g.backoff_ms * 2 ** attempt);
      }
    }
    throw new LlmUnavailable(`Gemini unavailable (${notes.slice(-6).join("; ")})`);
  };
}

# Architecture

## Overview
```mermaid
flowchart LR
  T[Trigger: cron daily 08:30 IST or manual] --> P[Pick template: least recently used]
  C[Event calendar, week 2, generic themes] --> G
  P --> G[Gemini picks parameters and listing text]
  G --> V1[Check params and listing text]
  V1 --> S[OpenSCAD WASM compiles one STL per colour part]
  S --> V2[Mesh checks: watertight, winding, volume, bed fit, 2 mm walls, overhang]
  V2 -- fail --> R[Repair: errors go back to Gemini, max 3 attempts]
  R --> G
  V2 -- pass --> K[Preview PNG, README, metadata, checklist]
  K --> O[staged/ folder + Actions artifact]
  O --> H[Human: print, 3 photos, manual upload]
```

## Decisions and trade-offs
- **Templates, not free-form code.** Gemini only chooses parameter values and writes the listing. Free-form OpenSCAD fails more often and burns more of the free quota on repairs. Cost: shapes come from our template library, so variety grows only as we add templates. Near-copies of one template would look like spam, so history rejects identical parameters inside 14 days and templates rotate.
- **TypeScript everywhere.** STL parsing, topology checks, wall ray test and the preview render are plain TypeScript. Python is not used. If a step ever needs it (for example a heavy mesh library), TS will call a small script for that step only.
- **OpenSCAD as WebAssembly (`openscad-wasm-prebuilt`).** Same compiler on a laptop and in CI, nothing to install on the runner. Cost: an older OpenSCAD build than the newest nightly, so no lazy-union 3MF colours. Colours are one STL per part.
- **Stage only.** The pipeline never uploads. MakerWorld requires 3 real print photos and has no upload API, and its rules ban bots for engagement.
- **Free tier only.** Models and retry settings live in `config/config.json`. Gemini calls retry with backoff on 429/5xx, then fall back to the next model. If Gemini is unavailable, the run is skipped (nothing staged, exit 0 with a warning) instead of failing.
- **Preview via SVG + resvg.** No OpenGL or display needed. It is a computer preview, not a print photo.
- **Private repo.** Actions minutes on a private repo draw from the monthly free quota of the GitHub Free plan. At 3 runs a week of about 2 minutes this should fit, but check the repo's billing page.

## Known limits
- The 2 mm wall check is a sampled ray test. Features smaller than about 0.1% of the surface can slip through.
- Overhang is an estimate. Real printability needs a real print.
- Gemini free-tier quota is not read by the code. Read it in AI Studio.

## Gallery and licence (added 2026-12-07)

Decision trade-offs: a static site (no server, no database) was chosen over a live app because the data is a few dozen folders that change three times a week, it costs nothing, and the output is host-neutral, so Vercel Hobby or Cloudflare Pages can serve it. Search runs in the browser over gallery.json. Privacy comes from the host (login in front of the site), not from the code. STL files are not copied into the site, only previews and the publish text.

- `npm run refresh`: re-applies the licence config and regenerates LICENSE.txt and publish.md for every staged bundle (src/refresh.ts).
- `npm run gallery`: refresh, then build site/ (src/gallery.ts) and compile web/app.ts to site/app.js with tsc. site/ is not committed.
- Licence: `config.content.licence` holds the default id (`sdfl`, personal printing use only, all rights reserved), a per-template override map and the option texts, each with a fallback id for the upload form. Changing a licence is a config edit, then `npm run refresh`.
- Status of each model (staged, printed, uploaded) lives in `state/status.json` as `{ "<folder>": { "status": "printed", "note": "..." } }`.
- Nothing publishes. publish.md is a copy-and-paste guide for a manual upload.

- Hosting: Vercel Hobby (vercel.json builds the gallery on Vercel from this repo). Access is limited by Vercel Authentication with the All Deployments scope, set in the Vercel project settings, not in code. Every push to main deploys once (about three bot pushes a week, far below the free 100 deploys a day).

## Parametric models (added 2026-12-08, branch feat/parametric)
- `schema.json` per template now has `choice` params (styles), `presets`, and a `customizable` flag. Customizable templates (bit holder, cable clip) ship a `.scad` whose Customizer block is generated from the schema (`npm run customizer`, kept between `@params-begin/@params-end` markers; a test fails if it is stale). Distinctive designs stay STL-only and never ship their script.
- `desk_bin` (twisted flutes, smooth foot) is the first template where the colour band is the geometry itself: the foot is a plain cylinder, so a filament change at the top of the foot gives a two-tone base with no extra part, no groove and no extra check. Its flute depth and twist are capped in the template so the ridge and helix slopes stay under about 23 and 20 degrees, which keeps it printable without supports at every parameter extreme.
- Trade-off: MakerWorld's customizer shows the script publicly. That is his choice (c) for these two functional designs only.
- `sweep` compiles and validates defaults, presets, every style, each parameter extreme and seeded random points. It found real geometry flaws (marker spacing, chamfer clearance, decoration ends near edges); we fixed the geometry, not the 2 mm wall check.
- `compat` compares the wasm render against official OpenSCAD 2021.01 (volume within 0.1%, bbox within 0.01 mm) on both the override path and the customizable file. CI runs both on pull requests only.
- `config/design-rules.md` is appended to the Gemini system prompt. Primary model is now gemini-3.6-flash (3.5-flash is deprecated and routes to it).
- Gallery model pages offer each file plus a stored (uncompressed) zip built without a dependency. Behind Vercel login.
- `rebuild` re-renders staged bundles with the current templates.

## Vercel and commit authors (2026-12-08)
Vercel blocks deployments for commits whose author email maps to no Vercel/GitHub account ("couldn't find a Git account for the commit author"). The daily bot therefore commits with the owner's GitHub noreply address (set in `.github/workflows/daily.yml`). Agent-made commits from the sandbox need the same author or they deploy as BLOCKED.

## Dashboard, idea flow, limits, 3D viewer (branch feat/dashboard, 2026-12-08)
Components added and why (trade-offs first, per the standing rule):
- **three.js (MIT, npm dependency)**: copied to `site/vendor/` at gallery build, loaded by the model page with an import map. Alternative was a hand-written WebGL viewer (no dependency, but more code to maintain) or a CDN (rejected: no third-party requests from a private page). Cost: about 0.7 MB of static files, loaded only on model pages.
- **State in the repo** (`state/usage.jsonl`, `state/printed.json`, `state/ideas/*.json`): no database. Trade-off: every state commit on main triggers a Vercel deploy, so state is planned to move to a separate `state` branch when the generate service exists (not done yet).
- **Usage log**: every Gemini HTTP call (model, status, purpose) and each workflow run we start. It measures only what this repo does. Quota is per project, so the dashboard labels Gemini counts "estimated". Actions minutes are estimated from per-run guesses until the Actions API can be read (needs the new token). Vercel deploys are "unknown" until read from the Vercel API.
- **Green/amber/red** (`src/limits.ts`): green only if one manual idea fits in the manual models' (flash-lite) free daily quota AND the primary model keeps the scheduled run's reserve (8 calls on every day, since the scheduled run is daily) AND the estimated Actions minutes left after the CI and scheduled reserve cover a generate run. Reasons are listed on the page.
- **Idea flow** (`src/ideas.ts`): propose (text only) -> owner edits -> evaluate (duplicates and licence checks are plain code, usefulness and printability are marked AI opinion) -> approve -> generate. An edit voids the evaluation; a "stop" verdict cannot be approved; nothing generates before approve. Manual calls use the flash-lite models so the 20/day primary quota stays for scheduled runs.
- **Buttons on the static page** call `/api/idea`. That service (Vercel function triggering a GitHub Actions workflow_dispatch) is NOT built yet: it needs the new GitHub token. Until then the page is read-only and says so; the same flow runs through `cli.ts idea ...`.
- **Supports**: design rules say no supports and a stated orientation; the mesh overhang check is now an error for templates that declare `supports: false`; model page and publish guide have a "Supports and orientation" section. It is a face-angle estimate, not a slicer result.

## Dashboard buttons (propose, evaluate, approve, generate)
Approved by the owner on 2026-12-08. Flow: dashboard button -> `POST /api/idea` (Vercel function, thin) -> `workflow_dispatch` of `idea.yml` -> Actions does the Gemini calls, checks and generation -> results saved on the `state` branch (ideas, manual usage, last-run.json). `GET /api/state` reads that branch and returns HTML fragments; the page polls every 10 s while a run is open.

Why this shape:
- The function only dispatches. Vercel Hobby functions time out in seconds, Gemini plus OpenSCAD do not fit. Actions already has OpenSCAD and the Gemini key, so the Gemini key stays in one place (Actions secrets) and is never on Vercel.
- State on a `state` branch, not main: a click must not redeploy the site (Vercel deploy cap) or touch code. Only an approved generate commits a staged bundle to main, the same as the daily run.
- No database: one more component, secret and limit to track.

Safety:
- Auth: the whole deployment sits behind Vercel Deployment Protection (logged-out requests get 302). The function also requires same-origin `Origin`, `Sec-Fetch-Site`, a custom header, JSON, a 4 KB body, a fixed action list (`propose`, `evaluate`, `approve`, `reject`) and a strict idea id pattern. There is no generate action: generation only happens inside `approve`, after an evaluated, non-stop idea.
- Secret: `GITHUB_DISPATCH_TOKEN` is a Vercel env var, type Sensitive, Production only. DECISION BY THE OWNER (2026-12-08): it reuses the existing printforge-daily token instead of a narrower second one. That token can push code and open PRs in this one repo, so a leak of it is worse than a dispatch-only token. Mitigations: repo-only scope, the function code only ever calls the contents-read, runs-read and one dispatch endpoint (tests assert every call goes to this repo and only one POST, the dispatch), the token never appears in responses. To narrow it later, swap the env var for a token with Actions write plus Contents read; no code change.
- Caps, checked twice (function for a fast reject, workflow before it spends anything): one run at a time (409), 60 s cooldown, 6 runs per UTC day, manual Gemini calls only on the flash-lite models with 12 per Pacific day, refuse when the dashboard light is RED. The 20 per day primary model stays for scheduled runs.
- Workflow inputs are passed through `env:` only and validated by pattern in code, never interpolated into shell.

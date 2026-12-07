# Architecture

## Overview
```mermaid
flowchart LR
  T[Trigger: cron Mon/Wed/Fri or manual] --> P[Pick template: least recently used]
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
- Trade-off: MakerWorld's customizer shows the script publicly. That is his choice (c) for these two functional designs only.
- `sweep` compiles and validates defaults, presets, every style, each parameter extreme and seeded random points. It found real geometry flaws (marker spacing, chamfer clearance, decoration ends near edges); we fixed the geometry, not the 2 mm wall check.
- `compat` compares the wasm render against official OpenSCAD 2021.01 (volume within 0.1%, bbox within 0.01 mm) on both the override path and the customizable file. CI runs both on pull requests only.
- `config/design-rules.md` is appended to the Gemini system prompt. Primary model is now gemini-3.6-flash (3.5-flash is deprecated and routes to it).
- Gallery model pages offer each file plus a stored (uncompressed) zip built without a dependency. Behind Vercel login.
- `rebuild` re-renders staged bundles with the current templates.

## Vercel and commit authors (2026-12-08)
Vercel blocks deployments for commits whose author email maps to no Vercel/GitHub account ("couldn't find a Git account for the commit author"). The daily bot therefore commits with the owner's GitHub noreply address (set in `.github/workflows/daily.yml`). Agent-made commits from the sandbox need the same author or they deploy as BLOCKED.

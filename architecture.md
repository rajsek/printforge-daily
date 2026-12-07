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

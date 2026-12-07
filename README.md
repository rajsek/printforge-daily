# printforge-daily
Stages one original, parametric, print-checked 3D model bundle three times a week (Mon/Wed/Fri). A human prints it, photographs it and uploads it by hand.

```
npm ci
npm test
npm run run:offline          # no Gemini, uses template defaults
GEMINI_API_KEY=... npm run run:daily
```
Output goes to `staged/<date>-<slug>/` (STL per colour part, preview.png, README.md, metadata.json with an upload checklist). See `architecture.md`.

## Add a template
Create `templates/<name>/template.scad` and `schema.json` (parameters with ranges, parts, offline copy, print settings). Defaults must pass the checks (`npm test` covers every template).

## Publishing rules (checked Dec 2026, re-check before uploading)
MakerWorld needs at least 3 real photos of your print, no upload API, tag AI-assisted models. Printables: label script/AI-made models, previews must match the file.

# Rules for working in this repo
- Every commit and PR says what changed and why. PRs also list what was tested, results and limitations.
- Merge with a merge commit. Do not squash.
- Secrets live only in `.env` (local) and GitHub Actions secrets. Never in git, logs, artifacts or the UI. `GEMINI_API_KEY` is read from the environment and sent in a header, never in a URL.
- External URLs and model names are config (`config/config.json`), not code.
- Keep it simple: DRY, small modules, no new component without writing its trade-off in `architecture.md` first. Update `architecture.md` in the same commit as any architecture change.
- Free tiers only. Do not add billing, cards or paid APIs. A paid model needs the owner's explicit yes.
- Never auto-publish and never use bots for uploads or engagement. Stage only.
- No brand, team, player, league or character names in models or listings.
- Test the real thing: compile, validate and render real models; do not rely on mocks alone.

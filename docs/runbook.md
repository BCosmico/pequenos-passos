# Runbook

## Deploy failed or site looks stale
1. `gh run list --limit 5`, then `gh run view <id> --log-failed`.
2. Check workflow YAML first. Past failures: `cancel-in-progress` was misspelt, and `${{ }}` inside a one-line `{}` mapping is invalid, so use block style.
3. Re-run: `gh workflow run refresh.yml`.

## A data source broke
1. Open `public/data/coverage.json` (or the live `/data/coverage.json`) to see which source failed and its counts.
2. Previous data is retained automatically, so the site still works. Fix the parser in `scripts/import.mjs` (field names or dataset slug may have changed on dados.gov.pt) and run `npm run import` locally.
3. Check the counts look sane (roughly 220 Lisbon playgrounds, 147 Cascais, 146 parks, 186 libraries) before committing.

## Adding a data source
1. Confirm the licence allows reuse and record it in `docs/sources.md` with a credit line.
2. Add it to `SOURCES`, map only fields with positive evidence (never infer age or indoor), include `credit`.
3. Add a Playwright test and update `docs/sources.md`.

## Before real traffic or ads
- Replace public OSM tiles with a provider whose free tier permits the expected load, or self-host, since the OSM tile policy forbids heavy use.
- Add a certified consent platform before AdSense (Portugal/EU). Review `docs/budget.md`.
- Pick a brand name, check trademark and domain, then set `site`/`base` and the manifest.
- Add a privacy notice covering `localStorage` and geolocation (location is never sent anywhere).

## Local environment (Windows)
Playwright needs `npx playwright install chromium` once. If a stale preview server holds port 4321, stop the node process before re-running tests (`reuseExistingServer` is on).

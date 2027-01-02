# Runbook

## Deploy failed or site looks stale
1. `gh run list --limit 5`, then `gh run view <id> --log-failed`.
2. Check workflow YAML first. Past failures: `cancel-in-progress` was misspelt, and `${{ }}` inside a one-line `{}` mapping is invalid, so use block style.
3. Re-run: `gh workflow run refresh.yml`.

## A data source broke
1. Open `public/data/coverage.json` (or the live `/data/coverage.json`) to see which source failed and its counts.
2. Previous data is retained automatically, so the site still works. Fix the parser in `scripts/import.mjs` (field names or dataset slug may have changed on dados.gov.pt) and run `npm run import` locally.
3. Compare candidates, kept counts and withheld reasons with [the audit](audit.md). Check that old data still passes the eligibility rules.
4. GitHub Actions cannot reach the dados.gov.pt catalogue, so Lisbon and Cascais feeds use the file address recorded in `scripts/feed-address.mjs` (v0.12.2); if a council moves its file, update it there. Oeiras has none: its server turns automated clients away, which is not worked around. To refresh by hand, run `npm run import` locally, check that the feeds have today's `lastGood.at` in `public/data/coverage.json`, and release `public/data/`. The deploy keeps those newer committed rows (`keptFrom: "committed"`).

## Refresh places in the other municipalities

Run `npm run import:osm` by hand on the development PC, never in GitHub Actions, and release `public/data/osm/`. It makes three Overpass requests. A refusal, timeout or partial answer stops it with nothing written: try again another day, do not work around it. A district with fewer than half its previous rows keeps its previous file and is listed at the end. `--cache <folder>` reuses the answers.

## An event source broke or must be switched off
1. `coverage.sources.events.bySource` shows each source's count, date and error. A failed source keeps its previous events.
2. Fix its reader in `scripts/events/sources/`, or switch it off with `"enabled": false` in `data/event-sources.json` and release. Its events leave on that deploy.
3. If only GitHub Actions cannot reach a source, run `npm run import` locally and release the refreshed `public/data/`: the newer committed rows are used.

## Recovery failures
The import step fails before deploy, with a code, when it cannot prove what the last deployment contained. **The live site is untouched and the next schedule retries.** Read the log line `RecoveryError: <code>`.

| Code | Meaning | What to do |
| --- | --- | --- |
| `api-unreachable` | The GitHub API for the latest successful `refresh.yml` run failed or returned something malformed | Usually transient. Re-run with `gh workflow run refresh.yml`. Check [githubstatus.com](https://www.githubstatus.com/) |
| `site-unreachable` | The live `data/release.json` or a data file timed out or returned 5xx (also when there is no earlier successful run and the site cannot be probed) | Check that the site loads. Re-run. If Pages is down, wait |
| `manifest-invalid` | `release.json` is not JSON, has the wrong schema or lacks run ID or file entries | Inspect the live file. If a bad release was deployed, use the [manual override](#manual-override-corrupt-live-release) |
| `identity-mismatch` | The live manifest's run is not the latest successful run (the latest is the run that started last, so a re-run counts). Still failing after 4 attempts, 45 s apart | Pages was slow, or a newer run deployed. Re-run once. If it repeats, compare `gh run list --workflow refresh.yml --status success` with the live `data/release.json` `runId` |
| `checksum-mismatch` | A live file's SHA-256 or size differs from the manifest, is missing or is not JSON (retried within the same 4 × 45 s budget, for CDN lag) | The deployed data is corrupt or was edited. Use the [manual override](#manual-override-corrupt-live-release) |
| `inconsistent` | Contradictory state: a successful run but no manifest and `ALLOW_LEGACY_LIVE` unset; **no earlier successful run in the API but the live site serves `data/release.json` or `data/places.json`** (runs purged or repo renamed: committed data must not overwrite it); bad `RECOVERY` value; or missing `GITHUB_*` variables | Fix the cause named in the message |

A source that fails or shrinks below half does **not** fail the job. It keeps its previous rows and records `fallbackReason` (`fetch-failed`, `candidate-drop`, `eligible-drop`, `catalogue-invalid`) and `consecutiveFailures` in `coverage.json`.

A deploy that reported failure but landed is accepted as previous only when its manifest is not in the success list, its `previous.runId` is the latest successful run and every checksum passes. `coverage.json` then records `previous.note`.

### Manual override (corrupt live release)
Use this only when the live `data/release.json` or a live data file is corrupt or unverifiable, so every run fails closed (including takedowns). The live site keeps serving until a run succeeds, so there is no hurry. If the cause is transient, just re-run. `ALLOW_LEGACY_LIVE=1` does not help here: it only covers a live site with no `data/release.json` (HTTP 404).

1. Find the last good run: `gh run list --workflow refresh.yml --status success --limit 10`. Pick the newest run whose deployed data you trust.
2. Download its Pages artifact: `gh run download <id> -n github-pages -D <empty-dir>`. Extract the tarball it contains (`mkdir <empty-dir>/x && tar -xf <empty-dir>/artifact.tar -C <empty-dir>/x`). Artifacts are kept 14 days. If they have expired, take the three files from the live site or Git history, after checking them. If you rather want to reuse today's committed files, skip to step 4.
3. Copy `data/places.json`, `data/events.json` and `data/coverage.json` from the extract into `public/data/` (overwrite). Do not copy `release.json`: the override run writes a fresh one.
4. Apply the intended change (for example the takedown, see below) and commit to `main`. A push alone runs the normal `live` mode and fails again, so do not wait for it.
5. Actions, then Refresh data and deploy, then Run workflow, with `recovery = committed` (or `gh workflow run refresh.yml -f recovery=committed`).
6. The log shows a `MANUAL OVERRIDE: using committed data as previous` warning, and `coverage.json` records `previous.kind: committed-override` (also in `release.json`). Per-source volume baselines restart from the committed data.
7. The next scheduled or push run uses `live` again and verifies the release the override deployed. Confirm `previous.kind` is `verified-release`. Never leave the dispatch input on `committed`: schedule and push runs cannot use it, only manual runs.

Each override is a deliberate, owner-approved action. Record it in the plan handoff.

### Withdraw, local check and migration
**Withdraw a source or a place.** Set the source `status` to `withdrawn` (or `quarantined`) in `data/catalogue/sources.json`, or add the ID to `withdrawn` (with a reason) in that source's file in `data/catalogue/`. Its rows then stop being published, fallback included. Rebuild and deploy. **During a recovery failure** (every run fails closed) the takedown cannot deploy normally: commit it, then follow the [manual override](#manual-override-corrupt-live-release). If more than half of a source is removed deliberately, set `rebaseline` `{date, reason}` in the register in the same pull request, or the volume rule restores the old rows.

**Local check without the network.** `RECOVERY=committed npm run import` uses the committed JSON as previous (recorded as `committed` off CI, `committed-override` in CI). Do not regenerate `public/data` unless you are the importer owner.

**`ALLOW_LEGACY_LIVE`.** It was a one-time migration for a live site that had no `data/release.json`. It ran on 17 December 2026 and was removed from `.github/workflows/refresh.yml` after the next run reported `verified-release` (plan 009 slice S6). A test keeps it out of the workflow. The importer still honours the variable, but use the `recovery=committed` override above instead.

## Adding a data source
For events: add an entry to `data/event-sources.json` (terms read, `commercialUse`), a reader in `scripts/events/sources/` if needed, a credit in `src/sources.mjs` and a test with a trimmed fixture.

For places:

1. Confirm the licence allows reuse and record it in `docs/sources.md` with a credit line.
2. Add it to `SOURCES`, map only fields with positive evidence (never infer age or indoor), include `credit`.
3. Add a Playwright test and update `docs/sources.md`.
4. For a reviewed catalogue source (no feed): add it to `data/catalogue/sources.json`, add evidence per field in the municipality file, check every object on its own page, and write a review log. The importer validates the register and the catalogue on every run (a failure falls back with `catalogue-invalid`), and `npx playwright test tests/catalogue.spec.mjs` covers the rules. Never put text or URLs from a restricted source in `data/catalogue/` or `tests/fixtures/`.

## Before real traffic or ads
- Follow the [owner guide](../workstreams/ads-readiness/owner-guide.md) in order. The code is ready with ads off. Accounts, the address, identity details and the decision are the owner's.
- **Turn ads off:** delete the repository variable `PUBLIC_ADSENSE_CLIENT` and run the workflow. Do not return to IPMA or the OSM tile server while ads are on.
- **Map background down:** the list and pins keep working and a notice appears. OpenFreeMap gives no uptime guarantee. To change provider, edit `STYLE_URL` in `src/basemap.ts`, its attribution in `src/basemap-gl.ts`, `src/sources.mjs` and the privacy page.
- **No weather banner:** look for `DWD forecast unavailable` in the build log. The site works without it, and the next build tries again.
- Pick a brand name, check trademark and domain, then set `site`/`base` and the manifest.
- Add a privacy notice covering `localStorage` and geolocation (location is never sent anywhere).

## Release
1. Update package and lock versions together with `npm version X.Y.Z --no-git-tag-version`. The header reads the package version.
2. Check [moderation settings](moderation.md), run the tests and review the diff including generated data. Use a fresh preview server.
3. With authorization, push main, check the Pages deployment, verify the live version and catalog, then publish the release tag at the tested commit. For a rollback, revert the release commit, retest and publish with authorization.

## Local environment (Windows)
Playwright needs `npx playwright install chromium` once. If something else uses port 4321, set another port with `PP_PORT` (for example `PP_PORT=4331 npx playwright test`). Do not stop a server you did not start.

## Regenerate illustrations

Use the [pinned models](sources.md#place-illustration-models) and ComfyUI 0.45.6. For a new render, load the corresponding API graph from assets/thumbnails/src in ComfyUI, queue it and review the result for unsupported details, people and branding. Save the selected PNG beside the graph as NAME_00001_.png, replacing NAME with the graph stem. Keep prompts and seeds in the graph.

From the project root run `python scripts/export-thumbnails.py` with Pillow installed to rebuild all WebPs from approved PNGs. Run `npx playwright test` and inspect the cards in both themes. Recheck Maps matches after changing search fields.

## Reviewed photos

1. Follow the [review rules](../plans/013-real-photos.md#photo-review-rules) and update the [log](../workstreams/place-photos/review.md) and [register](../data/photos.json). Keep originals outside the checkout. Check each crop, including signatures, and review the contact sheet with the owner before release.
2. With Python and Pillow, run `python scripts/import-photos.py --cache <external-cache-directory>`. Reuse the same directory with `--offline` to reproduce from cached sources. A fresh download may reflect a changed Commons file. Compare it with the reviewed version before accepting changes. Respect Retry-After.
3. Check the generated credits and 640 × 394 WebPs (60,000 bytes each, 4,000,000 bytes total). Refresh the [contact sheet](../workstreams/place-photos/contact-sheet.html) with the final images and credits. Run the build and full Playwright suite.
4. For a takedown, remove every mapping using the photo and its register entry, rerun the importer to prune the image and regenerate credits, update the sheet and prepare a patch release. Git history retains earlier copies. For immediate display rollback, empty the register’s `places` object and rebuild. This hides cards’ photos while keeping files publicly accessible until removed.

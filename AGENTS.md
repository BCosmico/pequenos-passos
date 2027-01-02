# AGENTS.md — Pequenos Passos

**Open plans** · [008 · Cloud moderation](plans/008-cloud-moderation.md#resume-here) (P0) is planned. Events and places cover all of Portugal since v0.12.0 ([017](plans/017-events-nationwide.md#resume-here)–[019](plans/019-places-nationwide.md#resume-here), closed). [011 · Place thumbnails](plans/011-place-images.md#resume-here) (P1) has live Maps checks pending for v0.4.0. [015 · Ready for ads](plans/015-ads-readiness.md#resume-here) (P1) shipped v0.8.0 with ads off; the owner steps before ads remain. [010 · Cloudflare](plans/010-cloudflare.md#resume-here) is deferred (P2). See the [plan index](plans/README.md). Skip closed plans unless you need historical context.

**Required handoff.** Before finishing or pausing work, check the [plan index](plans/README.md#handoff-checklist). If pending work, decisions or project state changed, update this file’s summary and known gaps, the index and the affected plan in the same change. Keep this summary short. Link to the next action and put details in the plan. Parallel contributors report changes to the integration owner, who updates shared files.

Read this guide, the status in [README.md](README.md) and the relevant docs for your task.

## What this is
A free, installable mobile website helping parents in Portugal find events across the country and places (council data and reviewed OpenStreetMap places in Lisbon, Cascais, Oeiras and Amadora; automatically screened OpenStreetMap places elsewhere) for babies, toddlers and kids up to 12, with an indoor filter, map and weather-aware suggestions. Built and operated by AI agents with **zero spend**.

- Live: https://bcosmico.github.io/pequenos-passos/
- Repo: https://github.com/BCosmico/pequenos-passos (public; owner GitHub login `BCosmico`)
- Hosting: GitHub Pages, deployed by `.github/workflows/refresh.yml` (on push to `main`, twice daily at 05:17/17:17 UTC, and manual dispatch).

## Commands
| Task | Command |
|---|---|
| Install | `npm ci` |
| Refresh data | `npm run import` (writes `public/data/*.json`) |
| Refresh places elsewhere | `npm run import:osm` (by hand, never in Actions) |
| Dev server | `npm run dev` |
| Build / preview | `npm run build` / `npm run preview -- --port 4321` |
| Tests | `npx playwright test` (builds and serves itself; first run needs `npx playwright install chromium`) |

Run the tests before every push. The site is served under `/pequenos-passos/`, so test URLs use `http://localhost:4321/pequenos-passos/`.

## Layout
- `src/pages/index.astro` — the whole app: markup, CSS, and one client-side TypeScript script (i18n PT/EN, filter sentence and panel, events strip, map, weather, favourites, theme).
- `scripts/import.mjs` — data importer I/O. Events: `scripts/events/` with `data/event-sources.json` and `data/areas.json`. Logic in `scripts/pipeline.mjs`, `catalogue.mjs` (reviewed `data/catalogue/` overlay) and `recovery.mjs` (previous = last verified deployment via `data/release.json`). See `docs/architecture.md` and `docs/runbook.md`.
- `public/data/` — generated `places.json`, `events.json`, `coverage.json`. Committed, so a failed refresh keeps previous data.
- `tests/app.spec.mjs` — Playwright tests (Pixel 7, `pt-PT`, `Europe/Lisbon`).
- `docs/` — `architecture.md`, `sources.md`, `listings.md`, `budget.md`, `runbook.md`.

## Non-negotiable rules
1. **Never guess data.** Missing facts show as "unknown". A selected age needs positive evidence: a place or event matches an age chip only if its documented age range overlaps that chip at all (lenient overlap, `src/ages.mjs`), and the card shows the provider's own wording. Unknown ages never match, are hidden and are counted. Events never inherit an indoor tag. Libraries are labelled "children's activities not confirmed".
2. **A failed or shrunken source keeps its previous data** (record count under 50% of the last run). Never let an import wipe the dataset.
3. **Zero spend.** No paid APIs, accounts or services. Don't copy Google Places or other restricted data. Weather comes from DWD MOSMIX, station 08579.
4. **Privacy.** No registration, no tracking, no ads yet. Ages, favourites, the chosen area, language and theme live only in `localStorage` (always wrapped in try/catch; private mode must not break the app). Don't add analytics or third-party scripts without a consent plan (AdSense in Portugal needs a certified consent platform).
5. **Paths must be relative** (`data/places.json`, `icon.svg`), because the site lives under a sub-path. Never use leading-slash URLs.
6. **Dates use Europe/Lisbon time.**
7. **Both languages.** Every user-visible string goes in both PT and EN dictionaries in `index.astro`. Keep dropdown labels short (they truncate on phones).
8. **Outward-facing or irreversible actions need user confirmation** (new repos, domains, ads, paid anything). Never ask the user to paste tokens in chat; `gh` is already authenticated.

## Conventions
- Commit messages end with the `Co-Authored-By` line given by your harness.
- **Every push to `main` deploys, so it must bump the version** in `package.json` and `package-lock.json` (`npm version X.Y.Z --no-git-tag-version`) and the README header, then tag `vX.Y.Z` and push the tag. Before 1.0, use minor for new features, sources, municipalities or data rules, and patch for fixes, content or data corrections, docs and config.
- Keep the app dependency-light: Astro, Leaflet, Fontsource and MapLibre for the OpenFreeMap background. MapLibre loads when the map opens.
- Add a Playwright test for any new filter or data rule.
- Update `README.md` status and `docs/` when behaviour or decisions change.

## Parallel work

Read [docs/agents.md](docs/agents.md) for file ownership, handoffs and upcoming work. See the [audit](docs/audit.md) and [moderation rules](docs/moderation.md).

## Known gaps (highest value first)
0. **GitHub Actions cannot reach the dados.gov.pt catalogue.** Lisbon and Cascais feeds then use the file address recorded in `scripts/feed-address.mjs`; whether they loaded shows in `coverage.json`. Oeiras (9 places) refreshes only through a local `npm run import` that is committed and released ([runbook](docs/runbook.md#a-data-source-broke)). Nothing warns when data goes stale.
1. No open feed of **indoor play venues / classes** (soft play, museum family programmes). Biggest data gap.
2. Only Cascais has age data; Lisbon sources have none.
3. Events cover the country thinly: Viral gives the first 20 per district and most council feeds had nothing for children; Oeiras and Amadora had none on 2 January. Before ads, review every event source with `commercialUse: "unknown"`. Weather is Lisbon only (DWD station 08579). Casa da Música is non-commercial (ad builds drop it). Rejected candidates: [plan 018](plans/018-more-event-sources.md#resume-here).
4. No place has a documented pushchair entrance, so that filter is hidden. Find openly licensed evidence without assuming routes are accessible.
5. Only 37 cards have approved photos. Check [held candidates](workstreams/place-photos/review.md) at full resolution before extending coverage. Verify Maps search matches and Android handoff for 011. Brand name and domain are unchecked (trademark and availability).
6. GitHub Pages remains the host. Review hosting, consent and local favourites before any future migration or monetisation (010).
7. The Amadora portal restricts commercial reuse. Do not reuse facts from Cascais council websites without permission. Ad-enabled builds exclude 17 uncleared amenity facts. See [ads review](docs/sources.md#advertising-review).
8. Places outside the four municipalities are OSM rows screened automatically, unvisited, refreshed only by hand ([019](plans/019-places-nationwide.md#resume-here)). In the four, outside Lisbon, parks come from OSM, screened by name only, with no visits. No place ages or local forecast in Amadora or Oeiras. No toy library source for Lisbon or Amadora (see [plan 016](plans/016-coverage.md#open-gaps)).

# Architecture

```
dados.gov.pt (CKAN) ─┐
event sources ───────┼─> scripts/import.mjs ─> public/data/{places,events,coverage}.json
                     │                                   │
data/catalogue/* ────┤ (reviewed overlay)               │
DWD forecast ────────┼── (at build time)                 ▼
                     └────────────────────────> Astro static build ─> dist/ ─> GitHub Pages
```

## Future hosting option

GitHub Pages and the combined static JSON files remain the delivery path for [Amadora](../plans/009-municipality-expansion.md#delivery-on-github-pages). [Plan 010](../plans/010-cloudflare.md#resume-here) defers two separate decisions. Cloudflare Workers Static Assets could serve the existing build if hosting needs change. A private D1 database could later feed the same exports if editing and review require shared storage. Either change can be evaluated independently.

## Data pipeline (`scripts/import.mjs`)
- **Places** (4 sources, resolved per dataset slug through CKAN because file names change): Lisbon playgrounds `parques-infantis`, Cascais playgrounds `parques-infantis-3`, Lisbon parks `jardins-parques-urbanos`, Lisbon libraries/archives `bibliotecas-arquivos-e-centros-de-documentacao`.
- **Events** (plan 017): see [Events](#events-scriptsevents).
- **Age tags (lenient overlap, owner decision 2026-12-16)**: one rule for every source, in `src/ages.mjs` (`bandsFor`). A place or event appears under an age chip if its documented age range overlaps that chip at all. Bands are half-open in months: baby [0,12), toddler [12,36), preschool [36,72), school [72,144). A missing minimum counts as 0 and a missing maximum as open; no range at all is unknown and never matches a chip. The importer stores `ages` (band keys) plus an optional language-neutral `ageNote` so the card can show the provider's own wording in PT and EN.
  - Cascais: the dataset splits each playground into a 0–3 zone (`faixas_etarias_ate_tres_anos` = "Sim" → `baby`, `toddler`) and a 3–12 zone (`faixas_etarias_ate_doze_anos` = "Sim" → `preschool`, `school`). Both → all four. `ageNote` = `{ source: 'cascais', zones: ['upto3', 'upto12'] }`. This is our reading of the field names as zones, not a quoted range; the card says "zona até 3 anos" / "zona até 12 anos", which are the provider's field labels.
  - Events: only explicit wording in the title or the source's audience label (`scripts/events/kids.mjs`); the card shows that wording. Lisbon places carry no age data and stay unknown (the plan 005 sample found no usable range).
- **Setting**: libraries are `indoor`; parks and playgrounds are outdoor; events are unknown.
- **Safety**: 3 retries with backoff and 20 s timeouts. A failed source or a drop below 50% triggers fallback to that source's previous rows. "Previous" is the last verified deployment, see [Recovery across runs](#recovery-across-runs). For place feeds, committed rows replace them when their `lastGood.at` is later (none counts as oldest), they pass the same checks and they keep at least half of the previous rows (`coverage.sources.<key>.keptFrom: "committed"`). A local import therefore repairs feeds that GitHub Actions cannot reach. Catalogue (OpenStreetMap) sources do not use this rule. `coverage.json` records per-source status, counts and the run time, and is linked from the footer.
- The [audit](audit.md) filters candidates before publication. Source counts and withheld IDs are available in coverage.json. The eligibility rules also apply to fallback records. Event sources fall back one by one.
- At build time, scripts/community.mjs validates [facility evidence](amenities.md) and [approved comments](moderation.md) against the published IDs. These data are embedded in the HTML. Runtime requests never send drafts to a server. Drafts live in a module-level in-memory map, so they survive list re-renders but not a reload, and are never written to `localStorage`. `places.json` and `events.json` load independently; a failed file shows an error and a retry button only on its own tab. Optional email opens the visitor's mail client.

## Events (`scripts/events/`)

- `data/event-sources.json` lists every source: Agenda LX, Agenda Porto, the Lisbon Metropolitan Area agenda, Viral Agenda, 28 council RSS feeds, CCB, Serralves, Museu do Oriente and Casa da Música. `enabled: false` switches one off. `commercialUse: "no"` (Casa da Música) is read, and `ads.mjs` drops those events from `dist/` (and updates `release.json` there) when a build has ads on. The committed data keeps them.
- `lib.mjs` is the only way to the network. It identifies as `pequenos-passos-importer`, reads `robots.txt` once per host (any error other than 404 means do not read), never retries a 403, 429 or waiting queue, waits 1 s between requests to a host and stops at 150 requests a run (Agenda LX not counted).
- `sources/<adapter>.mjs` only reads and parses. It throws when the page no longer has the expected structure. Facts and a link only: no descriptions or images.
- `kids.mjs` publishes an event only with positive evidence (the source's children section or category, or the title) and drops adult and senior titles.
- `index.mjs` keeps today to today + 90 days (60 if the file passes 500 KB), drops places not in `data/areas.json`, and removes duplicates (same title, municipality and day; the lowest `priority` wins).
- A source that fails, or returns under half of its previous events still to come, keeps the newer of the last release's rows and the committed rows (`coverage.sources.events.bySource.<key>.fetchedAt`). A local import therefore repairs a source that GitHub Actions cannot reach.
- A range given by a source (Viral, Agenda Porto) is listed as every day in it. Check the linked page for session days.

## Places elsewhere (`scripts/osm-places.mjs`, `scripts/import-osm.mjs`)

Places outside the four municipalities are static files, not part of the importer or `release.json`: `public/data/osm/index.json` (counts, bounding box and municipalities per district) and one file per district. The page loads the index at start and a district file only when needed: the chosen district or municipality, districts within 30 km of "near me", and districts of saved places. The whole-country view lists the four municipalities and says how to see the rest. IDs are `osm-<district>-<n|w|r><id>`.

## Reviewed catalogue (`data/catalogue/`)
Hand and agent-reviewed inputs, kept in git and never edited in generated JSON. `sources.json` is the source register (licence, credit, `redistribution`, `commercial`, `status`, snapshot, `rebaseline`). `amadora.json`, `oeiras.json` and `lisboa-osm.json` each belong to one source and hold one record per place with per-field evidence (OSM URL, original ID, licence, credit, changes, dates), `rejected` claims, `mappings` to feed rows, `withdrawn` IDs and `aliases`. `scripts/catalogue.mjs` validates both, builds public rows field by field from an allow-list and withholds a record with a reason from a closed list when its evidence is missing, restricted or mismatched. The importer overlays the rows on the feeds. A catalogue addition survives every refresh because it is input, not output.

- IDs: `am-pi-<n>` (playground) and `am-jd-<n>` (park), allocated from `idSeq`, never reused. `lx-` and `cs-` IDs and saved favourites are untouched.
- Licence classes never merge: OSM rows carry `licences: ["ODbL-1.0"]` and are published as a distinct ODbL portion (see [sources](sources.md#amadora--openstreetmap-catalogue-plan-009)). The importer also writes `odbl-extract.json` with only those rows and a `snapshots` date for each OSM source in it.
- Public safety gate: `assertPublicSafe` runs on the final rows. It checks the key allow-list, the licence of every row and that no value contains a restricted host.
- A future D1 database would hold the same shapes: `toTables` and `fromTables` convert and a test round-trips them. Nothing is provisioned in plan 009.

## Recovery across runs
A fresh Actions runner checks out committed JSON, which can predate what parents see, because the workflow deploys without committing. The importer therefore takes the **last successful deployment** as its previous data.

1. Each build writes `data/release.json` (run ID, SHA, SHA-256 and size of `places.json`, `events.json`, `coverage.json`, catalogue hashes and per-source `lastGood` counts).
2. The next run asks the GitHub API for the latest successful `refresh.yml` run, fetches the live `data/release.json`, and requires the run ID and every file hash to match. Pages may lag, so an identity mismatch is retried (4 attempts, 45 s apart).
3. Each source then advances or falls back on its own. It advances when candidates and eligible rows are both at least 50% of its stored `lastGood`. Otherwise its prior rows are re-audited under the current rules and published, `lastGood` stays unchanged and `consecutiveFailures` grows. A healthy source is never held back by another. Withdrawn, quarantined or withheld records are never resurrected.
4. Any doubt about the previous release fails the job before `upload-pages-artifact`, so `deploy` does not run and the live site stays on the last good release. `npm run verify-dist` re-hashes `dist/data/*.json` against the manifest after the build.
5. Bootstrap: with no earlier successful run the committed JSON is used. The one-time migration (`ALLOW_LEGACY_LIVE=1`, which took the manifest-less live files as previous) ran on 17 December 2026 in run 50123148113. The flag was removed from the workflow after run 50124487918 reported `verified-release`.

Local runs default to `RECOVERY=committed` and need no network for this step.

## Front end (`src/pages/index.astro`)
- Single page, static output, client-side script. Display playgrounds before parks and libraries, prioritising more documented amenities within each type. Geolocation orders by distance. Facility filters combine with AND and require affirmative evidence. State: setting (none, indoor or outdoor), ages, type and area selects, search, near-me sort (geolocation, optional), map toggle, favourites filter, events list with its own date select, pagination of 40.
- Page order: filter sentence, weather or partial-coverage banner, events, places. The sentence always states age, area and setting, and opens a panel that is closed on every load. Search and saved are header buttons. `#status` counts places only.
- Area: the whole country (default), a district or island region (`d:<name>`) or a municipality, remembered in `localStorage` (`area`). Only areas with places or events are listed. An area with no places says so.
- Events: a strip of at most 20 cards shows the next seven days (Europe/Lisbon, today included) or, when empty, all upcoming events; the full list shows 40 and then more. "Ver todos" opens the full list with the date select. Search, area, saved, age and setting apply to events. Type, amenities and near me apply to places only. With an age or setting selected, an event missing that fact is counted in one line and revealed only on request, labelled with what is missing. A documented mismatch is never shown or counted.
- Map: Leaflet, circle markers (teal outdoor, orange indoor) over an OpenFreeMap vector background drawn by MapLibre (`src/basemap.ts`, loaded only when the map opens, about 415 KB compressed, needs WebGL 2). If the background fails, a notice appears and the pins keep working. `STYLE_URL` is the only place that names the service. Directions open Google Maps URL links. Attribution: "OpenFreeMap © OpenMapTiles Data from OpenStreetMap".
- Partial coverage: municipalities in the hand-maintained `partialMunis` list in `index.astro` (Amadora and Oeiras) show a note under the filter sentence ("verified playgrounds and parks only … no events, indoor activities or local forecast"). Their events section says there are no events in this version and offers no agenda link. The ODbL footer credit appears while a published place carries `ODbL-1.0`. It distinguishes municipalities where all published places come from OpenStreetMap from those with mixed sources. A selected age hides and counts places with unknown ages, as for every municipality.
- Weather: the static forecast.json contains Lisbon daily predictions from DWD MOSMIX station 08579 (`scripts/forecast.mjs`): `precipitaProb` is the chance of more than 0.2 mm from 06 to 18 UTC, `tMax` the daytime maximum. It also holds the issue and retrieval times. Missing values are left out. Builds normally run at 05:17 and 17:17 UTC and on deployment. A failed fetch ships an empty forecast and hides suggestions until a successful rebuild. For rain, when `precipitaProb >= 50` a banner offers the indoor filter. Otherwise, or once Indoor is active, a maximum of at least 28 °C can suggest shade. A banner hides while its filter is active. Only today’s Lisbon forecast is used, and it is hidden when the chosen area is outside Lisbon district and the four municipalities with places.
- Theme: follows the system, with a manual ◐ override stored in `localStorage` (`pp:theme`; ages, favourites and language use the `store` helper) and applied by an inline head script to avoid a flash. CSS uses variables and `:root[data-theme]`.
- i18n: PT/EN dictionaries inline; default from `navigator.language`.

## Text pages, credits and ads
- `src/sources.mjs` is the only description of each published source. The credits page (`creditos/`) is built from it. A new source without a group there fails the build. `licencas.txt` collects the licence texts of everything shipped to browsers, including libraries bundled inside MapLibre.
- `privacidade/` must match what the build does. Its text changes with the host, the contact address and whether ads are on. Recheck it whenever a request, a storage key or a third party is added.
- Ads are off unless the build gets both AdSense values (`scripts/site-config.mjs`). `src/ads.ts` is then loaded and adds one labelled ad after the sixth card. Its element never leaves the page once loaded, because moving it would reload the ad. Nothing about the visitor is passed to it.
- With ads on, `scripts/community.mjs` publishes only facts from sources on its allow-list (`CLEARED_FACT_SOURCES`). See the [licence audit](../workstreams/ads-readiness/audit.md).

## Deployment
`refresh.yml`: job `refresh` (checkout, `npm ci`, import, build, upload Pages artifact), then job `deploy` (`actions/deploy-pages`). Pages is configured with `build_type: workflow`. Astro config sets `site` and `base: /pequenos-passos/`. Address, sub-path and the optional Cloudflare Pages job are settings, see [hosting](hosting.md).

## Place illustrations

The pipeline derives thumb after catalogue and recovery processing. The client uses the same [selector](../src/thumbnails.mjs) for older snapshots and to restrict paths to known assets. Parks and libraries use their kind. Playgrounds default to playground. Only cascaisPlay equipment selects a more specific illustration, in this order.

| Evidence | Asset |
|---|---|
| rotativos | spin |
| trepar and escorregas | tower |
| trepar and baloiços | combo |
| trepar | climb |
| baloiços and escorregas | duo |
| baloiços | swing |
| escorregas | slide |

The fixed aspect ratio reserves space before lazy loading. The illustration label is translated and decorative images have empty alt text.

## Reviewed card photos

[photos.mjs](../src/photos.mjs) validates the [register](../data/photos.json) at build time. The page resolves local image paths by place ID. A playground that references a park needs the park in the loaded dataset, so its label and alternate text can identify the subject. A failed image switches to its illustration and loses its photo credit for that visit.

With location, search and filters clear, the list ranks photographed places first and keeps the existing order within both groups. Saved places count as a filter. A download failure leaves the order intact. Images load lazily from the site. External photo links open on user action. Photo maintenance is separate from the scheduled importer, release manifest, recovery and ODbL extract.

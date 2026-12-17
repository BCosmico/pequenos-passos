# Plan 009 design: reviewed catalogue, OSM licensing, cross-run recovery

Frozen 17 December 2026 at `c8f7ed6`. Architect output for plan [009](../../plans/009-municipality-expansion.md). Evidence tags: **[V]** verified today, **[I]** inferred from code or docs, **[U]** unknown. No code was written. Amadora OSM data work (boundary, candidates) is out of scope here.

## 0. Decisions in one screen

1. Reviewed inputs live in `data/catalogue/` (`sources.json` + `amadora.json`). The importer overlays them on automated feeds and never edits generated JSON by hand.
2. Public rows pass a field allow-list and a source-register gate (`redistribution`, `commercial`, `status`). A failing record is withheld with a reason. Evidence for a restricted source is a load error.
3. Amadora IDs are `am-pi-<n>` (playground) and `am-jd-<n>` (park), never reused. Existing `lx-`/`cs-` IDs and favourites are untouched.
4. Recovery uses the **last successful deployment** as "previous". The build writes `data/release.json`. The next run fetches it from the live site and checks it against the latest successful run of `refresh.yml` (GitHub API) and per-file SHA-256. Any doubt fails the job before deploy.
5. Volume rule (`count < 0.5 * last good`) runs per source on candidates and on eligible rows, against stored `lastGood`, not against whatever fallback produced.
6. OSM-derived rows are a **Derivative Database**, not a Collective Database. They ship inside `places.json` as distinct, credited rows labelled `ODbL-1.0`, plus a standalone ODbL extract and notice. Owner must confirm (section 6).

## 1. Catalogue format

Both files are hand/agent-edited, reviewed in git, `schema: 1`. Dates are `YYYY-MM-DD`, review dates are Europe/Lisbon.

### 1.1 `data/catalogue/sources.json` (shared register)

```json
{
  "schema": 1,
  "sources": {
    "amadoraOsm": {
      "publisher": "OpenStreetMap contributors",
      "title": "OpenStreetMap, Portugal extract",
      "url": "https://www.openstreetmap.org/copyright",
      "licence": { "id": "ODbL-1.0", "url": "https://opendatacommons.org/licenses/odbl/1-0/", "class": "odbl" },
      "credit": "OpenStreetMap contributors (ODbL)",
      "redistribution": true, "commercial": true, "shareAlike": true,
      "status": "active",
      "snapshot": { "date": "2026-12-10", "filterId": "amadora-play-v1" },
      "rebaseline": null
    },
    "amadoraCouncil": {
      "publisher": "Câmara Municipal da Amadora",
      "licence": { "id": "non-profit-only", "class": "restricted" },
      "redistribution": false, "commercial": false,
      "status": "quarantined", "reason": "non-profit reuse only; docs/sources.md#advertising-review",
      "restrictedHosts": ["cm-amadora.pt", "geoportal.cm-amadora.pt"]
    }
  }
}
```

- `status`: `active | quarantined | withdrawn`. Only `active` with `redistribution: true && commercial: true` can feed public rows. Commercial is required now, so a later ads decision needs no re-clearance.
- `rebaseline`: `null` or `{ "date", "reason" }`. A reviewed, deliberate drop of more than 50% (rule change, mass withdrawal) sets this once. Recovery then resets that source's `lastGood` at the next run (section 4.5).
- `restrictedHosts` feeds the leak scan (1.5). Restricted sources hold no copied text, only this stub.

### 1.2 `data/catalogue/amadora.json`

```json
{
  "schema": 1,
  "municipality": "Amadora",
  "idPrefix": "am",
  "idSeq": { "pi": 2, "jd": 1 },
  "bbox": { "minLon": -9.28, "maxLon": -9.19, "minLat": 38.72, "maxLat": 38.78 },
  "boundary": { "ev": "ev-boundary", "checked": "2026-12-17" },
  "evidence": {
    "ev-way-111": {
      "source": "amadoraOsm",
      "url": "https://www.openstreetmap.org/way/111",
      "originalId": { "type": "way", "id": 111 },
      "licence": "ODbL-1.0",
      "credit": "OpenStreetMap contributors (ODbL)",
      "changes": "Centroid of way, rounded to 5 decimals. Name copied unchanged.",
      "providerUpdated": "2026-09-02",
      "snapshot": "2026-12-10",
      "reviewed": "2026-12-17"
    }
  },
  "places": [
    {
      "id": "am-pi-1",
      "status": "active",
      "kind": "playground",
      "ids": [{ "source": "amadoraOsm", "type": "way", "id": 111, "retired": false }],
      "values": {
        "name": "Parque Infantil Exemplo",
        "lat": 38.75, "lon": -9.23,
        "setting": "outdoor",
        "address": null
      },
      "evidence": {
        "name": ["ev-way-111"],
        "location": ["ev-way-111"],
        "kind": ["ev-way-111"],
        "setting": ["ev-way-111"]
      },
      "rejected": [{ "field": "shade", "reason": "claim not supported by a reusable source" }],
      "reviewed": "2026-12-17"
    }
  ],
  "mappings": [{ "app": "am-pi-1", "feed": "lx-pi-123", "relation": "distinct", "decided": "2026-12-17" }],
  "withdrawn": [{ "id": "am-pi-2", "at": "2026-12-18", "reason": "duplicate-of:am-pi-1" }],
  "aliases": { "am-pi-2": "am-pi-1" }
}
```

Rules, enforced by the loader (section 5):

- **Field vocabulary**: `values` keys are exactly the public place fields: `name, address, lat, lon, setting, ages, ageNote, equipment, website, note, updated`. `kind` and `id` are record keys. Anything else is a load error.
- **Evidence is per field.** `evidence.<field>` lists evidence keys. Several fields share one evidence record when they share an origin (as above). A mixed record uses different keys per field, for example `location: ["ev-way-111"]`, `equipment: ["ev-op-7"]`. Evidence key, `source`, and `licence` must match the register, or the record fails with `evidence-mismatch`.
- **Field gating.** A value with no evidence from an eligible source is dropped (published as unknown: `ages: []`, `equipment`/`website`/`note` absent). If `name` or `location` is dropped the record is withheld: `no-reusable-name` or `no-reusable-coordinates`. A centroid is stored with its method in `changes`. An entrance is never claimed.
- **`rejected`** lists claims reviewed and refused (for example shade). They never publish and stop a later refresh re-adding them. Fields named there stay unknown.
- **Positive evidence only** for `ages`, `equipment`, `setting` other than `outdoor` (rule 1 in AGENTS.md). OSM `playground` tags alone give `setting: outdoor` only if the review says so.
- **Credit** published for a row = distinct, sorted evidence credits joined by `; `.
- **Licence classes never merge.** A row's `licences` = the set of evidence licences. A row with `odbl` evidence is an ODbL row. Value-level merging of OSM values into a CC0/CC BY row, or the reverse, is forbidden (section 2.3).

### 1.3 Public output additions

New optional row fields: `licences: string[]` (for example `["ODbL-1.0"]`) and `catalogue: 1` (loader-set provenance marker). `source` is the register key (`amadoraOsm`). Existing fields keep their meaning. The UI ignores unknown fields, so Dev1 depends only on `credit`, `municipality`, `source`.

### 1.4 Load-time enforcement (restricted/private)

1. Allow-list copy: public row is built field by field from `PUBLIC_PLACE_FIELDS`. No spread of the catalogue record.
2. Register gate per evidence record: source exists, `status: active`, `redistribution && commercial`. Else the field is dropped, or the record is withheld if it was `name`/location. Reasons are `source-quarantined`, `source-withdrawn`, `licence-not-redistributable`.
3. Withhold reasons form one closed enum, reported in `coverage.json` by ID: `invalid, no-reusable-name, no-reusable-coordinates, outside-municipality, withdrawn, source-quarantined, source-withdrawn, licence-not-redistributable, evidence-mismatch, duplicate-of:<id>`.
4. `assertPublicSafe(rows, register)` runs on the final `places.json` rows and on fallback rows before writing. It checks the key allow-list, that every `licences` entry belongs to an active eligible source, and that no string value contains a `restrictedHosts` entry. Failure aborts the import.
5. Repo rule: catalogue and fixtures hold no text copied from restricted sources and no private notes. A test greps `data/catalogue` and `tests/fixtures` for `restrictedHosts`.

## 2. Identity and merges

### 2.1 IDs

- `am-pi-<n>` playground, `am-jd-<n>` park. Matches audit's `/-\d+$/` **[V: audit.mjs:40]**. `n` is assigned from `idSeq` (highest ever used per kind) and increments by one. Withdrawn IDs stay reserved. The loader fails when an `id` exceeds `idSeq` or is reused.
- `ids[]` maps each OSM object to the app ID: `(source, type, id)` is unique across the catalogue. If OSM re-maps an object (node becomes way), add the new ref and set `retired: true` on the old one. The app ID does not change.
- The prefix is per municipality (`idPrefix`), checked against the ID. Duplicate IDs fail closed in `auditPlaces` and globally (2.4).
- Favourites are strings in `localStorage`. `lx-` and `cs-` IDs are never renamed. IDs are not derived from OSM numbers, so a place is stable across snapshots.

### 2.2 Aliases

Catalogue `aliases` follow `src/aliases.mjs` semantics: old ID to canonical, no self, no chain, target must exist (`checkAliases`). `src/aliases.mjs` stays the single runtime source. It exports `idAliases = Object.freeze({ ...legacy, ...amadoraAliases })`, importing `data/catalogue/amadora.json` with `import ... with { type: 'json' }` (Node 22 and Vite). A new municipality adds one import line. **[U]** Astro 7 and Vite JSON import attributes: Dev2 confirms in slice S2. Fallback is a build-time generated `src/aliases.generated.mjs`.

### 2.3 Merge rules between catalogue and feeds

- `mappings[]` decides every pair explicitly: `relation` is `same | distinct`. No automatic merge from names or distance. Auto-detection only **flags** candidates (within 50 m or the same normalised name) in `coverage.json` `sources.<key>.review`.
- `same` between an OSM row and a CC0/CC BY feed row: the feed row stays canonical (its ID is already in favourites) and the OSM record is **withdrawn** with `duplicate-of:<feedId>`. No OSM value is copied into the feed row. Reverse (feed row is the duplicate): add the feed ID to `aliases` and withhold it via a deny entry in `audit.mjs` (existing `duplicates` pattern).
- Between two catalogue records (both ODbL), merging is allowed. Old ID goes to `aliases`, `withdrawn` gets `duplicate-of`.
- **Conflicts**: where a mapped pair differs in name or location (more than 50 m), the catalogue value with evidence wins, the feed value is used otherwise, and the pair is reported in `coverage.json` as `review: [{ id, field, with }]`. IDs and field names only, no values (values could be restricted). Conflicts never block publication.
- **Preservation**: generated JSON is always rebuilt from feeds plus catalogue overlay. A catalogue addition survives every refresh because it is source input, not output.

### 2.4 Global ID uniqueness

`auditPlaces` runs per source today **[V]**, so a cross-source ID clash is undetected **[I]**. Add `assertUniqueIds(allRows)` after all sources, failing the run.

### 2.5 Mapping to future D1 tables (no provisioning in 009)

| Catalogue | Table and key |
| --- | --- |
| register `sources.<key>` | `sources(key PK, publisher, licence_id, class, credit, redistribution, commercial, status, rebaseline)` |
| `places[]` (id, kind, status, municipality) | `places(id PK, municipality, kind, status, reviewed)` |
| `places[].values.*` | `place_values(place_id, field, value_json, PK(place_id, field))` |
| `places[].evidence.*` | `field_evidence(place_id, field, evidence_key)` |
| `evidence{}` | `evidence(key PK, source_key FK, url, original_type, original_id, licence, credit, changes, provider_updated, snapshot, reviewed)` |
| `places[].ids[]` | `place_ids(place_id, source_key, type, id, retired, UNIQUE(source_key, type, id))` |
| `aliases{}`, `withdrawn[]`, `mappings[]` | `aliases(from_id PK, to_id)`, `withdrawals(id PK, at, reason)`, `mappings(app, feed, relation, decided)` |
| `release.json` sources | `source_runs(run_id, source_key, candidates, eligible, status, reason, at)` |

`toTables(catalogue)` and `fromTables(tables)` (section 5) produce and consume exactly these shapes as plain arrays. The round-trip test proves IDs, aliases, evidence and public fields survive.

## 3. Audit interaction

- `auditPlaces(rows, opts = {})`. New `opts.reviewed: Set<string>`, supplied only by the loader (a feed row cannot self-declare). Reviewed IDs skip the Lisbon-specific name rules (`school-access-unverified`, `play-unverified`, `park-unverified`, family-branch, duplicates map) and keep: `invalid` (name, ID format `/-\d+$/`, prefix matches municipality), unknown `kind`, coordinate bounds, and the duplicate-ID throw. Fail closed: a reviewed ID that is not in the loader set is audited as a normal row.
- Counts per source, reported in `coverage.json`:
  - `records`: entries in the source file or feed.
  - `candidates`: rows surviving loader/adapters (coordinates, bounds, licence and register gates).
  - `kept`: rows surviving `auditPlaces`.
  - `withheld`: ID to reason.
- The 50% rule applies to `candidates` against `lastGood.candidates`, and to `kept` against `lastGood.eligible`. The existing `checkVolume(count, prev)` is unchanged and still exported. Baselines now come from stored state (section 4.4). Today the eligible check compares with a re-audited fallback, which shrinks when rules tighten **[V: import.mjs:125]**.
- Catalogue sources use the same rule. A deliberate shrink needs `rebaseline` in the register. Otherwise it is treated as a drop and prior rows are restored.

## 4. Cross-run recovery

### 4.1 Why this mechanism

Committed JSON is stale because the workflow deploys without committing **[V: refresh.yml; live and committed `places.json` are byte-identical today, sha256 `1cbf0094…`, so the gap is latent]**. Rejected: bot commits (needs `contents: write`, history noise, workflow loops), Actions cache (7-day eviction, no integrity), artifacts (expire, the Pages artifact is not downloadable by later runs). Accepted: the deployed site is the persistent store, verified by manifest and API.

### 4.2 Release manifest (`public/data/release.json`, generated)

```json
{
  "schema": 1, "runId": "4812345678", "runAttempt": 1, "sha": "<GITHUB_SHA>", "ref": "refs/heads/main",
  "generatedAt": "2026-12-18T05:20:01.000Z",
  "files": {
    "places.json": { "sha256": "…", "bytes": 91234, "count": 476 },
    "events.json": { "sha256": "…", "bytes": 5120, "count": 9 },
    "coverage.json": { "sha256": "…", "bytes": 8123 }
  },
  "catalogue": { "sources.json": "<sha256>", "amadora.json": "<sha256>" },
  "sources": {
    "amadoraOsm": {
      "status": "ok",
      "lastGood": { "candidates": 10, "eligible": 10, "at": "2026-12-18T05:20:01.000Z", "runId": "4812345678" },
      "consecutiveFailures": 0, "lastFailure": null
    }
  },
  "previous": { "runId": "4812000000", "kind": "verified-release" }
}
```

`status`: `ok | fallback`. `lastFailure`: `{ at, reason }`. Written last by the importer, from the exact bytes written. The `verify-dist` step re-hashes `dist/data/*.json` against it after the build. It contains no private data.

### 4.3 Resolving "previous" (`resolvePrevious`)

Inputs: `GITHUB_REPOSITORY`, `GITHUB_RUN_ID`, `GITHUB_TOKEN`, `SITE_URL` (default `https://bcosmico.github.io/pequenos-passos/`), `RECOVERY` (`live` in CI, `committed` locally and default off-CI), `ALLOW_LEGACY_LIVE`.

1. `GET /repos/{r}/actions/workflows/refresh.yml/runs?status=success&per_page=10` with the token. Drop the current `GITHUB_RUN_ID`. `latest` is the newest remaining. Non-200, a network error, or malformed JSON is `api-unreachable`: **fail**.
2. Fetch `${SITE}data/release.json` (query `?r=<runId>`, header `cache-control: no-cache`, 20 s timeout, 3 tries). Classify by HTTP status. 404 and 410 mean absent. Timeouts, 5xx, and non-JSON bodies mean unreachable.

| API `latest` | live `release.json` | Outcome |
| --- | --- | --- |
| none (`total_count` 0 after dropping current) | any | **`committed-bootstrap`**: use committed JSON. This is the only "no prior deployment" case. |
| exists | 200 and valid | verify (below) → `verified-release` |
| exists | 404, and live `places.json` and `coverage.json` 200 and parse | `legacy-live` only if `ALLOW_LEGACY_LIVE=1`: use those live files as previous (what parents see now). Else fail. |
| exists | unreachable / any other | **fail** `site-unreachable` or `inconsistent` |

3. Verify: `manifest.schema === 1`; `String(manifest.runId) === String(latest.id)`; each listed file is fetched (same cache-busting) and its sha256 and `bytes` equal the manifest, then parsed. If the run id differs, retry the whole step up to 5 times, 60 s apart (Pages propagation lag, **[U]** observed lag). Then fail `identity-mismatch`. Any checksum or parse error: fail `checksum-mismatch`.
4. A failure throws `RecoveryError(code)`. The refresh job exits non-zero before `upload-pages-artifact`, so `deploy` never runs. The live site stays on the last good release and the next schedule retries.

**One-time migration.** The live site has no manifest **[V: `data/release.json` returns 404 today]**. The first push with this change runs with `ALLOW_LEGACY_LIVE: '1'` set in `refresh.yml`, takes the `legacy-live` row, and deploys the first manifest. Slice S6 removes the flag once a verified-release run has succeeded. Without the flag a manifest-less live site is an error, so a lost or corrupted deploy cannot silently demote to older data. Legacy trust is weaker (no identity check). Accepted because the data is already public and the path is used once.

**Permissions.** Job `refresh`: `contents: read`, `actions: read`. Token via `env: GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}` on the import step only. `deploy` is unchanged (`pages: write`, `id-token: write`). The API and site are public, so unauthenticated would also work at about 60 requests an hour. The token only avoids rate-limit noise. The `concurrency` group already serialises runs, so "latest success" is stable while a run executes.

Failed deploy: the API lists only successful runs, so a deploy that failed without landing leaves the older good release in place. Amended after review (M2): a deploy that reported failure but landed is accepted only when its manifest's `previous.runId` is the latest success and every checksum passes, since it is what parents see. Two such landings in a row need the manual override (`docs/runbook.md`).

### 4.4 Per-source decision (`decideSource`, `nextSourceState`)

Inputs per source: prior `lastGood` and prior rows (from the verified previous), `candidates`/`eligible` counts or a fetch error, and `rebaseline`.

- **Advance** when the fetch succeeded, `candidates >= 0.5 * lastGood.candidates` and `eligible >= 0.5 * lastGood.eligible`. Exactly half passes (`count < prev * 0.5` is the failure test). New rows replace prior rows. `lastGood` becomes the new counts and `at`, `consecutiveFailures` 0.
- **Fallback** otherwise, with reason `fetch-failed | candidate-drop | eligible-drop | catalogue-invalid`. Take the source's prior rows (by `source` key), drop any `withdrawn`/quarantined/withheld by **current** rules (`auditPlaces`, register gate, `assertPublicSafe`), and publish them. `lastGood` is **not** changed (counts and `at` survive repeated failures). `consecutiveFailures++`, `lastFailure = { at, reason }`.
- A source with no prior (first run) and a failure publishes nothing and records the failure.
- Healthy sources advance independently. One failing source never blocks another.
- **Never resurrected**: fallback filters prior rows against `withdrawn[]`, register `status`, `deny`/withhold rules, and aliases-as-duplicates. A successful run replaces the source wholesale, so records the source dropped stay gone.
- `rebaseline` (register): when set and its `date` is later than `lastGood.at`, the next successful run sets `lastGood` to the new counts without a volume check, and the PR that edits the register is the review.
- Events keep `selectEvents` page logic. Their `lastGood.eligible` is `familyEvents`, replacing `previous.length` as the baseline.

`coverage.json` per source adds: `status`, `fallbackReason`, `lastGood`, `consecutiveFailures`, `lastFailure`, `review`. Existing fields (`ok`, `records`, `candidates`, `kept`, `license`, `withheld`, `keptPrevious`, `error`) keep their meaning. Root adds `previous: { kind, runId }`.

### 4.5 Worked example (required fixtures)

Setup: `amadoraOsm` has 6 rows committed. Run A published 10 (manifest `lastGood` 10/10) and is the latest successful run.

| Run (clean runner) | Previous resolved from | Feed result | Decision | Published |
| --- | --- | --- | --- | --- |
| R1 | Run A live release (10 rows), **not** committed 6 | timeout | fallback `fetch-failed`, failures 1 | 10, `lastGood` 10/10 |
| R2 | R1 release (10, failures 1) | 4 eligible, 4 candidates | 4 < 5, fallback `eligible-drop`, failures 2 | 10, `lastGood` 10/10 |
| R3 | R2 release | 5 eligible, 5 candidates | 5 is not < 5, advance | 5, `lastGood` 5/5 |
| R4 | R2 release | 10 candidates, 4 eligible | candidates pass, eligible 4 < 5, fallback `eligible-drop` | prior 10 re-audited |

Also tested: corrupt snapshot (sha mismatch → `checksum-mismatch`, no output), failed deploy (run not in API list, older release chosen), unrelated healthy source advancing while another falls back, a withdrawn ID missing from fallback, legacy flag on and off, `api-unreachable`, bootstrap with zero prior runs.

## 5. Module boundaries and frozen interfaces

**Dev2** owns `scripts/import.mjs`, `scripts/audit.mjs`, `scripts/catalogue.mjs` (new), `scripts/recovery.mjs` (new), `scripts/pipeline.mjs` (new), `scripts/verify-dist.mjs` (new), `src/aliases.mjs`, `.github/workflows/refresh.yml`, `tests/catalogue.spec.mjs`, `tests/recovery.spec.mjs`, `tests/pipeline.spec.mjs`, `tests/audit.spec.mjs`, `tests/fixtures/{catalogue,recovery}/`. **Dev1** owns `data/catalogue/*.json` content, `src/pages/index.astro` (UI and i18n), `public/data/LICENCE.md`, docs text (`docs/sources.md`, `docs/architecture.md`), and Playwright UI specs (`tests/amadora.spec.mjs`) with `tests/fixtures/ui/`. Only the import owner regenerates `public/data/*` (docs/agents.md).

All modules are ESM, Node built-ins only, no new dependencies, and take dependencies by injection (`fetch`, `readFile`, `now`).

```js
// scripts/catalogue.mjs
export const PUBLIC_PLACE_FIELDS;                 // frozen array
export const WITHHOLD_REASONS;                    // frozen array of reason strings
export function loadRegister(json): Register;     // validates schema 1
export function loadCatalogue(json, register): Catalogue;      // throws CatalogueError on structure/ID/idSeq/alias errors
export function catalogueRows(cat, register, { now }): { source, records, rows, withheld: Record<string,string>, review: [] };
export function applyMappings(catalogueRows, feedRows, mappings): { rows, review };
export function assertPublicSafe(rows, register): void;        // throws PublicSafetyError
export function assertUniqueIds(rows): void;
export function toTables(cat): Tables;  export function fromTables(tables): Catalogue;

// scripts/recovery.mjs
export class RecoveryError extends Error { code }  // api-unreachable|site-unreachable|manifest-invalid|identity-mismatch|checksum-mismatch|inconsistent
export const sha256 = (bytes) => string;
export function decideSource({ prior, candidates, eligible, fetchError, rebaseline, now }): { action:'advance'|'fallback', reason, state };
export function buildRelease({ run, files, catalogue, sources, previous }): Release;
export function verifyRelease(release, fetchedFiles, latestRun): void;
export async function resolvePrevious({ env, fetch, readCommitted, now, sleep }): Promise<{ kind, places, events, coverage, release }>;

// scripts/pipeline.mjs
export async function runPipeline({ previous, adapters, catalogues, register, run, now }): { places, events, coverage, release, files };

// scripts/audit.mjs (existing exports unchanged)
export function auditPlaces(rows, opts = { reviewed: new Set() }): { places, withheld };
```

`import.mjs` becomes I/O wiring only (fetch, read catalogue, call `resolvePrevious` then `runPipeline`, write four JSON files, run `verify-dist` later). **Byte-stability gate**: with the current committed data as previous and the same feed responses, `places.json` for Lisbon and Cascais rows is identical before and after the refactor.

**Tests.** Node-level specs use `@playwright/test` as runner (`tests/audit.spec.mjs` pattern **[V]**). Fixtures: `tests/fixtures/catalogue/{register.json, municipality.json, bad-*.json}` synthetic only (`Parque Exemplo`, IDs `zz-pi-1`, OSM numbers in the 900000000 range), `tests/fixtures/recovery/` for manifests built by helper functions, `tests/fixtures/ui/places-amadora.json` for UI specs injected with `page.route('**/data/places.json', …)` so UI tests do not depend on committed data. Required cases: invalid coordinates, duplicate IDs, unavailable feed, 4/5/10 thresholds, restricted field leak, mixed evidence (location cleared, shade rejected → unknown), conflicting claims, repeated merges idempotent, withdrawal of permission (register flips to `withdrawn`), verified additions surviving a feed refresh, stable IDs across two imports, and round-trip `fromTables(toTables(c))` deep-equals the fixture.

## 6. OSM licence and attribution assessment

**Sources read today:** [ODbL 1.0 text](https://opendatacommons.org/licenses/odbl/1-0/) [V], [OSMF Attribution Guideline](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines) (adopted 2021-06-25) [V], [Produced Work Guideline](https://osmfoundation.org/wiki/Licence/Community_Guidelines/Produced_Work_-_Guideline) (endorsed 2014-06-06) [V], [Collective Database Guideline](https://osmfoundation.org/wiki/Licence/Community_Guidelines/Collective_Database_-_Guideline): the page exists but says "There is currently no text in this page" [V]. So there is **no OSMF safe harbour** for collective databases.

**Findings.**

- ODbL §1.0 defines a Collective Database as "this Database in **unmodified form**" in a collection of independent databases. §1.0 defines a Derivative Database to include extracting or re-utilising a Substantial part in a new form. Our importer selects, filters, computes centroids and renames fields. That output is a **Derivative Database [I]**, so "Collective Database" does not describe the OSM rows.
- §4.4 share-alike: a Derivative Database that is Publicly Used must be under ODbL (or a compatible licence). §4.5a: Collective Databases need not be ODbL, but the licence still applies to the OSM part. §4.2: copy or URI of the licence and keep notices, in the database and in documentation. §4.6: offer a machine-readable copy of the derivative database, or the alterations and the method.
- Produced Work guideline: output intended for extraction of the data is a database, not a Produced Work. `places.json` is fetched by the app and downloadable, so it is a database **[I]**. The rendered web page (list, map) is a Produced Work needing the §4.3 notice, and the Attribution Guideline says the attribution must be visible without interaction and be a link to openstreetmap.org/copyright or equivalent.
- Attribution Guideline, "Databases": credit OpenStreetMap, include the ODbL text or a link as part of the database, and put notices where users look (readme, data or metadata).
- ODbL permits commercial use with attribution and share-alike **[V]**, so the ads review is not blocked by OSM. Tiles are a separate policy (`docs/sources.md`).

**Recommendation: ship, with the OSM rows as a distinct ODbL portion of the combined file.**

1. In `places.json`, OSM rows carry `source: "amadoraOsm"`, `licences: ["ODbL-1.0"]`, `credit: "OpenStreetMap contributors (ODbL)"`. No value from a CC0 or CC BY source is copied into an OSM row, and none from OSM into other rows (section 2.3), so the portions stay separable. Rows we add to an OSM row (review date, our own fields) are also ODbL.
2. Generate `public/data/odbl-extract.json`: the OSM-licensed rows only, with a header `{ licence, licenceUrl, attribution, snapshot, method }`. Hand-written `public/data/LICENCE.md` states that the file is a mix, which rows are ODbL (`licences` contains `ODbL-1.0`), the ODbL URL, that other rows keep CC0 / CC BY, and where the filter lives (`scripts/catalogue.mjs`, `data/catalogue/`). This meets §4.2 (notice in data and documentation), §4.4 (the derivative is offered under ODbL) and §4.6 (a copy is offered and the method is public).
3. Repo: add `data/catalogue/LICENCE.md` (same statement for the catalogue's OSM-derived records) and a short pointer in `README.md`. Code stays under its current licence.
4. App credit (PT and EN) per section 7, plus Leaflet's tile attribution changed to "© OpenStreetMap contributors" linked to `https://www.openstreetmap.org/copyright`.

**Residual risk (medium-low).**

- A court or the OSMF could treat the whole `places.json` as one Derivative Database, which would require it all under ODbL. CC0 content can go under ODbL, but CC BY 4.0 content (Cascais) would need an owner decision **[U]**. Mitigation: `partitionByLicence(rows)` in `catalogue.mjs` lets us move to `places-osm.json` (app loads two files) in one small change. Keep that as the stated escape hatch.
- Substantial-extraction thresholds are not tested. The 100-feature figure in the Attribution Guideline covers static images only. Do not rely on it for the database.
- OSM contributor edits after the snapshot are not reflected. Rows are a reviewed snapshot with `providerUpdated` and `snapshot` dates, so there is no ongoing re-use. OSM vandalism, `access=private` and name errors are caught by manual review (Dev1).
- This is a licensing position, not legal advice. AGENTS rule 8 applies: confirm with the owner before publishing the notice or the first OSM row.

## 7. UI requirements (Dev1, `src/pages/index.astro`)

- The selector already derives from places and events. No code change is needed for Amadora to appear, but ship it only after an owner-approved catalogue with ≥1 reviewed place.
- **Partial coverage note** when Amadora is selected (data-driven list `partialMunis = ['Amadora']`):
  - PT: "Cobertura parcial: só parques infantis e jardins verificados, a partir do OpenStreetMap. Sem eventos, atividades interiores nem previsão local."
  - EN: "Partial coverage: verified playgrounds and parks only, from OpenStreetMap. No events, indoor activities or local forecast."
- **Events tab, Amadora selected**: reuse the `noMuni` empty state, wording "Sem eventos para Amadora nesta versão" / "No events for Amadora in this version". **No agenda link** unless Dev1 verifies an official agenda URL and its terms. Leave it out otherwise. Do not use the restricted council directory as a link source for data. A plain link-out is a separate decision.
- **Weather**: the banner text already says Lisbon (`rain: 'Rain is forecast in Lisbon today…'`). Keep "Lisboa/Lisbon" in both languages. Do not show it as local weather when Amadora is selected. Do not add new forecast sources. Test the text with Amadora selected.
- **Credits (footer `foot1`)**: add PT "Espaços em Amadora: contribuidores do OpenStreetMap (ODbL)." and EN "Places in Amadora: © OpenStreetMap contributors (ODbL)." with links to `https://www.openstreetmap.org/copyright`, the ODbL URL, and relative `data/LICENCE.md`. Change the map credit to "© OpenStreetMap contributors" with the copyright link. Both languages, short labels (rule 7). Paths relative (rule 5).
- **Cards**: `r.credit` already renders. Age chip selected → Amadora rows (ages unknown) are hidden and counted, even if no matches remain (rule 1). No amenities, no accessibility claims.
- **Map/list**: Amadora framing, favourites saved and kept after reload. The first 2 to 3 pins are checked by hand against the evidence URL before release.

## 8. Ordered work slices

**Dev2 (all on `main` locally, no push; integrator publishes):**

| # | Slice | Acceptance |
| --- | --- | --- |
| S1 | `catalogue.mjs` + register/catalogue schema validation + fixtures + `tests/catalogue.spec.mjs` | invalid/duplicate IDs, gating reasons, allow-list, restricted leak scan, round trip, mixed evidence tests pass |
| S2 | `audit.mjs` `reviewed` option, `assertUniqueIds`, `aliases.mjs` catalogue merge | existing `audit.spec.mjs` unchanged and green. Feed row cannot self-declare reviewed. JSON import works in Node and `npm run build` |
| S3 | `recovery.mjs` pure functions + `tests/recovery.spec.mjs` | worked example (R1 to R4), thresholds 4/5/10, corrupt manifest, identity mismatch, api/site unreachable, bootstrap, legacy flag |
| S4 | `pipeline.mjs` refactor, `import.mjs` wiring, catalogue source, `release.json`, new coverage fields | byte-stable Lisbon/Cascais rows. `release.json` hashes match files. `npm run import` locally with `RECOVERY=committed` still works |
| S5 | `refresh.yml` (`actions: read`, token env, `ALLOW_LEGACY_LIVE: '1'`), `verify-dist.mjs` | local run with `RECOVERY=live` and a read-only token hits the real API and live site read-only and reports `legacy-live` |
| S6 | After the first manifest deployment, remove the legacy flag | a following run reports `verified-release`. Integrator confirms |

**Dev1 (can start immediately, independent of S1 to S5 apart from the frozen shapes):**

| # | Slice | Acceptance |
| --- | --- | --- |
| D1 | i18n strings, partial note, events empty state, footer/map credits, `public/data/LICENCE.md`, `data/catalogue/LICENCE.md` drafts | PT/EN parity, no leading-slash paths, text matches section 7 |
| D2 | `tests/amadora.spec.mjs` with `tests/fixtures/ui/` and `page.route` | Pixel 7, PT and EN: selector, list/map agreement, combined filters, empty results, clear filters, favourites after reload, age chip hides/counts unknowns, Lisbon/Cascais unchanged |
| D3 | `data/catalogue/sources.json` and `amadora.json` from the OSM data work, after S1 validates the format | loader passes with zero errors. Every row has evidence. Owner-approved list. Reasons reconcile with `withheld` |
| D4 | docs: `docs/sources.md` (OSM row), `docs/architecture.md` (catalogue, recovery), `docs/runbook.md` (recovery failure codes, restore) | doc links resolve |

Integrator (not a Dev slice): regenerate `public/data/*`, run `npm run build` and `npx playwright test`, reconcile published/withheld counts by reason, review every pilot pin, update plan 009, `AGENTS.md`, plan index, then push with owner approval.

## 9. Risks and open questions

1. **Owner decisions needed:** accept the ODbL position in section 6 (outward-facing licence statement). Accept the one-time `ALLOW_LEGACY_LIVE` migration.
2. **Pages propagation lag** can make a correct manifest look stale for a few minutes **[U]**. Mitigated by 5 x 60 s retries. If it still fails, the job fails safe.
3. **Token and API**: `actions: read` on a public repo with `GITHUB_TOKEN` is assumed sufficient **[I]**. S5 proves it locally with a read-only token before the first push.
4. **Rule change vs volume rule**: a new withhold rule can drop eligible rows below 50% and trigger fallback. `rebaseline` is the reviewed way through.
5. **Aliases JSON import** under Astro/Vite **[U]**, fallback described in 2.2.
6. **Border sites** and parks containing playgrounds: one record per playground, and a park counted separately only if it meets park rules. Dev1 records the choice per case in `changes`.
7. **Events/weather** for Amadora remain absent. Revisit only with a verified, licensed source.
8. **`ALLOW_LEGACY_LIVE` left on** weakens recovery. S6 is a tracked gate in plan 009 and cannot be skipped.

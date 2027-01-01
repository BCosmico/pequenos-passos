# 014 · OpenStreetMap beside council data

P2 · In progress · Claude Opus 5.6 (manager) · branch `dev-team/osm-places-9d4b` · 1 January 2027

## Resume here

**Done on the branch, not published:** 40 new playgrounds (19 Oeiras, 16 Lisbon, 5 Amadora) reviewed from 70 leads, a snapshot date per source, tests, docs and licence notices. S1 (pipeline part), S2, S3, S4, S5 and S6 (data part) are finished.

**Owner decisions, 1 January 2027:** add OpenStreetMap beside the council data in the order Oeiras, Lisbon, Amadora. ODbL rows are approved for Oeiras and Lisbon. Release of these places is approved once the review and tests pass. That approval does not cover 013, 015 or hiding council pins.

**Next:** wait for 015 to report its reviewed `index.astro`, footer and credits commit (branch `dev-team/ads-readiness-7e2a`, which itself waits for 013). Then:

1. Merge that branch into this one. Keep this version of plan 014 and of `workstreams/osm-source/`.
2. Footer: say that all places in Oeiras and Amadora, and only some in Lisbon, come from OpenStreetMap (PT and EN). Add Oeiras to `partialMunis`, not Lisbon. Add `oeirasOsm` and `lisboaOsm` to `src/sources.mjs`.
3. Update the tests that count places (`tests/plan009-verify.spec.mjs` expects 20 Amadora rows and three municipalities in the selector). Add PT and EN tests for the footer and notes.
4. Run `npm run import`, `npm run build`, `node scripts/verify-dist.mjs dist`, then the full suite through `heavy.py`. Council rows may change only through the council feeds.
5. Ask the S6 reviewer to check the page part. Then release, if 013 and 015 are approved too. Otherwise ask the owner.

**Evidence:** verdicts in [review-oeiras.md](../workstreams/osm-source/review-oeiras.md), [review-lisboa.md](../workstreams/osm-source/review-lisboa.md) and [review-amadora.md](../workstreams/osm-source/review-amadora.md), pins in [council-pins.md](../workstreams/osm-source/council-pins.md). Unit tests: `npx playwright test --config workstreams/osm-source/playwright.unit.config.mjs` (one audit test needs a built `dist`).

**Known limits:** nobody has checked the places on the ground. The Maps photo search goes by name, so "Jardim Campo de Ourique" (`lo-pi-9`) may open another garden 580 m away. Directions use coordinates and are not affected. One Lisbon playground has an OSM age tag that the card can't show yet.

Baseline: v0.5.0 at `e8fcb22`. Measurements and scripts are in [workstreams/osm-source](../workstreams/osm-source/README.md).

## Goal

Keep the council feeds for Lisbon and Cascais. Add reviewed OSM playgrounds where the councils have nothing: Oeiras first, then missing Lisbon spots, then the rest of Amadora. This gives up to 70 new places, before review.

## What was measured

OSM data of 1 January 2027, inside each municipal boundary, against the published rows. "Usable" leaves out private access and school grounds.

| | Lisbon | Cascais | Amadora | Oeiras |
| --- | --- | --- | --- | --- |
| Playgrounds in OSM | 370 | 117 | 99 | 91 |
| Usable | 309 | 105 | 89 | 81 |
| Usable with a name, or inside a named park | 229 | 34 | 46 | 28 |
| Usable with any age tag | 12 | 0 | 1 | 0 |
| Council playgrounds published | 217 | 142 | none | none |
| Council playgrounds with nothing in OSM within 60 m | 17 | 59 | – | – |
| Council playgrounds with ages / equipment | 0 / 0 | 58 / 112 | – | – |
| New OSM spots over 60 m from a council row | 86 | 13 | – | 73 |
| New spots with a name or named park | 32 | 2 | 12 not yet published | 26 |

## Why OSM does not replace the councils

1. **Lisbon: it is largely the same data, older.** 164 of the 370 OSM playgrounds are tagged `source=dadosabertos.cm-lisboa.pt`. Of the 154 with the same name as a council row, 80 were last edited in March 2018. The 92% match is therefore not independent proof that either source is right.
2. **Cascais: it would lose 59 of 142 playgrounds**, and every documented age and equipment list. Cascais is our only source of ages, so the age filter would stop returning places there.
3. **Names.** 71 of the 105 usable Cascais playgrounds have neither a name nor a named park.
4. **Licence.** Council rows are CC0 and CC BY. Moving them to OSM would put nearly the whole list under ODbL share-alike for no gain.
5. **Saved places.** Favourites, aliases, amenity evidence and the photo mapping of 013 use council IDs.

Neither source is always right. In a quick look at 64 disagreements on 2025 aerial photos, both had real playgrounds the other lacked. Both also had doubtful pins: two Lisbon council pins sit on building sites, and one OSM "playground" is a football pitch. One reader looked at small tiles, so treat these as leads.

## Decisions proposed

1. Council feeds stay the base for Lisbon and Cascais. OSM adds separate rows and never fills in or corrects a council value. This keeps the licences apart, as approved for Amadora in 009.
2. Same review as Amadora: a name or a named park, no private or school access, no duplicate, and a live check of each object. A missing age stays unknown.
3. Order: Oeiras (26 leads), Lisbon (32), Amadora (12). Skip Cascais: two leads are not worth a second source there.
4. Reviewed snapshots, not a live feed. The importer never calls OSM.
5. Parks and libraries stay with the council. OSM has 106 of our 117 Lisbon parks and all 15 libraries, so it adds no reason to switch.
6. Reconsider replacing a council feed only if it closes, or its licence changes. Even then, map the IDs first.

## Owner decisions needed

- Confirm "add, don't replace", and the order above.
- Approve ODbL rows in Lisbon and Oeiras. The 009 approval covered Amadora.
- Approve the release.

## What the code needs

- One catalogue file and one register source per municipality, because record-count protection works per source. Proposed: `oeiras.json` with `oeirasOsm` and IDs `oe-pi-*`, and `lisboa-osm.json` with `lisboaOsm` and IDs `lo-pi-*`. Check both prefixes are unused.
- `scripts/pipeline.mjs:241` takes the snapshot date from the first ODbL source only. `odbl-extract.json` needs one date per source. Its `method` text also names only Amadora.
- The footer says "Places in {m}: © OpenStreetMap". With Lisbon included it must say that only some places come from OSM, in PT and EN.
- Add Oeiras to `partialMunis`. Do not add Lisbon. Check that Oeiras has no events or local forecast implied.
- `applyMappings` already flags an OSM row within 50 m of a council row or with the same name. Record each as `same` or distinct. Lead "Avenida Estados Unidos da América - Lado Nascente" is already `lx-pi-120`, 63 m away.

## Execution slices

| ID | Goal | Files | Depends on | Tier | Done check |
| --- | --- | --- | --- | --- | --- |
| S1 | Support several ODbL sources: a date per source in the extract, footer wording, unit tests with two fixture municipalities | `scripts/pipeline.mjs`, `index.astro`, `tests/` | 013 merged | mid | New tests pass; Amadora rows byte-identical |
| S2 | Review the 26 Oeiras leads and write the catalogue file | `workstreams/osm-source/review.md`, `data/catalogue/oeiras.json` | owner approval | mid | Every lead has a verdict and reason; the loader accepts the file |
| S3 | Review the 32 Lisbon leads against council rows | `workstreams/osm-source/review.md`, `data/catalogue/lisboa-osm.json` | owner approval | mid | As S2, and no unresolved duplicate flag |
| S4 | Review the 12 remaining Amadora leads | `workstreams/osm-source/review.md`, `data/catalogue/amadora.json` | S2 | small | Existing 20 IDs unchanged |
| S5 | Recheck doubtful council pins and propose withholding where evidence supports it | `workstreams/osm-source/council-pins.md` | — | mid, needs image viewing | Verdict for each listed ID |
| S6 | Independent review of duplicates, licence separation and labels | read-only | S1–S4 | mid, not an author | Findings with reproduction, or none |
| S7 | Integrate, update docs, full suite, owner approval | register, docs, plans, version files | S6 | planner | Acceptance below |

S2, S3 and S5 can run in parallel if each reviewer keeps a separate section file. The integrator merges `sources.json`.

S5 starts with `lx-pi-250` and `lx-pi-252` (building sites in the 2025 photo), then `lx-pi-225` and `lx-pi-229` (no equipment visible). They may have been built since. Absence from OSM or an unclear aerial photo alone is not enough to withhold a place.

## Tests

- Every OSM row has `ODbL-1.0`, an OSM credit and evidence. No council row does.
- Council rows are byte-identical before and after, apart from any S5 correction the owner approves.
- `odbl-extract.json` holds exactly the OSM rows, with a date per source.
- No OSM row is within 50 m of a council row or shares its name without a recorded decision.
- A failure or shrink in one OSM source leaves the others untouched.
- An age filter never returns an OSM row without a documented age.
- Footer and partial-coverage notes are correct in PT and EN for Lisbon, Oeiras and Amadora.

## Acceptance

- [x] The owner confirmed the direction, order and ODbL rows outside Amadora.
- [x] Every OSM row to be published was reviewed, with its evidence recorded.
- [ ] Build and the full Playwright suite pass. Independent findings are resolved or recorded.
- [ ] `docs/sources.md`, `docs/architecture.md`, `public/data/LICENCE.md`, `data/catalogue/LICENCE.md`, `README.md`, `AGENTS.md` and the index are updated.
- [ ] The owner approved the release under the next free minor version.

## Risks and rollback

- **Licence** — ODbL rows stay separable. If the mixed file were ever challenged, `partitionByLicence` can split them into their own file. This is a working position, not legal advice.
- **Wrong or closed places** — OSM edits are not checked by a council. The review and the "partial coverage" note reduce this. Nobody has checked on the ground.
- **Cost** — zero. Overpass and Geofabrik are free. Run one Overpass query at a time.
- **Rollback** — set the source to `quarantined` in the register, or withdraw single rows. Council rows are unaffected.

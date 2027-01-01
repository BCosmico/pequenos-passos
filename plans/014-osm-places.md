# 014 · OpenStreetMap beside council data

P2 · Completed · v0.7.0 · 1 January 2027

## Resume here

v0.7.0 adds 40 reviewed OpenStreetMap playgrounds from 70 leads: 19 in Oeiras, 16 in Lisbon and five in Amadora. The standalone release builds on v0.6.0. All 511 existing place rows matched the previous committed snapshot, and no council pins were withheld by this plan.

The owner approved ODbL rows for Oeiras and Lisbon and authorized the standalone release on 1 January 2027. The bilingual footer distinguishes the two OpenStreetMap-only municipalities from Lisbon's mixed coverage. Oeiras and Amadora show a partial-coverage note. Each ODbL source has its own date in the extract.

Verification passed on the release branch: live-source import, Astro build, release manifest check and all 379 Playwright tests.

See the individual verdicts in [Oeiras](../workstreams/osm-source/review-oeiras.md), [Lisbon](../workstreams/osm-source/review-lisboa.md) and [Amadora](../workstreams/osm-source/review-amadora.md) and the [council pin check](../workstreams/osm-source/council-pins.md). Keep held leads out until there is new evidence. Three council pin locations still need a visit. The new playgrounds were reviewed remotely. The photo search for Jardim Campo de Ourique (`lo-pi-9`) may open another garden 580 m away. Directions use the reviewed coordinates.

Plan 015's later credits work should carry forward the two new sources and the distinction between full OpenStreetMap and mixed coverage.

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

## Owner decisions

- Keep the council data and add OpenStreetMap places in Oeiras, Lisbon and Amadora, in that order.
- Publish Oeiras and Lisbon OpenStreetMap rows under ODbL, as already approved for Amadora in plan 009.
- Release plan 014 on its own.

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
- [x] Build and the full Playwright suite pass. Independent findings are resolved or recorded.
- [x] `docs/sources.md`, `docs/architecture.md`, `public/data/LICENCE.md`, `data/catalogue/LICENCE.md`, `README.md`, `AGENTS.md` and the index are updated.
- [x] The owner approved the release under the next free minor version.

## Risks and rollback

- **Licence** — ODbL rows stay separable. If the mixed file were ever challenged, `partitionByLicence` can split them into their own file. This is a working position, not legal advice.
- **Wrong or closed places** — OSM edits are not checked by a council. The review and the "partial coverage" note reduce this. Nobody has checked on the ground.
- **Cost** — zero. Overpass and Geofabrik are free. Run one Overpass query at a time.
- **Rollback** — set the source to `quarantined` in the register, or withdraw single rows. Council rows are unaffected.

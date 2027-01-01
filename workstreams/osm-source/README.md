# OSM compared with council data

Evidence for [plan 014](../../plans/014-osm-places.md). Measured 1 January 2027 (OSM timestamp 2027-01-01T16:10:03Z, places from v0.5.0). Only the places marked accepted in the municipal review logs were approved for this expansion.

- `summary.json` — counts per municipality.
- `osm-leads.json` — new spots with a name or a named park. © OpenStreetMap contributors, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The Amadora list includes places already published: 12 of the 32 are over 100 m from a published pin.
- `live-check.json` — live tags, pin, border distance, parks, schools and nearby published rows for each lead, 1 January 2027. Made by `live-check.mjs`. © OpenStreetMap contributors, ODbL 1.0.
- [review-rules.md](review-rules.md) — what counts as accept, hold or reject.
- `decisions-<municipality>.json` — the reviewed verdicts. `build-catalogue.mjs` turns them into `data/catalogue/` and `review-<municipality>.md`.
- `fetch.mjs`, `compare.mjs` — reproduce both files. Keep the raw downloads out of Git.

```
node workstreams/osm-source/fetch.mjs Lisboa <temp-dir>      # repeat for Cascais, Amadora, Oeiras, one at a time
node workstreams/osm-source/compare.mjs <temp-dir> public/data/places.json
```

## Method and limits

- Boundary: OSM administrative area level 7 with the municipality name. Overpass selects features that touch it, so check border cases.
- Distance runs from the pin to the OSM outline, 0 when inside. Results barely change between 30 and 100 m.
- Features within 60 m of each other count as one spot.
- "Nothing in OSM" can mean a missing playground or a misplaced pin on either side.
- Provenance: 164 Lisbon playgrounds carry `source=dadosabertos.cm-lisboa.pt`, and 154 share a council name once accents and punctuation are ignored. 80 of those were last edited in March 2018. In Cascais only one name matches.
- Aerial check: 64 disagreements viewed once by one agent on [DGT 2025 orthophotos](https://dados.gov.pt/datasets/ortofotos-25-cm-portugal-continental-2025), 80 m wide. Trees hide many sites. Use it to pick what to review, never as a verdict.

## Amadora recheck

On 1 January 2027 every OpenStreetMap object behind the 20 published Amadora rows was fetched live again. None was edited after the first snapshot (16 December 2026), and all names match. The register therefore dates the Amadora source 2027-01-01. Each evidence record keeps its own snapshot date. The Amadora box now reaches 38.79 north, because the municipality does.

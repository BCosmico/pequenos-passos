# Plan 002 · Place review · handoff

- **Starting commit:** `63a1797` (branch `t3/place-evidence-review`). Commit SHA: see the git log entry "Plan 002".
- **Owned files:** everything in `workstreams/place-review/` — `decisions.json`, `snapshot.json`, `baseline-coverage.json`, `build.mjs`, `place-review.spec.mjs`, `playwright.config.mjs`, this file.
- **Dates:** checked 2026-12-16 (Europe/Lisbon). No on-site visits. No Google data used.

## Result: 39 IDs, each exactly once
| Decision | Count | IDs |
| --- | ---: | --- |
| keep_withheld | 33 | 6 school playgrounds, 2 non-play records, 25 parks |
| merge | 4 | `lx-jd-4158→4157`, `lx-jd-4209→4208`, `lx-jd-4217→4199`, `lx-jd-4237→4238` |
| restore (proposal) | 2 | `lx-jd-4159` Alameda Keil do Amaral, `lx-jd-4239` Praça Rainha Santa |

Baseline: `git show 6bc20bb:public/data/coverage.json` has the same `withheld` maps for all sources as the working tree 2026-12-15 coverage (compared as JSON). Live datasets re-downloaded 2026-12-16 still contain all 39 IDs with the same names and pins: **no missing or changed IDs**.

## ID changes proposed (note for 003 / 005)
No published ID changes. Every merge target is already a published ID. The four absorbed IDs are not in `places.json` today. **Warning:** all 39 IDs were published in v0.1.0 (`e663513`, 699 places). Favourites are stored per browser in `localStorage` key `favs` as an ID array, so an old visitor can still hold e.g. `lx-jd-4158`. Today such IDs are silently ignored. Proposal: an alias map (old→canonical) applied when `favs` is read. `data/amenities.json` and `data/comments.json` hold no references to the 39 IDs; `lx-jd-4208` (merge target) has amenity facts and keeps them. 003 and 005 use the current published IDs unchanged.

## Sources consulted
- Primary: municipal datasets, CC0/CC BY — [Lisbon playgrounds](https://dados.gov.pt/datasets/parques-infantis), [Lisbon gardens](https://dados.gov.pt/datasets/jardins-parques-urbanos), [Cascais playgrounds](https://dados.gov.pt/datasets/parques-infantis-3). Raw fields copied into `snapshot.json`.
- Used as evidence for restore: only the municipal record text (equipment "Parque Infantil", hours "24 horas").
- Secondary, not sufficient alone: [Time Out Alvito](https://www.timeout.pt/lisboa/pt/atraccoes/parque-do-alvito) (hours 09:00-18:00 conflict with 24 h — not used); [Museu de Lisboa](https://museudelisboa.pt/en/sites/pimenta-palace); [DN on Belém](https://www.dn.pt/portugal/o-palacio-de-belem-esta-de-portas-abertas-e-o-presidente-marcelo-esta-la-5073407.html); [European Gardens inventory J24/J43](https://europeangardens.eu/inventories/pt/PTIEJP_Lisboa.xml/ead/PTIEJP_Lisboa_J24.pdf); [PlayOcean](https://www.playocean.net/amp/en/portugal/lisbon/gardens/valle-flor-palace-garden).
- **Unsuccessful searches (all returned no access statement):** EB Vasco da Gama playground public access; Lisbon CML school playgrounds open outside school hours; Cascais EB1 playgrounds open to the public at weekends; Jardim das Damas public access; Palácio de Belém standing garden access (only an undated open-day item); Quinta dos Azulejos public access; Valle Flor garden access; Palácio Pimenta garden separate access. Not searched: the other 2 Lisbon school names (Almeida Negreiros, São Vicente) and the 3 Cascais schools by name beyond the generic Cascais search; nothing was phoned or emailed.

## Commands
- `node workstreams/place-review/build.mjs <raw-dir>` regenerates the JSONs (needs the three raw datasets).
- `npx playwright test --config workstreams/place-review/playwright.config.mjs` → 8 passed.
- `npx playwright test` (main) → 18 passed. `npm ci` ok (npm audit warnings are pre-existing).

## Acceptance checks
1. All 39 original IDs exactly once — **pass** (test 1).
2. Missing/changed IDs recorded separately — **pass**, none (test 2).
3. No self-merges, circular mappings or missing canonical targets — **pass** (test 4).
4. No unsupported restorations — **pass**: restores need "Parque infantil" and "24 h" in the municipal record; schools never restored (test 5).
5. Two distinct play areas with matching names stay separate — **pass**: `lx-pi-155` / `lx-pi-165` "Parque Infantil da Quinta da Granja", 98 m apart (test 6).
6. APEDV stays excluded — **pass** (`lx-bib-310`, test 7).

## Unresolved / owner decisions
1. Approve restoring `lx-jd-4159` and `lx-jd-4239`? This needs an explicit allow-list in `scripts/audit.mjs` (not a looser name regex). Pin of `lx-jd-4159` is 190 m from published playground `lx-pi-159`; both would show. `lx-jd-4160` shares its exact pin and stays out.
2. Approve the merges, and an `favs` alias map for visitors from v0.1.0.
3. All 6 school playgrounds stay withheld until an official statement or school/parish confirmation exists (outreach was out of scope).
4. Referred to plan 004: `lx-jd-4170` Estufa Fria, `lx-jd-4193` Centro de Interpretação de Monsanto (children's theatre on Saturdays per municipal text, truncated here).
5. Possible new categories (viewpoint, historic garden) for several kept-withheld records — product decision.

## Reproducible examples
- Merge rule: same id-independent name + address + coordinates ⇒ merge into the published ID. `lx-jd-4158` and `lx-jd-4157` both read "Parque Recreativo do Alvito / Estrada do Alvito / -9.1864019572149,38.719346053331".
- Distinct-areas rule: same name but >50 m apart and both published ⇒ never merge (`lx-pi-155`, `lx-pi-165`).
- Restore rule: park record lists "Parque infantil" and "Horário: 24 horas" ⇒ eligible (`lx-jd-4239`).

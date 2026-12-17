# Amadora pilot review log (plan 009, D3)

Reviewed 2026-12-17 (Europe/Lisbon). Data © OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright). Feeds `data/catalogue/amadora.json` (20 rows, `am-pi-1` to `am-pi-20`, `idSeq` `{pi: 20, jd: 0}`). Evidence labels: **verified** = checked today against a source, **inferred** = reasoned from tags or geometry, **not run** = not done.

## Method

1. **Selection (verified).** The 20 `shortlist.json` entries (named, with positive public evidence), as decided by the manager. One row per destination. No separate park (`am-jd`) rows.
2. **Row shape.** Park with playgrounds: `kind` playground, name = OSM park name copied unchanged, pin = centroid of the park's *largest* mapped playground by area (planar area from node coordinates, rounded to m²; ties go to the lowest OSM id), **not** the park centroid and **not** an entrance. Standalone named playground: name and pin from the playground. A node playground uses the node position. Pins are rounded to 5 decimals. Evidence: the park object (name, address) and the playground object (location, kind, setting `outdoor`), both `amadoraOsm`.
3. **Always unknown.** `ages` (including Rio da Costa, see below), equipment, shade, toilets, entrance, opening hours. No tag or council wording is turned into a claim. Opening hours on Parque do Vento and Parque da Liberdade are OSM tags and are **not** published.
4. **Address.** Only `addr:*` tags on the named object. Parque da BD has `addr:street` and `addr:city` (published as "Rua das Industrias, Amadora", unchanged). Parque dos Capitães de Abril and Parque da Liberdade have `addr:city` only, which is not an address, so `address` stays `null`.
5. **Hand check against the live OSM API (verified, 2026-12-17).** For every published row I fetched the park and each candidate playground from `https://api.openstreetmap.org/api/0.6/<type>/<id>` (`/full` for ways and relations), one request about every 1.2 s, plus the boundary relation. Results:
   - All 48 objects still exist (none deleted or redacted). Every `name` equals the snapshot name, byte for byte as UTF-8 (accents and the en dash in the Parque da BD name are intact, no mojibake: the `�` seen in some Windows console output is a console artefact, the JSON files contain valid UTF-8 and no U+FFFD).
   - The newest timestamp of any object or geometry node is 2026-09-13, earlier than the snapshot (2026-12-16T21:21:18Z), so the live objects equal the snapshot state. The snapshot's tag lists are filtered (no `name`, `website`, `barrier`, `addr:*`); every key present in the snapshot is unchanged live. No `access` tag restricts use, no `disused:`, `abandoned:` or `construction` tag, and none of the pins is inside school or kindergarten grounds (those were withheld by the filter, below).
   - Pins recomputed from the live geometry differ from the snapshot centroids by at most about 0.0002 degrees (the screening used a simpler centroid). The published pin is the area-weighted centroid.
   - Boundary: relation 5400888 (v17, 2025-07-02) rebuilt as one closed ring (514 nodes). **All 20 pins are inside it** (point in polygon, verified). Nearest to the border: am-pi-17 Parque do Rio da Costa, 107 m inside. Distances in the table.
6. **Duplicates against existing rows (verified).** Compared every Amadora pin with all 491 rows in `public/data/places.json` (Lisboa 349, Cascais 142): none within 300 m and none with the same normalised name. So `mappings` is empty and no `distinct` records are needed. Within Amadora no two rows share a name or sit within 150 m of each other. Parque 25 de Abril (am-pi-5) and Parque Revolução 25 de Abril (am-pi-18) are different places about 1.3 km apart.
7. **Loader validation (verified).** `loadRegister`, `loadCatalogue`, `catalogueRows`, `assertPublicSafe`, `assertUniqueIds` and a `toTables`/`fromTables` round trip pass with 20 rows, no withheld IDs. See the hand-over report.

## Published rows (20)

Columns: app id, park object, playground object (number of mapped playgrounds in the park), name, pin, live version of park / playground, latest edit incl. geometry (park / playground), pin distance inside the border in metres, council directory lead.

| App ID | Park OSM | Playground OSM | Name | Pin (lat, lon) | Live versions | Latest edits | Border m | Council lead |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| am-pi-1 | relation/18108492 | way/631906625 (3) | Parque da Ribeira de Alfragide | 38.72956, -9.21296 | v1 2024-09-30 / v1 2018-10-08 | 2024-09-30 / 2024-09-16 | 271 | [704-parque-da-ribeira](https://www.cm-amadora.pt/pt/desporto-lazer/parques-e-jardins/704-parque-da-ribeira.html) |
| am-pi-2 | relation/8766025 | way/629903936 (1) | Parque das Artes e do Desporto | 38.77408, -9.22893 | v4 2018-10-02 / v2 2018-10-02 | 2026-03-21 / 2018-10-02 | 1068 | [914-parque-das-artes-e-do-desporto](https://www.cm-amadora.pt/pt/desporto-lazer/parques-e-jardins/914-parque-das-artes-e-do-desporto.html) |
| am-pi-3 | way/100444567 | node/4358700291 (1) | Parque Central da Amadora | 38.75979, -9.23408 | v11 2024-07-19 / v2 2019-04-04 | 2024-07-19 / 2019-04-04 | 1266 | [671-parque-central](https://www.cm-amadora.pt/pt/desporto-lazer/parques-e-jardins/671-parque-central.html) |
| am-pi-4 | way/1060236347 | way/1060236254 (1) | Parque do Vento | 38.76853, -9.24596 | v4 2025-07-14 / v1 2022-05-15 | 2025-07-14 / 2022-05-15 | 457 | [713-parque-do-vento](https://www.cm-amadora.pt/pt/desporto-lazer/parques-e-jardins/713-parque-do-vento.html) |
| am-pi-5 | way/1092674267 | way/1092674273 (1) | Parque 25 de Abril | 38.74779, -9.21622 | v1 2022-09-07 / v1 2022-09-07 | 2022-09-07 / 2022-09-07 | 511 | [699-jardim-25-de-abril (name differs: Jardim vs Parque)](https://www.cm-amadora.pt/pt/desporto-lazer/parques-e-jardins/699-jardim-25-de-abril.html) |
| am-pi-6 | way/1116210583 | way/1116210585 (1) | Parque dos Capitães de Abril | 38.76649, -9.20765 | v1 2022-11-22 / v1 2022-11-22 | 2022-11-22 / 2022-11-22 | 294 | [891-parque-dos-capitaes-de-abril](https://www.cm-amadora.pt/pt/desporto-lazer/parques-e-jardins/891-parque-dos-capitaes-de-abril.html) |
| am-pi-7 | way/1305660769 | way/1305660385 (1) | Parque Pinheiro Borges | 38.73338, -9.21901 | v1 2024-08-05 / v1 2024-08-05 | 2024-09-11 / 2024-08-05 | 310 | [821-parque-pinheiro-borges](https://www.cm-amadora.pt/pt/desporto-lazer/parques-e-jardins/821-parque-pinheiro-borges.html) |
| am-pi-8 | way/1501117284 | node/13742928458 (1) | Parque da Liberdade | 38.74507, -9.23051 | v3 2026-08-09 / v2 2026-08-09 | 2026-08-09 / 2026-08-09 | 1145 | [9724-parque-da-liberdade](https://www.cm-amadora.pt/pt/desporto-lazer/parques-e-jardins/9724-parque-da-liberdade.html) |
| am-pi-9 | way/234053374 | node/6402373837 (1) | Parque do Neudel | 38.74313, -9.22338 | v6 2022-07-13 / v3 2022-07-20 | 2025-11-16 / 2022-07-20 | 974 | [2412-parque-urbano-do-neudel](https://www.cm-amadora.pt/pt/desporto-lazer/parques-e-jardins/2412-parque-urbano-do-neudel.html) |
| am-pi-10 | way/336723772 | node/12998237417 (1) | Jardim dos Aromas | 38.74191, -9.20988 | v2 2024-12-26 / v1 2025-07-13 | 2024-12-26 / 2025-07-13 | 374 | [697-jardim-dos-aromas](https://www.cm-amadora.pt/pt/desporto-lazer/parques-e-jardins/697-jardim-dos-aromas.html) |
| am-pi-11 | way/369730724 | way/815877859 (5) | Parque da Fantasia | 38.74877, -9.2364 | v4 2024-09-12 / v2 2024-09-02 | 2024-09-12 / 2024-09-02 | 954 | [688-parque-da-fantasia](https://www.cm-amadora.pt/pt/desporto-lazer/parques-e-jardins/688-parque-da-fantasia.html) |
| am-pi-12 | way/388722441 | way/813435234 (5) | Parque da BD – Turma da Mônica / Maurício de Sousa | 38.75551, -9.22553 | v3 2022-06-07 / v1 2020-06-06 | 2022-06-07 / 2020-06-06 | 1347 | [667-parque-da-bd-turma-da-monica-mauricio-de-sousa](https://www.cm-amadora.pt/pt/desporto-lazer/parques-e-jardins/667-parque-da-bd-turma-da-monica-mauricio-de-sousa.html) |
| am-pi-13 | way/452903405 | way/860753730 (1) | Jardim Central de São Brás | 38.76793, -9.22884 | v5 2023-10-06 / v1 2020-10-19 | 2023-10-06 / 2020-10-19 | 1437 | [875-jardim-central-de-sao-bras](https://www.cm-amadora.pt/pt/desporto-lazer/parques-e-jardins/875-jardim-central-de-sao-bras.html) |
| am-pi-14 | way/470077940 | way/860715545 (1) | Jardim Doutor António Macedo | 38.76849, -9.23195 | v3 2023-10-05 / v1 2020-10-19 | 2023-10-05 / 2023-10-05 | 1604 | [714-jardim-dr-antonio-macedo](https://www.cm-amadora.pt/pt/desporto-lazer/parques-e-jardins/714-jardim-dr-antonio-macedo.html) |
| am-pi-15 | way/489199001 | way/1558593672 (1) | Parque Urbano Dr. Armando Romão | 38.74951, -9.22674 | v3 2023-05-26 / v1 2026-09-13 | 2026-09-13 / 2026-09-13 | 1335 | [683-parque-urbano-dr-armando-romao](https://www.cm-amadora.pt/pt/desporto-lazer/parques-e-jardins/683-parque-urbano-dr-armando-romao.html) |
| am-pi-16 | way/771618934 | way/771619052 (1) | Jardim Rua da Liberdade | 38.76758, -9.2214 | v4 2026-05-29 / v2 2020-11-15 | 2026-05-29 / 2020-11-15 | 979 | no directory match |
| am-pi-17 | way/776510438 | way/776509633 (2) | Parque do Rio da Costa | 38.77593, -9.2172 | v8 2026-05-29 / v4 2025-01-12 | 2026-05-29 / 2025-01-12 | 107 | [701-parque-urbano-do-rio-da-costa](https://www.cm-amadora.pt/pt/desporto-lazer/parques-e-jardins/701-parque-urbano-do-rio-da-costa.html) |
| am-pi-18 | way/1002721381 | itself (1) | Parque Revolução 25 de Abril | 38.75106, -9.23075 | v3 2024-09-17 / v3 2024-09-17 | 2024-09-17 / 2024-09-17 | 1411 | no directory match |
| am-pi-19 | way/626853993 | itself (1) | Parque Infantil Luís de Camões | 38.76532, -9.21458 | v1 2018-09-20 / v1 2018-09-20 | 2022-10-07 / 2022-10-07 | 819 | [700-parque-luis-vaz-de-camoes (weak: name differs)](https://www.cm-amadora.pt/pt/desporto-lazer/parques-e-jardins/700-parque-luis-vaz-de-camoes.html) |
| am-pi-20 | way/626853996 | itself (1) | Parque Infantil João Villaret | 38.76939, -9.2151 | v1 2018-09-20 / v1 2018-09-20 | 2018-09-20 / 2018-09-20 | 451 | no directory match |

Council column: **leads only** (non-profit-only terms, never copied into data or fixtures). Matching is by directory slug and name (reviewed 2026-12-17, `gaps.json`). Only the Armando Romão (683) and Rio da Costa (701) pages were read in full on 2026-12-17; for the others the page text was not read today and the link is built from the article id and slug (**inferred**, not opened). Three entries (Jardim Rua da Liberdade, Parque Revolução 25 de Abril, Parque Infantil João Villaret) have no council match: their basis is the explicit OSM `access=yes`.

Notes on individual rows:
- **am-pi-17 Parque do Rio da Costa.** Playground `way/776509633` (operator Câmara Municipal da Amadora) is the pin. The sibling `way/776509634` "Ponte Aventura" carries `min_age=12`, and the council page (read 2026-12-17) describes play for children up to 12. The two age statements conflict, so `ages` stays unknown and `rejected` records `ages` with a neutral reason. The park lies within 150 m of the border, the pin is 107 m inside.
- **am-pi-15 Parque Urbano Dr. Armando Romão.** The council page (read 2026-12-17) evidences a children's playground. OSM has an unnamed playground `way/1558593672` (v1, 2026-09-13) inside the park, which supplies the pin.
- **am-pi-1 Parque da Ribeira de Alfragide.** Three playgrounds of 100 m² each (`way/631906625/26/27`). The tie goes to the lowest id, `way/631906625`. Because all three are equal, the choice among them is arbitrary: the pin marks one of three adjacent play areas.
- **am-pi-11 Fantasia** (5 playgrounds) and **am-pi-12 BD / Turma da Mônica** (5): the largest playground is the pin (Fantasia `way/815877859` "Parque Infantil Castelo" 428 m²; BD `way/813435234`, three tied at 203 m², lowest id).
- **am-pi-3, 8, 9, 10** use a single node tagged `leisure=playground` as the pin (`node/4358700291`, `13742928458`, `6402373837` "Navio Pirata", `12998237417`). The node name is not used, the park name is.
- **am-pi-2 Parque das Artes e do Desporto.** The playground `way/629903936` has `barrier=fence`, the name "Parque Infantil do Parque Desportivo e Cultural da Boba" and no `access` tag. Public access is not contradicted. Not published as a claim about opening or entrances.
- **am-pi-18, 19, 20** are standalone named playgrounds with explicit `access=yes`.
- OSM `website` tags on several parks point to the council site. They are **not** copied and the council host appears nowhere in `data/catalogue/` apart from the register's `restrictedHosts` list (a test already excludes the register from its scan).

## Withheld (not published) and why

Counts are from `candidates.json` (315 screened objects, snapshot 2026-12-16): that screening, not this review, produced them. The withheld rows add up to its 244 withheld objects.

| Reason | Count |
| --- | --- |
| Park or garden with no playground mapped inside (not evidence of none) | 139 |
| Unnamed playground, not inside a named park or garden | 43 |
| Park or garden outside the boundary (within 150 m) | 21 |
| Park or garden whose playgrounds were all withheld | 17 |
| Playground outside the boundary (within 150 m) | 10 |
| Playground in school or kindergarten grounds, public access not stated (one of the 8 also has a restrictive `access` tag) | 8 |
| Playground with a restrictive `access` tag only | 1 |
| Duplicate playground (`way/1291718913` inside `way/461376781`) | 1 |
| Playground-equipment node with no playground area (evidence only) | 3 |
| Unnamed park | 1 |
| **Withheld by screening** | **244** |

The other 71 objects (46 playgrounds, 25 parks and gardens) are screening candidates. Of these:

| Outcome | Count |
| --- | --- |
| Published as pilot rows (17 parks with playgrounds, 3 standalone playgrounds) | 20 destinations |
| Playgrounds inside a published park, covered by that park's row (only the largest one is the pin) | 28 |
| Not in the pilot: parks without positive public evidence (no explicit `access=yes`, no council directory match) | 8 |
| Not in the pilot: playgrounds outside the published parks, same reason | 15 |

Not in the pilot: Parque dos Eucaliptos, Praça de Angola, Parque Terra da Eira de Alfragide, Parque Infantil de Vila Chã, Parque Daniel Filipe, Parque da Atalaia, Largo da Igreja and Parque Cristovão da Gama (within 150 m of the border) with their playgrounds, plus standalone named playgrounds such as Parque Infantil da Rua 5 de Outubro, Parque Infantil Paço Aliados, Casal Branco Playground and Parque Infantil da Praceta Dona Filipa de Lencastre. They can be reconsidered in a later review with positive evidence. They are withheld for **uncertainty**, not for a contradicting tag.

**None of the 20 shortlisted entries was withheld in this review** (nothing uncertain enough to exclude: no restrictive tag, all inside the boundary, all live objects match). Hand review found no entry whose only problem was uncertainty.

## Risks and limits

- **Access and opening are not verified** for 14 of the 20 rows (no `access` tag on the park or the playground used; the council directory is a lead, not terms). The other 6 (am-pi-9, 11, 16, 18, 19, 20) have `access=yes` on the playground. The catalogue publishes no opening or access claim, and the app already tells parents to check with the venue.
- **Nothing was checked on the ground.** An OSM playground may be small, closed or removed since it was mapped. Pins are centroids, not entrances.
- **Council URLs** in this file are for the reviewer only. They must not enter `data/catalogue/` or `tests/fixtures/`.
- **OSM edits after 2026-12-16** are not reflected. The rows are a reviewed snapshot; a refresh needs a new extract and review.

# 019 · Places across all of Portugal

P2 · Completed · 2 January 2027 · v0.12.0

## Resume here

Completed. **v0.12.0 went live on 2 January 2027** (GitHub Actions run 53332291071): 308 events and the district files served. In that run the Lisbon Metropolitan Area agenda timed out and kept its 7 previous events; no other event source failed. No further action.

4580 places in 304 municipalities, OpenStreetMap snapshot 2027-01-02. First page load grows by the 8 KB index plus a few KB of script; a district file is at most 69 KB. Full suite: 516 passed, 2 skipped. 30 random places matched OpenStreetMap.

| Distrito / região | Parques infantis | Jardins | Bibliotecas | Museus | Ludotecas | Animais | Total | KB |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Açores | 33 | 111 | 16 | 89 | 1 | 3 | 253 | 31 |
| Aveiro | 88 | 254 | 34 | 66 | 0 | 2 | 444 | 53 |
| Beja | 10 | 76 | 17 | 51 | 0 | 1 | 155 | 17 |
| Braga | 33 | 159 | 27 | 69 | 1 | 1 | 290 | 34 |
| Bragança | 14 | 42 | 9 | 44 | 0 | 0 | 109 | 14 |
| Castelo Branco | 23 | 56 | 10 | 41 | 0 | 0 | 130 | 16 |
| Coimbra | 42 | 100 | 29 | 56 | 0 | 2 | 229 | 27 |
| Évora | 8 | 53 | 13 | 38 | 0 | 4 | 116 | 13 |
| Faro | 19 | 67 | 23 | 57 | 0 | 7 | 173 | 19 |
| Guarda | 6 | 42 | 12 | 34 | 0 | 1 | 95 | 11 |
| Leiria | 22 | 75 | 19 | 55 | 0 | 0 | 171 | 20 |
| Lisboa | 72 | 189 | 31 | 54 | 0 | 0 | 346 | 39 |
| Madeira | 15 | 40 | 15 | 41 | 0 | 3 | 114 | 14 |
| Portalegre | 11 | 39 | 17 | 33 | 0 | 0 | 100 | 12 |
| Porto | 82 | 336 | 42 | 134 | 0 | 4 | 598 | 69 |
| Santarém | 35 | 135 | 23 | 68 | 0 | 2 | 263 | 31 |
| Setúbal | 77 | 229 | 35 | 68 | 0 | 5 | 414 | 47 |
| Viana do Castelo | 34 | 36 | 12 | 31 | 2 | 1 | 116 | 15 |
| Vila Real | 86 | 97 | 16 | 49 | 0 | 1 | 249 | 30 |
| Viseu | 23 | 129 | 21 | 41 | 0 | 1 | 215 | 24 |
| **Total** | 733 | 2265 | 421 | 1119 | 4 | 38 | 4580 |  |

Known limits, open:
- Nothing was reviewed or visited: some names are generic ("Biblioteca Municipal", "Parque Infantil"), and a few objects may be wrongly tagged or gone.
- Only named playgrounds are listed, and parks must be called jardim, parque, mata or similar.
- The data is only as fresh as the last `npm run import:osm`; nothing warns when it ages.
- In the whole-country view, places elsewhere appear only with a district, municipality, "near me" (30 km) or saved places. Search alone does not load them.

## Goal

Playgrounds, parks, libraries, museums, toy libraries and animal places outside Lisboa, Cascais, Oeiras and Amadora.

## Owner decisions (2 January 2027)

1. Source: OpenStreetMap (ODbL), screened automatically, with no one-by-one review. Only named places without private access: exclude `access` private, customers, no and permit; school playgrounds; closed or disused objects.
2. Cards say the place comes from OpenStreetMap and was not visited (PT and EN). Nothing is guessed: ages and other facts stay unknown.
3. Lisboa, Cascais, Oeiras and Amadora stay as they are (data and IDs). New places are only for the other municipalities in `data/areas.json`.
4. Data is split by district and loaded when the user chooses an area; the first page load grows by at most about 50 KB.
5. A script run by hand on the development PC refreshes the OSM data, never GitHub Actions. It follows the Overpass usage policy (identified client, few requests, no working around refusals). A refresh never replaces a district with fewer than half its rows.
6. Attribution and ODbL share-alike as elsewhere in the project. Zero spend.

## Acceptance

Tests for the new rules, the full Playwright suite, 30 random places compared with OpenStreetMap, and version v0.12.0 ready for the coordinator to publish.

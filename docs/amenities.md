# Family facilities and access

Cards no longer show these facts (owner decision, 1 January 2027: the "Planear a visita" section was confusing). The data powers the four filters and the hot-day shade suggestion. The filter panel warns that a pushchair entrance or shade on site may not extend to the play area.

The 15 December 2026 review recorded 70 facts for 53 published listings. These are checks of source material. No on-site visits took place. Two play areas in one park can share the same facilities, so the counts below refer to listings.

| Filter | Listings with evidence | What a match means |
| --- | ---: | --- |
| Parking | 14 | A car park serves the site. Space availability and price remain unknown unless separately confirmed. |
| Shade | 13 | Some part of the grounds has shade. Sun exposure changes with season and time. |
| Pushchair entrance | 1 | The operator explicitly describes an entrance usable with a pushchair. Interior routes and playground surfaces can have barriers. A generic ramp or accessibility icon never matches. |
| Café or kiosk | 42 | The grounds have a café or refreshment kiosk. Opening today and visibility of the play area are separate questions. |

## How to verify a listing

1. Match the ID in `public/data/places.json` against the operator's name, locality and address or coordinates. For a play area inside a park, verify that it belongs to that park. Do not copy amenities to other places with similar names.
2. Check each attribute independently. A generic ramp, a restaurant or a photo of trees alone cannot establish pushchair suitability, a café or shade. Keep the field absent when evidence is missing or disputed.
3. Edit `data/amenities.json` under that ID. Each attribute requires an allowed `value` from `scripts/community.mjs`, an HTTPS source `url`, a Lisbon calendar date `checked` in YYYY-MM-DD format and a short Portuguese paraphrase in `evidence`. Record the review date, even for an older publication. A successful scheduled import does not renew the review.
4. Run `node scripts/community.mjs` to validate the fields, then `npx playwright test`. Open the source `url` yourself and check that the listing appears under the matching filter. Review any IDs that disappear after an import. The build skips those IDs. If a location changes, review its facts before using the same ID again.

## Pushchair route codes (plan 003)

The filter is unchanged: a confirmed pushchair entrance qualifies. When the evidence covers only the entrance, record that in the data. The site no longer displays these codes. Add `route` to the `stroller` fact together with `scope` (who the source says the entrance serves, and where) and `published` (the source's own date, YYYY-MM-DD). `scripts/community.mjs` rejects a `route` on any other field, an unknown code, or a missing `scope` or `published`.

| `route` | Meaning in Portuguese | English |
| --- | --- | --- |
| `entrance_only` | Entrada com carrinho confirmada; percurso até ao parque infantil por confirmar | Pushchair entrance confirmed; route to the playground not confirmed |
| `entrance_only_sand` | Entrada com carrinho confirmada, depois areia; percurso por confirmar | Pushchair entrance confirmed, then sand; route not confirmed |

The wording is generic on purpose: it says "ramp" only if a future label is written for a ramp specifically. The `workstreams/pushchair/` sample (20 listings, 2026-12-16) found one confirmed pushchair entrance (`cs-pi-66`, Ribeira dos Mochos, notice of 2013-10-17), no confirmed route, and four generic ramp or icon cases (`cs-pi-29`, `cs-pi-33`, `cs-pi-84`, `cs-pi-120`) that stay unmapped. Only `cs-pi-66` is mapped.

## Evidence notes

- [Cascais Ambiente](https://ambiente.cascais.pt/pt/espacos/parques-jardins) lists park facilities. The [Ribeira dos Mochos playground](https://ambiente.cascais.pt/pt/espacos/parques-infantis/ribeira-dos-mochos) is inside the [urban park](https://ambiente.cascais.pt/pt/espacos/parques-jardins/parque-urbano-da-ribeira-dos-mochos). Its play surface is sand. The [municipal access notice](https://www.cascais.pt/node/7941) identifies the pushchair ramp on Avenida Infante D. Henrique. This is the only listing confirmed for all four filters.
- For Lisbon, the [parks dataset](https://dados.gov.pt/datasets/jardins-parques-urbanos) identifies the park by `COD_SIG`. The links in the JSON open that record directly. Read `INF_DESCRICAO` at the bottom of the results page. It includes service descriptions. A tree species named *bela-sombra* alone provides no evidence of actual shade. The [municipal tree inventory](https://www.lisboa.pt/fileadmin/informacao/publicacoes/ambiente/arvoredo_jardins_parques_publicos_lisboa.pdf) also describes shaded areas by garden name.
- The [BLX café list](https://blx.cm-lisboa.pt/servicos/comunidade/cafetaria/) identifies Belém, Olivais and Palácio Galveias. Coruchéus has a café icon on its own page but is missing from this list, so its status remains unknown.
- [EMEL](https://www.emel.pt/pt/parques/index.php) lists the car park serving Campo das Cebolas. The [Gulbenkian Foundation](https://gulbenkian.pt/informacoes-uteis/como-chegar/) and [Lisbon Zoo](https://www.zoo.pt/pt/visitar/como-chegar/) explicitly identify paid parking.

Recheck disputed claims immediately. For routine reviews, start with the oldest `checked` dates, especially food concessions and temporary access changes. Prioritise new sources that explicitly describe pushchair routes through the grounds.

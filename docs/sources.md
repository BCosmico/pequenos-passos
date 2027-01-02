# Lisbon area data and unattended updates

## Live source audit · 12 December 2026

Read the Portuguese national catalogue metadata through [dados.gov.pt](https://dados.gov.pt/api/1/datasets/) and sampled the linked municipal resources. Counts are returned records before validation, deduplication or family suitability checks. Licences below reflect catalogue metadata. Confirm exact terms, attribution and third-party exclusions before publication.

| Source | Response observed | Use and limits |
| --- | --- | --- |
| [Lisbon playgrounds](https://dados.gov.pt/pt/datasets/parques-infantis/) · CC0 | 220 GeoJSON points | Names, addresses and IDs. A point may be approximate. No basis in the sampled fields for promising shade or age suitability. |
| [Cascais playgrounds](https://dados.gov.pt/pt/datasets/parques-infantis-3/) · CC BY | 147 GeoJSON features | Equipment and age fields (two zone flags: up to 3 years, up to 12 years; see [architecture](architecture.md)), polygon geometry. Sample included an old inspection date. Attribute Cascais and keep the original dates. A polygon centre is not an entrance. |
| [Lisbon gardens and urban parks](https://dados.gov.pt/pt/datasets/jardins-parques-urbanos/) · CC0 | 146 points | Walking destinations. Do not count as measured routes. Link co-located playgrounds to the park. |
| [Lisbon Climate Walks](https://dados.gov.pt/pt/datasets/percursos-climate-walks/) · CC BY | 2 route features | Query the listed ArcGIS layer via /query with where=1=1, outFields=* and f=geojson. Use published kilometres. Pushchair access needs separate evidence. |
| [Lisbon libraries, archives and documentation centres](https://dados.gov.pt/pt/datasets/bibliotecas-arquivos-e-centros-de-documentacao/) · CC0 | 186 points | Candidate venues only. Require public family access and an indoor activity before including in rainy-day results. |
| [Agenda Cultural de Lisboa](https://dados.gov.pt/pt/datasets/agenda-cultural-de-lisboa/) · CC BY | [Default JSON](https://www.agendalx.pt/wp-json/agendalx/v1/events) returned 10 items. Page 2 included a children/family event. | General culture feed. Fields include target_audience, venue, occurences, StartDate, LastDate, price and accessibility. Some venues were absent. Pages 3–5 returned HTTP 520 during testing. Coverage is incomplete. |

For repeat checks, resolve each dataset slug at https://dados.gov.pt/api/1/datasets/{slug}/ and follow the selected resource URL. The direct Lisbon catalogue presented a browser challenge, while the national catalogue linked to working ArcGIS resources. Do not depend on scraping the portal.

**Indoor and class coverage is the first research priority.** Cross-check [Lisbon library programmes](https://blx.cm-lisboa.pt/agenda/) and [Pavilhão do Conhecimento family activities](https://www.pavconhecimento.pt/educativo/familias/atividadesfimdesemana) for relevant offerings. Treat these as leads only. No reusable automated feed confirmed for either. Prefer authorised calendars and operator feeds. Link out where reuse is uncertain. Check separately for Cascais events and indoor facilities.

## Automation design

1. Keep a source register with publisher, URL, licence/version, permitted fields, required credit, expected schema, cadence and last success. Quarantine new sources or changed terms. Include publisher, source, licence link and changes with attributed records. Exclude photos and third-party text by default.
2. Fetch events and places twice daily. Use bounded retries, timeouts and conditional requests. Check pagination, repeated IDs, missing pages, schema changes, coordinate bounds and sudden record loss. A failed page must never imply mass cancellation.
3. Match exact source IDs first. Use nearby coordinates plus similar names to flag possible duplicates. Keep places, activities and individual sessions separate. Preserve evidence per claim and never turn missing data into a positive match.
4. Use Europe/Lisbon dates and actual occurrences. Start and end dates alone do not prove a session happens every day. Honour explicit cancellations immediately. Hide elapsed sessions even if a deployment fails. If the event feed is incomplete, label gaps and suppress unrefreshed sessions after 24 hours. Never present unverified availability as confirmed.
5. Publish valid changes independently by source. Keep good place data during outages, flag missed refreshes and suppress volatile claims. After 30 days without a successful place import, remove affected recommendations pending recovery. Generate a report of coverage by area, type, age, indoor evidence and unresolved issues.
6. Retry transient errors automatically. Assign source repair, matching and regression testing to agents when available. Run deterministic jobs without a paid AI API. Urgent correction reports need a monitored channel. Until available, direct users to the publisher for corrections and avoid promising response times.

## Acceptance checks

A removed page preserves unaffected records. An expired workshop disappears from date search and saved links show its status. A library with no family programme cannot satisfy an indoor baby search. An outdoor event hosted by a museum cannot inherit an indoor tag. A park pin cannot qualify as a verified step-free walk. No search finding zero records may imply that no local activities exist.


## Revisão de 16 de dezembro de 2026

A [verificação de espaços interiores](../workstreams/indoor/recheck.md) separa a atividade do edifício. O Laser Maze tem indicação de interior e idade mínima de seis anos. Não se aplica essa indicação ao resto do Playbowling. Não foram ativadas novas fontes. Para Cascais, a lista vazia de eventos remete para a agenda infantil municipal. Em 1 de janeiro de 2027 o responsável decidiu não pedir autorizações. Os rascunhos foram apagados.

## Museums, libraries and parks in every municipality (plan 016)

Added 1 January 2027. Importer feeds: Lisbon [museums](https://dados.gov.pt/datasets/museus) (CC0), Cascais [cultural facilities](https://dados.gov.pt/datasets/geocascais-equipamentocultural) (CC BY: museums, museum rooms, memorial houses, libraries that are not school libraries, toy libraries) and Oeiras [culture and leisure](https://dados.gov.pt/datasets/equipamentos-de-utilizacao-coletiva-cultura-lazer-e-turismo) (CC BY: operating libraries, museums, the toy library and the aquarium; coordinates are EPSG:3763 and converted by `scripts/tm06.mjs`). OpenStreetMap fills only what no council layer has; see the [plan](../plans/016-coverage.md) and [verdicts](../workstreams/coverage/review.md). No reusable source was found for a toy library in Lisbon or Amadora, or for animal visits in Cascais or Amadora.

## Amadora · OpenStreetMap catalogue (plan 009)

Reviewed 17 December 2026, extended 1 January 2027 by [plan 014](#oeiras-and-lisbon--openstreetmap-beside-council-data-plan-014). Covers Amadora's playgrounds and the parks that contain them. Events, indoor places and local weather are not covered.

| Item | Detail |
| --- | --- |
| Source key | `amadoraOsm` in the [register](../data/catalogue/sources.json) |
| Publisher and credit | © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), shown as "OpenStreetMap contributors (ODbL)" |
| Licence | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Commercial reuse is allowed with attribution and share-alike |
| Snapshot | Geofabrik Portugal extract, data timestamp 2026-12-16T21:21:18Z for `am-pi-1` to `am-pi-20`. All their objects were fetched live again on 2027-01-01 and none had changed, so the register says `snapshot.date` 2027-01-01. Each evidence record keeps its own date. Boundary: OSM relation 5400888 (`ref:ine` 1115, DGT CAOP 2022) |
| Filter and screening | [workstreams/amadora/osm](../workstreams/amadora/osm/README.md) (reproducible scripts, candidates, shortlist) and the [review log](../workstreams/amadora/osm/review.md) |
| Published rows | `data/catalogue/amadora.json`, IDs `am-pi-<n>`. One row per shortlisted destination, each checked by hand against openstreetmap.org. Name copied unchanged from OSM, pin = centroid of the mapped playground (not an entrance). Ages, equipment, shade, toilets and opening hours are unknown |
| Refresh | A reviewed snapshot, not a live feed. The importer never fetches OSM. A change needs a new extract, a new review and a pull request touching `data/catalogue/` (volume rule: a deliberate drop of over 50% needs `rebaseline` in the register) |

**Licence position (owner approved 17 December 2026; not legal advice).** The importer selects, filters and computes values from OSM, so its output is a Derivative Database, not a Collective Database ([design section 6](../workstreams/amadora/design.md#6-osm-licence-and-attribution-assessment)). OSM rows therefore ship as a distinct ODbL portion of the combined `places.json`: `source: "amadoraOsm"`, `licences: ["ODbL-1.0"]`, a credit on every card, a standalone `odbl-extract.json`, and the notices in `public/data/LICENCE.md` and `data/catalogue/LICENCE.md`. No value is copied between OSM rows and CC0 or CC BY rows. Residual risk: if the whole file were held to be one derivative database, the CC BY (Cascais) rows would need an owner decision. Escape hatch: `partitionByLicence` in `scripts/catalogue.mjs` can split the OSM rows into their own file.

**Attribution in the app.** Footer: "Places in Amadora: © OpenStreetMap contributors (ODbL)" with links to the copyright page, the ODbL text and `data/LICENCE.md`. It appears only while a published row carries `ODbL-1.0`. The map shows its own attribution, "OpenFreeMap © OpenMapTiles Data from OpenStreetMap", separately from the data credit.

**Council pages are leads only.** The [Amadora directory](../workstreams/amadora/README.md) allows non-profit reuse only (see the advertising review below). The register lists it as `amadoraCouncil`, `quarantined`. Its URLs and text never enter `data/catalogue/` or `tests/fixtures/`; a test greps for the hosts.

## Oeiras and Lisbon · OpenStreetMap beside council data (plan 014)

Reviewed 1 January 2027. OpenStreetMap (OSM) adds playgrounds that the councils do not publish. It does not replace or correct a council value. [Measurements](../workstreams/osm-source/README.md) show why: Lisbon's OSM playgrounds partly come from the council's own data, and OSM would lose 59 of 142 Cascais playgrounds and every age.

| | Oeiras | Lisbon |
| --- | --- | --- |
| Source key | `oeirasOsm` | `lisboaOsm` |
| Catalogue and IDs | `data/catalogue/oeiras.json`, `oe-pi-<n>` | `data/catalogue/lisboa-osm.json`, `lo-pi-<n>` |
| Verdict for every lead | [review-oeiras.md](../workstreams/osm-source/review-oeiras.md) | [review-lisboa.md](../workstreams/osm-source/review-lisboa.md) |
| Boundary | OSM relation 5400892 | OSM relation 5400890 |
| Council base | none | `lisbonPlay`, `lisbonParks`, `lisbonLibs` (CC0) |

- **Licence:** ODbL 1.0. The owner approved ODbL rows in Oeiras and Lisbon on 1 January 2027, on the same terms as Amadora. Ads are allowed, with credit and share-alike for those rows.
- **Snapshot:** live Overpass data of 2027-01-01T16:34:38Z. The importer never calls OSM.
- **Rules:** [review-rules.md](../workstreams/osm-source/review-rules.md). A place needs a name or a named park, evidence of public access, and no duplicate. Anything unclear is held, not published.
- **Parks in both sources:** a council park row and an OSM playground inside it are separate rows. The pair is recorded as `distinct` in `mappings`.
- **Ages:** one Lisbon playground (`way/575285984`) has an OSM age tag of 3 to 6. It is not shown, because the card can't yet show OSM age wording.
- **Council websites** were not used. Nobody has checked the places on the ground.
- **Council pins:** four doubtful Lisbon pins were [rechecked](../workstreams/osm-source/council-pins.md). None is proposed for hiding. Three need a visit.

## Places in the other municipalities (plan 019) · 2 January 2027

OpenStreetMap (ODbL), screened automatically by name and tags, with no review and no visit: 4580 places in 304 municipalities, split into one file per district (`public/data/osm/`).

- Kept: playgrounds, parks and gardens called jardim, parque, tapada, mata, bosque or pinhal, libraries, museums, toy libraries, zoos and aquariums.
- Left out: no name; `access` private, customers, no, permit, members or residents; school grounds and school names; closed or disused; industrial, car and camping parks; a second object of the same name within 150 m; Lisboa, Cascais, Oeiras and Amadora.
- Playgrounds and parks are outdoor, libraries and toy libraries indoor, museums indoor only when mapped as a building. Ages and everything else are unknown.
- Boundaries come from OpenStreetMap, municipality and district names from CAOP2025.
- Checked on 2 January: 30 random places against the OpenStreetMap API (name and position matched) and Nominatim (municipality matched; two answers gave the parish instead).

## Advertising review

16 December 2026. Rechecked the five imported datasets through the national catalogue API using the slugs above. This review covers feed licences only. Recheck terms at launch.

- Lisbon playgrounds, parks and libraries use [CC0](https://creativecommons.org/publicdomain/zero/1.0/). Commercial reuse is permitted.
- [Cascais playgrounds](https://dadosabertos.cascais.pt/dataset/geocascais-parqueinfantil) and [Agenda Cultural de Lisboa](https://dados.gov.pt/pt/datasets/agenda-cultural-de-lisboa/) use CC BY. The national catalogue displays [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) for both. Commercial reuse is permitted. Complete attribution now. Cards already credit publishers. Link the datasets and licence, retain supplied notices and describe filtering, coordinate conversion and event normalization. Keep third-party media and descriptions outside the import.
- **Weather:** [IPMA's conditions](https://api.ipma.pt/#legal) exclude profit-making use, so plan 015 replaced it with [DWD MOSMIX](https://www.dwd.de/EN/service/legal_notice/legal_notice.html) station 08579 (CC BY 4.0, no key). The credit beside the forecast reads "Source: Deutscher Wetterdienst". The [Amadora directory](../workstreams/amadora/README.md) stays restricted.
- **Map:** [OpenFreeMap](https://openfreemap.org/) allows commercial use with attribution and replaces the public OSM tile server.
- **Everything else:** the [licence audit](../workstreams/ads-readiness/audit.md) of 1 January 2027 covers each published item. The 18 parking, shade, café and pushchair facts from Cascais council websites were removed on 1 January 2027. 17 of the remaining 52 come from websites not cleared for commercial use, and a build with ads on leaves them out. No ad deployment authorised.

## Place illustration models

Checked 20 December 2026 for local ComfyUI 0.45.6. The [Comfy-Org distribution](https://huggingface.co/Comfy-Org/z_image_turbo/tree/6fc90a3b1b653e935a0d175e260736de25b84df5/split_files) lists [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0) for these weights. The revision in the link pins all three versions.

| Component | File | Licence |
|---|---|---|
| [Z-Image-Turbo](https://huggingface.co/Tongyi-MAI/Z-Image-Turbo) BF16 | `z_image_turbo_bf16.safetensors` | Apache 2.0 |
| [Qwen3-4B](https://huggingface.co/Qwen/Qwen3-4B) text encoder | `qwen_3_4b.safetensors` | Apache 2.0 |
| [Z-Image-Turbo VAE](https://huggingface.co/Comfy-Org/z_image_turbo/blob/6fc90a3b1b653e935a0d175e260736de25b84df5/split_files/vae/ae.safetensors) | `ae.safetensors` | Apache 2.0 |

No LoRA is used. These terms permit commercial use and impose no non-commercial restriction on generated illustrations. Review each output for logos, identifiable people and misleading place details before publication. The app ships no weights.

The app uses local category illustrations and links to Google Maps searches. It stores no Google results or photos. The forecast is fetched at build time, so visitors never contact the weather service.

## Wikimedia Commons photographs

The reviewed [register](../data/photos.json) records the source file page, credited author, year, licence and deed, review date and crop focus. Each [local derivative](../public/img/photos/LICENCE.md) retains its own licence, including the same ShareAlike terms where applicable. Credits on the card identify the title, author, source, licence and crop. See the [CC BY-SA 2.0 attribution terms](https://creativecommons.org/licenses/by-sa/2.0/legalcode.en).

Use the [review rules](../plans/013-real-photos.md#photo-review-rules) for every new candidate. Check the Commons file page, full original and final crop. Accept CC BY, CC BY-SA, CC0 or documented public domain. Require a named author except for public domain. Reject unclear rights, warnings, identifiable children, readable plates, adult subjects, prominent modern works and uncertain matches. Record decisions in the [review log](../workstreams/place-photos/review.md). Check a playground’s name and address against the park before sharing an image. Distance alone is insufficient.

## Events across Portugal (plan 017) · 2 January 2027

Active sources are listed in [data/event-sources.json](../data/event-sources.json). Only title, dates, venue, municipality, price, age wording and link are kept. First local run: 295 events in 63 municipalities; 16 state an age.

| Source | Events | Notes |
| --- | --- | --- |
| Viral Agenda, kids listing of 20 districts | 226 | First 20 per district only (`?page=2` answers 403). Their commercial database: the owner accepted the risk. Switch off with `enabled: false`. |
| Agenda Cultural de Lisboa (CC BY) | 29 | Read to the last page. |
| Agenda Porto, families section | 20 | No terms page found. |
| 28 council RSS feeds (Wiremaze) | 13 | [Terms review](../workstreams/event-sources/wiremaze-terms.md): none forbids reading. Only 3 had upcoming children's events. Date filters removed from feed addresses. |
| Área Metropolitana de Lisboa, "infantil" | 7 | No terms page found. |

Area names: [CAOP2025](https://dados.gov.pt/datasets/carta-administrativa-oficial-de-portugal-caop2025-continente) (Direção-Geral do Território, CC BY, mainland plus the [Azores](https://dados.gov.pt/datasets/carta-administrativa-oficial-de-portugal-caop2025-raa) and [Madeira](https://dados.gov.pt/datasets/carta-administrativa-oficial-de-portugal-caop2025-ram) sets), read 2 January 2027. `data/areas.json` holds 308 municipalities in 20 groups. The Portuguese preposition (`em`, `no`, `na`) is ours.

**Before ads:** only Agenda LX has a licence that clearly allows commercial reuse. Every other event source is `commercialUse: "unknown"` and needs review.

## Venues (plan 018) · 2 January 2027

| Source | Events | Terms and notes |
| --- | --- | --- |
| Centro Cultural de Belém, events API, category Famílias | 8 | No terms of use found ("all rights reserved"). `robots.txt` allows the path. |
| Casa da Música, agenda filtered by its children and family filters | 4 | [Terms](https://casadamusica.com/termos-de-utilizacao/): non-commercial use with source and link. `commercialUse: "no"`: ad-enabled builds drop these events. |
| Serralves agenda | 2 | No terms page found. |
| Museu do Oriente, family workshops | 2 | [Legal information](https://www.foriente.pt/a-fundacao/informacao-legal) states no reuse limits. |

Rejected candidates and reasons: [plan 018](../plans/018-more-event-sources.md#resume-here).

## Event sources beyond Agenda LX · checked 1 January 2027

Owner decision: no permission requests and nobody is contacted. This is the earlier screening; the section above lists what is active.

**Update, 2 January 2027.** The owner set the rule: a site may be read if it does not expressly prohibit it. Conditions: `robots.txt` allows our client, no refusal is bypassed, the client identifies itself, and only facts and a link are kept. The [screening of council sites](../workstreams/event-sources/README.md) replaces the table below for choosing sources; site terms found there still apply.

| Source | Finding |
| --- | --- |
| Agenda LX | About 330 events with `per_page=50` read to the end; 29 family events, 8 for babies. The importer reads only 12 pages of 10 and published 6. |
| CCB (`/wp-json/tribe/events/v1/events`) | Open API, no reuse licence ("all rights reserved"). January to March 2027: 34 "Famílias" sessions, 32 also tagged schools, 8 titles. Too little to justify on 1 January; added on 2 January (plan 018). |
| Lisbon libraries (`blx.cm-lisboa.pt`) | `robots.txt` allows general robots (only named AI crawlers are disallowed), but the server answers 403 to our client. Do not disguise the client. Some library events arrive through Agenda LX. |
| Cascais council sites | Terms forbid extraction and commercial reuse. |
| Oeiras site | Content protected by copyright, no reuse licence. No event dataset found on the Oeiras open data portal. |
| Amadora site | All rights reserved; directory reuse is non-profit only. |
| GEPAC national events (CC BY) | Endpoint is under a `robots.txt` disallow; on 16 December it held no Cascais family event. |

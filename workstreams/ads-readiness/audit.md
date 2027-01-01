# Can everything we publish be used next to ads?

Checked 1 January 2027 for plan 015, slice S1. This is not legal advice.

**Not yet.** The imported datasets (Lisbon, Cascais, Agenda Cultural), the OpenStreetMap rows, the DWD forecast, the new map background, the illustrations, the fonts and Leaflet all allow commercial use, most with conditions we do not fully meet today. Some of the parking, shade, café and pushchair facts come from websites whose terms forbid commercial use (**18 Cascais facts and 3 Gulbenkian facts**), and for 10 more we could not read the terms at all. Decide those before turning ads on. The live site also still uses IPMA and the OpenStreetMap tile server, which this branch is replacing.

## Summary

| What we publish | Licence or basis | Commercial use | Action |
| --- | --- | --- | --- |
| Lisbon playgrounds (217), parks (117), libraries (15) | CC0 1.0 | Yes | None required. Keep the credit |
| Cascais playgrounds (142), including age zones and equipment | CC BY 4.0 | Yes | Add dataset link, licence link and note of changes (S4) |
| Events (9) from Agenda Cultural de Lisboa | CC BY 4.0 | Yes | Same (S4) |
| Amadora places (20) and `odbl-extract.json` | ODbL 1.0 | Yes | Keep credit and share-alike |
| Library `website` link (one family area page) | A plain link | Yes | None |
| Facts from the Lisbon ArcGIS layer (35) | CC0 1.0 | Yes | None |
| Facts from `ambiente.cascais.pt` and `cascais.pt` (18) | Portal terms forbid commercial use | **No, by those terms** | Open item 1 |
| Facts from `gulbenkian.pt` (3) | Site terms forbid commercial use | **No, by those terms** | Open item 2 |
| Facts from `lisboa.pt` (7) and `blx.cm-lisboa.pt` (3) | Not verified (pages refused our request) | **Unclear** | Open item 3 |
| Facts from `emel.pt` (3) and `zoo.pt` (1) | Bare fact with a link. No reuse licence found | **Unclear** | Open item 4 |
| Visitor comments (`data/comments.json`) | Empty, nothing published | Not applicable | Open item 7 |
| Category illustrations (10) | Made with Apache 2.0 model weights | Yes | None |
| `icon.svg`, web manifest | Our own simple work in this repository | Yes | None |
| Fonts: Fredoka, Nunito Sans | SIL OFL 1.1 | Yes | Publish the licence text (open item 5) |
| Leaflet | BSD 2-Clause | Yes | Publish the copyright notice (open item 5) |
| Forecast (DWD) | CC BY 4.0 | Yes | Credit next to the weather message (S4) |
| Map background (OpenFreeMap, S5) | ODbL 1.0 data, CC BY 4.0 map design | Yes | Show the attribution on the map (S5) |

## Details and evidence

### Imported datasets

Re-checked through `https://dados.gov.pt/api/1/datasets/{slug}/` and the licence list at `https://dados.gov.pt/api/1/datasets/licenses/` on 2027-01-01.

| Source id | Dataset slug | Licence shown |
| --- | --- | --- |
| `lisbonPlay` | `parques-infantis` | `cc-zero` |
| `lisbonParks` | `jardins-parques-urbanos` | `cc-zero` |
| `lisbonLibs` | `bibliotecas-arquivos-e-centros-de-documentacao` | `cc-zero` |
| `cascaisPlay` | `parques-infantis-3` | `cc-by`, listed as CC BY 4.0. The Cascais portal says "Creative Commons Attribution" with no version |
| `agendaLx` | `agenda-cultural-de-lisboa` | `cc-by`, listed as CC BY 4.0 |

Published place fields are names, addresses, coordinates, kind, equipment, age zones (as codes, worded by us), opening hours copied from the park description (`note`), one link and our credit. The `setting` and `thumb` values are ours. The feed contributes no photos or long descriptions. The separate Wikimedia Commons photo register is reviewed below.

### Event fields

| Field | What it is |
| --- | --- |
| `title` | Copied text, a short title. Some contain other owners' brand names, used to name the event |
| `venue`, `dates`, `start`, `end` | Facts from the feed |
| `price`, `audience` | The publisher's categories. `price` is empty in all 9 current events |
| `url` | Link to the publisher's page |
| `ages`, `setting`, `municipality`, `credit`, `id` | Ours, or derived by us |

No descriptions or images are copied. The basis is the dataset's CC BY 4.0 licence. Event cards show no credit of their own. The footer credits Agenda Cultural de Lisboa without a dataset link, licence link or note of changes (S4).

### OpenStreetMap rows

[ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) allows commercial use with attribution and share-alike. Evidence: [copyright page](https://www.openstreetmap.org/copyright) (read 2027-01-01), `public/data/LICENCE.md`, `data/catalogue/sources.json`. The owner approved how these rows are kept apart on 17 December 2026 (`docs/sources.md`). The remaining risk recorded there still applies.

### Parking, shade, café and pushchair facts (`data/amenities.json`)

70 facts on 53 places. The values are our own categories. The `evidence` sentences are short Portuguese paraphrases, not quotations, according to `docs/amenities.md`. We did not re-compare each one with its page in this audit.

A single fact is generally not protected by copyright. Website terms and database rights can still limit reuse, so a link alone does not settle commercial use.

| Cited site | Facts | What we found on 2027-01-01 |
| --- | ---: | --- |
| `services.arcgis.com`, layer `POIArLivre/FeatureServer/0` | 35 | This is the Lisbon "Jardins - Parques Urbanos" layer. The [service item](https://www.arcgis.com/sharing/rest/content/items/e65d5898bfb443c9b19df421d8341734?f=json) (owner `geodados_CML`) applies CC0, asks for the author's credit when the application is reproduced, and says the mapping is not certified for legal use |
| `ambiente.cascais.pt` (17), `www.cascais.pt` (1) | 18 | [Terms](https://www.cascais.pt/termos-e-condicoes-do-portal-mycascais) name both sites. Clause 8.5 forbids using their information for purposes that are not strictly personal, and for professional or commercial purposes. Clause 8.2 also bars automated extraction. Read twice through a page reader that shortens long pages, so check the exact wording in a browser before relying on it |
| `gulbenkian.pt` | 3 | [Terms of use](https://gulbenkian.pt/termos-de-utilizacao/) allow reuse for non-commercial purposes with the source, and forbid commercial use of the site's contents |
| `www.lisboa.pt` (tree inventory PDF) | 7 | Terms not verified: the site answered HTTP 403 |
| `blx.cm-lisboa.pt` (café list) | 3 | Terms not verified: the site answered HTTP 403 |
| `www.emel.pt` | 3 | Page footer says all rights reserved. No reuse terms found |
| `www.zoo.pt` | 1 | No reuse terms found |

### Illustrations, icon, fonts and code

- **Illustrations** (`public/img/thumbs/`): made locally with Z-Image-Turbo, Qwen3-4B and its VAE. The model pages still list Apache 2.0 (`https://huggingface.co/api/models/...`, 2027-01-01; see "Place illustration models" in `docs/sources.md`). All 10 were looked at: no logos, text or people. Apache 2.0 covers the model files; it does not give us an exclusive right in the pictures.
- **Icon**: `public/icon.svg` is a few basic shapes kept in this repository. No third-party source is recorded.
- **Fonts**: `node_modules/@fontsource-variable/*/LICENSE` are SIL OFL 1.1. Commercial use is allowed; the fonts may not be sold on their own. Each copy should carry the copyright notice and licence. The font files on the live site contain the notice and a licence link, not the licence text.
- **Leaflet**: `node_modules/leaflet/LICENSE` is BSD 2-Clause, which requires the notice and conditions to travel with the code. The live site's script and stylesheet contain no such notice (checked 2027-01-01).
- **MapLibre GL JS** (BSD 3-Clause) and **maplibre-gl-leaflet** (ISC) ship with the published software notices. The transitive notices include the full MIT terms and copyright from the packaged murmurhash-js README.

### Forecast

The [DWD legal notice](https://www.dwd.de/EN/service/legal_notice/legal_notice.html) allows reuse of its open spatial data, including weather information, under CC BY 4.0 with the source named. Its [source rules](https://www.dwd.de/EN/service/legal_notice/templates_dwd_as_source.html), read 2027-01-01:

- Text form: **"Source: Deutscher Wetterdienst"**, placed immediately next to the information. This also applies when only extracts are used or the format changes.
- For processed data, its examples are "Based on data from Deutscher Wetterdienst, averaged over individual values" and "Based on data from Deutscher Wetterdienst, own elements added". It expects at least a mention in a central list of references or the imprint.

We pick two values and convert one. **Recommendation:** show "Source: Deutscher Wetterdienst" beside the weather message in both languages, and put the change note (`changes` in `src/sources.mjs`) and CC BY 4.0 link on the credits page. Do not show the DWD logo. The saved sample in `tests/fixtures/forecast/` is DWD data too, and its README names the source.

### Map background

Required wording, from [openfreemap.org](https://openfreemap.org/) (read 2027-01-01):

> OpenFreeMap © OpenMapTiles Data from OpenStreetMap

Links, as in `https://tiles.openfreemap.org/planet`: OpenFreeMap to `https://openfreemap.org`, "© OpenMapTiles" to `https://www.openmaptiles.org/`, OpenStreetMap to `https://www.openstreetmap.org/copyright`. The OpenMapTiles and OpenStreetMap parts are required; the OpenFreeMap part is optional. The [OpenMapTiles licence](https://github.com/openmaptiles/openmaptiles/blob/master/LICENSE.md) wants the credit visible in the corner of the map. Its design is CC BY 4.0 and its code BSD 3-Clause.

OpenFreeMap says commercial use is allowed, with no view limit or key. It gives no uptime guarantee. Its [terms](https://openfreemap.org/tos/) require whoever adds it to a site to be at least 18.

## Reviewed photos

Cross-checked all 28 entries in the [photo register](../../data/photos.json) against the full-original and crop checks in the [plan 013 review](../place-photos/review.md) and their matching source and licence rows in the [published derivative notice](../../public/img/photos/LICENCE.md). Each record has an approved review entry. The 37 cards retain per-photo attribution and the credits page lists each file in both languages. The crops retain the original licence, including ShareAlike. The 19 files held for full-size checks remain excluded.

## Open items and removals

An ad-enabled build excludes the 35 observations below. The default build retains them. The 18 Cascais observations still need an owner decision because the terms also mention personal use.

1. **Cascais website facts (18), places `cs-pi-29`, `30`, `31`, `33`, `34`, `66`, `84`, `85`, `211`.** The terms forbid commercial use, and their "strictly personal" wording also reaches today's site without ads. *Recommendation:* ask the council for written permission. Without it, remove these facts before ads. Removal includes the only confirmed pushchair entrance (`cs-pi-66`), so that filter would show no places. The Cascais playground dataset is a separate CC BY source and is not affected.
2. **Gulbenkian facts (3), place `lx-jd-4183`.** *Recommendation:* remove before ads, or ask the Foundation. Replace only with facts from an openly licensed source.
3. **Lisbon web facts (10): `lisboa.pt` shade (`lx-jd-4124`, `4137`, `4139`, `4140`, `4150`, `4162`, `4204`) and `blx.cm-lisboa.pt` cafés (`lx-bib-170`, `297`, `343`).** *Recommendation:* the owner reads the terms in a browser. If they forbid commercial use or cannot be found, ask for permission or remove.
4. **EMEL (3, `lx-pi-216`, `235`, `236`) and Lisbon Zoo (1, `lx-jd-4202`).** No licence. *Recommendation:* keep as bare facts with links if the owner accepts the small risk; otherwise remove.
5. **Visitor comments.** None are published. The email notice says a comment may be published but asks for no licence. *Recommendation:* add one sentence giving permission to publish and adapt, before publishing the first comment.

Not verified: the terms of `lisboa.pt` and `blx.cm-lisboa.pt`; the amenity paraphrases against their pages. See [hosting](../../docs/hosting.md) for deployment terms. The ODbL rows for all three municipalities retain the credits and extract from [plan 014](../../plans/014-osm-places.md).

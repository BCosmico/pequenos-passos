# Data licences

The files in this folder are a combined dataset. Each place row says where it comes from (`source`, `credit`, and for catalogue rows `licences`). The rows keep the licence of their source. This notice is published with the data and does not replace the licences.

| Rows | Source | Licence |
| --- | --- | --- |
| `source: "lisbonPlay"`, `"lisbonParks"`, `"lisbonLibs"` | Câmara Municipal de Lisboa: [playgrounds](https://dados.gov.pt/datasets/parques-infantis), [parks](https://dados.gov.pt/datasets/jardins-parques-urbanos), [libraries](https://dados.gov.pt/datasets/bibliotecas-arquivos-e-centros-de-documentacao) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `source: "lisbonMuseums"` | Câmara Municipal de Lisboa: [museums](https://dados.gov.pt/datasets/museus) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| `source: "cascaisCulture"` | Câmara Municipal de Cascais: [cultural facilities](https://dados.gov.pt/datasets/geocascais-equipamentocultural) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `source: "oeirasCulture"` | Câmara Municipal de Oeiras: [culture and leisure](https://dados.gov.pt/datasets/equipamentos-de-utilizacao-coletiva-cultura-lazer-e-turismo) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `source: "cascaisPlay"` | Câmara Municipal de Cascais: [playgrounds](https://dados.gov.pt/datasets/parques-infantis-3) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Events | [Agenda Cultural de Lisboa](https://dados.gov.pt/datasets/agenda-cultural-de-lisboa) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Rows with `licences` containing `ODbL-1.0` (`source: "amadoraOsm"`, `"oeirasOsm"`, `"lisboaOsm"` and `"cascaisOsm"`: all places in Amadora, and some in Oeiras, Cascais and Lisbon) | © OpenStreetMap contributors | Open Database Licence (ODbL) 1.0 |
| `osm/*.json` (places outside Lisboa, Cascais, Oeiras and Amadora) | © OpenStreetMap contributors | Open Database Licence (ODbL) 1.0 |

## Places in the other municipalities (`osm/`)

`osm/<district>.json` and `osm/index.json` are a derivative database of OpenStreetMap under the [Open Database Licence 1.0](https://opendatacommons.org/licenses/odbl/1-0/), with the same rights and conditions as below. Data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The rows are screened automatically by name and tags, with no review and no visit (`scripts/osm-places.mjs`, run by `scripts/import-osm.mjs`). Municipality and district come from the OpenStreetMap boundaries and the names in CAOP2025 (CC BY 4.0).

## OpenStreetMap rows (ODbL)

Rows whose `licences` contain `ODbL-1.0` contain data derived from OpenStreetMap, taken from the Geofabrik Portugal extract or the Overpass API (snapshot dates in `data/catalogue/`), filtered, reviewed by hand and with a centroid computed for each pin. They are a derivative database under the [Open Database Licence 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

- You may copy, distribute and adapt these rows, including commercially, if you credit OpenStreetMap contributors, keep this notice, and share any adapted database under ODbL.
- `odbl-extract.json` (when present in this folder) contains only the ODbL rows, with the licence, attribution, a snapshot date per source and the method in its header. It is generated on each data refresh.
- Method and filter: the reviewed catalogue lives in the public repository under `data/catalogue/` (one evidence record per OpenStreetMap object, with its URL and the changes made) and the importer logic in `scripts/catalogue.mjs`.
- No value from a CC0 or CC BY source is copied into an ODbL row, and no OpenStreetMap value is copied into the other rows.
- A pin is the centre of the mapped playground or place, not an entrance. Ages, equipment, shade, toilets and opening hours are unknown unless a row says otherwise.

## Other rows

Council rows and events keep the licences above. Each place row carries its credit. We filtered the records, kept some fields and converted them to our format. The credits page of the site (`../creditos/`) lists the changes per source. The weather forecast is a separate file, `forecast.json`: based on data from Deutscher Wetterdienst (DWD), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

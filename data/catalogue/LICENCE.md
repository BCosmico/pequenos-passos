# Catalogue licences

`sources.json`, `amadora.json`, `oeiras.json`, `lisboa-osm.json` and `cascais-osm.json` are reviewed inputs for the importer. They are text records, not generated output.

## OpenStreetMap-derived records (ODbL)

Records and evidence whose `source` is `amadoraOsm`, `oeirasOsm`, `lisboaOsm` or `cascaisOsm` (licence `ODbL-1.0`) contain data derived from OpenStreetMap: object identifiers, names and coordinates copied or computed from the Geofabrik Portugal extract or the live Overpass API (each evidence record has its snapshot date). Data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), made available under the [Open Database Licence 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The rows the importer publishes from them are an ODbL derivative database. See `public/data/LICENCE.md` for the published statement and `docs/sources.md` for the decision.

- Each evidence record names the OSM object, its URL, the changes made (for example "centroid of way, rounded to 5 decimals"), the object's last edit date, the snapshot date and our review date.
- Records must not mix values from other licences into an OSM record, and the reverse.
- Sources marked `quarantined` or `withdrawn` in the register must not appear as evidence. Restricted material and private notes are never stored here.

Everything else in this repository keeps the licence of the repository.

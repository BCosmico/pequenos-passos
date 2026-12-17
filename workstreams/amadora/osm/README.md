# Amadora OpenStreetMap screen

Data © OpenStreetMap contributors, [ODbL 1.0](https://www.openstreetmap.org/copyright). Produced 2026-12-17 (Europe/Lisbon). Screening only: nothing here is verified on the ground, ages, shade, toilets, entrances and opening status are **unknown** unless an OSM tag says otherwise. A centroid is not an entrance. ODbL share-alike review for any combined export is still open (plan 009); keep OSM-derived rows distinguishable.

## Snapshot and tools
- Source: Geofabrik `portugal-261216.osm.pbf` (431,239,657 bytes, md5 `65b9d40220437063095f0946b1b40c00`, verified against Geofabrik's `.md5`). File `Last-Modified` 2026-12-17 00:08:45 GMT. **Data snapshot timestamp (state.txt): 2026-12-16T21:21:18Z.** Downloaded 2026-12-17 from `https://download.geofabrik.de/europe/portugal/portugal-261216.osm.pbf`. Raw extract is not committed.
- Extraction only: Python 3.13.9, `osmium` (pyosmium) 4.4.0 in a throwaway venv outside the repo (`pip install osmium`). Builds multipolygon areas with libosmium. Filtering is stdlib-only Python.
- `intermediate.json` (boundary + features inside the boundary bbox ±0.01°) is regenerated, not committed.

```
python -I extract_osm.py portugal-261216.osm.pbf inter.json          # ~5 min, needs osmium
python -I filter_amadora.py inter.json . 2026-12-16T21:21:18Z        # -> candidates.json, summary.json
python -I crosscheck.py candidates.json council_directory_refs.json  # -> gaps.json, shortlist.json
```

## Boundary
OSM relation **5400888** `boundary=administrative`, `admin_level=7`, `name=Amadora`, `ref:ine=1115`, `source=DGT - CAOP 2022`, wikidata Q189166. It is the only relation named Amadora. Checks: tags cite DGT CAOP 2022 (verified, OSM tags); geometry area 23.65 km² vs the commonly cited ~23.8 km² (consistent, from memory, **not** compared with the official CAOP file, which was not downloaded). The council's two published decimal coordinates (Neudel, Liberdade) fall inside it. `ref:ine 1115` matching the DICO is inferred.

## Counts (playground = `leisure=playground`; point-in-polygon on the centroid)
| Measure | Count |
|---|---|
| Playground features in the extraction bbox | 242 |
| Playgrounds inside boundary (node 12, way 86, relation 1) | 99 |
| Playgrounds outside but within 150 m of boundary | 10 |
| Parks / gardens inside boundary | 109 / 73 |
| Duplicates (playgrounds, inside) | 1 (`way/1291718913` inside `way/461376781`) |
| Access restricted (`private`, `customers`) | 2 |
| Access explicitly `yes` | 19 |
| Access not stated (uncertain) | 78 |
| Inside boundary and within 150 m of border | 11 |
| In school/kindergarten grounds (public access not stated; withheld) | 8 |
| Unnamed playgrounds | 81 (29 sit inside a named park/garden) |
| Playgrounds inside any park/garden polygon | 60 |
| Parks/gardens containing ≥1 playground | 43 |
| Playground-equipment points without a playground area | 3 (evidence only) |
| **Candidates**: playgrounds / parks+gardens | **46 / 25** |
| Shortlist (named, public evidence) | 20 |

Rules in `filter_amadora.py`: withhold outside-boundary, duplicates, restrictive `access`, school/kindergarten grounds unless `access=yes|permissive`, and unnamed playgrounds not inside a named park/garden. Unspecified access is *not* withheld but is flagged `access_unspecified`. A park/garden is a candidate only if named and containing a candidate playground. OSM has no entry for a park's playground ≠ no playground.

## Council gap check (names only; council text not copied)
Reviewed 2026-12-17 against the 41 directory slugs in [../README.md](../README.md) (`gaps.json`). Matching is by name (automatic plus a few reviewed manual links; one weak, `892` ↔ `way/113045626`, inferred).
- **Both leads exist in OSM with a mapped playground.** [Parque Urbano Dr. Armando Romão](https://www.cm-amadora.pt/pt/desporto-lazer/parques-e-jardins/683-parque-urbano-dr-armando-romao.html): `way/489199001` containing unnamed playground `way/1558593672`; no access tag. Council page (read 2026-12-17) evidences a children's playground. [Parque Urbano do Rio da Costa](https://www.cm-amadora.pt/pt/desporto-lazer/parques-e-jardins/701-parque-urbano-do-rio-da-costa.html): `way/776510438` (named "Parque do Rio da Costa") with `way/776509633` (operator Câmara Municipal da Amadora) and `way/776509634` "Ponte Aventura" (OSM `min_age=12`; the council page describes the playground for children up to 12, so the age statement conflicts, leave ages unknown). The park is within 150 m of the boundary. Access: no OSM access tag for either park; council page lists them as public parks (does not itself state access terms). Neither access is verified.
- **Council-listed, OSM park found but no playground mapped inside** (OSM gap or genuinely none): Parque Aventura, Delfim Guimarães, Ilha Mágica do Lido, Conde Castro Guimarães, Largo da Parreirinha, Parque da Juventude, Parque Linear de Alfornelos, Mina (Jardim da Mina), Urbano da Buraca, Casal do Zambujal (both Zambujal slugs), Moinho do Guizo (weak match).
- **Council-listed with no leisure=park/garden/playground name match** (12): Fonte das Avencas, Amadora Este, Plátanos, Bairro Janeiro, Goa, Terra da Bonita, Alto da Mira, Portas de Benfica, Porta de Monsanto, Pista de Alfornelos, Corredor Verde IC17/CRIL, Matinha da Venda Nova. May be tagged otherwise (not searched) or absent.
- **OSM candidate parks without a council directory name match**: Parque dos Eucaliptos, Praça de Angola, Terra da Eira de Alfragide, Parque Infantil de Vila Chã, Daniel Filipe, Atalaia, Largo da Igreja, Cristóvão da Gama (within 150 m of border). Plus 8 standalone named playgrounds (e.g. Casal Branco, Paço Aliados, Rua 5 de Outubro).

## Pilot shortlist (`shortlist.json`, 20)
Named candidate, with positive public evidence: explicit `access=yes`, or a council directory page of that name. Each entry carries OSM id, name, centroid, tags, flags, council article and an `unknown` list. Only 4 carry an explicit OSM `access=yes` on the entry; the rest lean on the council listing, which is a lead, not access terms. Three entries have no council match (Jardim Rua da Liberdade, Parque Revolução 25 de Abril, Parque Infantil João Villaret). `Parque do Rio da Costa` and `Parque Cristóvão da Gama` are border-flagged. Parks with several playgrounds: Fantasia (5), BD / Turma da Mónica (5), Ribeira de Alfragide (3).

## Files
`extract_osm.py`, `filter_amadora.py`, `crosscheck.py`; `candidates.json` (all decisions), `shortlist.json`, `gaps.json`, `summary.json`, `council_directory_refs.json` (article ids/slugs only).

## Uncertainty
Verified: snapshot, checksum, boundary tags, counts (reproducible). Inferred: boundary vs official CAOP, name matches, park-contains-playground (geometry only). Unknown: access terms, ages, opening, amenities, whether features still exist, OSM completeness.

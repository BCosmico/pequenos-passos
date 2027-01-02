# 019 · Places across all of Portugal

P2 · In progress · 2 January 2027

## Resume here

Reopened by the owner on 2 January 2027. Being built for v0.12.0 on branch `dev-team/places-nationwide-019-c7e1`.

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

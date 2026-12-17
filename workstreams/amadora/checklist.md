# Municipality checklist

Reusable from plan 009 (Amadora, 17 December 2026). Use it for the next candidate: Oeiras, Sintra or Odivelas. The order remains open.

## Compare candidates

For each municipality, record the following:

- Licensed municipal dataset with geometry and stable IDs.
- Terms of the municipal portal. A non-profit-only portal is a lead, never a source.
- OSM coverage inside the verified boundary.
- Freshness and maintenance effort.

Pick the strongest supported municipality.

## Source and boundary

1. Record the [Geofabrik](https://download.geofabrik.de/europe/portugal.html) snapshot file, its md5 and the `state.txt` timestamp.
2. Find the boundary relation (`admin_level=7`, `ref:ine`, and its CAOP source tag). Check known coordinates fall inside it.
3. Run the filter in `workstreams/amadora/osm/`. Adapt the boundary ID, and count the following:
   - candidates
   - duplicates
   - border sites within 150 m
   - restricted access
   - school grounds
   - unnamed features
   - parks that contain a playground
4. Shortlist named, public, not-contradicted places. Use the park name with a pin at the playground centroid, never at an entrance. Ages and amenities stay unknown.
5. Recheck every shortlisted OSM object live. Compare against existing rows within 50 m or with the same name.

## Catalogue

1. Add a register entry to `data/catalogue/sources.json`. Add `data/catalogue/<municipality>.json` with a unique `idPrefix`, the bbox, the next free `idSeq` and per-field evidence.
2. Keep restricted hosts and text out of `data/catalogue/` and `tests/fixtures/`.
3. Add the partial-coverage municipality to `partialMunis` in `src/pages/index.astro`. Write the PT and EN credits.

## Verify

1. Run `npm run import` (local `RECOVERY=committed`). Confirm the existing rows are byte-identical and the new rows reconcile by reason in `coverage.json`.
2. Run `npm run build`, `node scripts/verify-dist.mjs dist` and `npx playwright test`.
3. Extend the regression tests: `tests/plan009-verify.spec.mjs` (artifacts and UI) and `tests/amadora.spec.mjs` (UI with a fixture).
4. Review every new pin against its evidence before pushing. Pushing deploys the site, so it needs owner approval.

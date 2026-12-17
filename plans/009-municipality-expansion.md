# 009 · Municipality expansion, starting with Amadora

P1 · Deployed, flag removal pending (S6) · Manager-led dev team · 17 December 2026 · Independent of 008 and 010

## Resume here

**Next step:** confirm that a refresh after run [50123148113](https://github.com/BCosmico/pequenos-passos/actions/runs/50123148113) reports `previous: verified-release` in its import log. The next scheduled run or any push will do. Then remove `ALLOW_LEGACY_LIVE` from `.github/workflows/refresh.yml` (slice S6, required) and close this plan.

**Deployed 17 December 2026** at `162ea57`, in run 50123148113 (refresh and deploy both succeeded). The import reported `legacy-live`, so the `actions: read` token reached the API. The live `data/release.json` lists 4 files. The live `places.json` has 511 rows, 20 of them in Amadora.

**Delivered (commit `162ea57`):**
- **Catalogue.** `data/catalogue/` holds the register `sources.json` and `amadora.json`, which has 20 reviewed rows (`am-pi-1` to `am-pi-20`). Each row is named after its OSM park, with the pin at a playground centroid. Ages are unknown and no amenities are claimed.
- **Snapshot.** OSM data comes from the Geofabrik `portugal-261216` snapshot. The boundary is relation 5400888. The method and counts are in [osm/README.md](../workstreams/amadora/osm/README.md) and the review in [review.md](../workstreams/amadora/osm/review.md). The [design](../workstreams/amadora/design.md) is frozen and amended after review.
- **Importer.** The importer is split into `scripts/catalogue.mjs`, `recovery.mjs`, `pipeline.mjs` and `verify-dist.mjs`. Previous data comes from the last verified deployment: GitHub API run identity plus checksums in `data/release.json`. Any doubt fails the job before deploy. A manual `recovery=committed` dispatch is the documented override ([runbook](../docs/runbook.md)).
- **Volume rule.** It applies per source to candidates and eligible rows against the stored last good counts.
- **App.** It shows a partial-coverage note, an Amadora empty state on the events tab and a Lisbon-only weather note. The ODbL credit appears in PT and EN, and the map attribution is linked.
- **Licence files.** `public/data/LICENCE.md` is the licence notice. `odbl-extract.json` is generated and listed in the manifest.
- **Data.** `public/data` was regenerated: 511 places (491 Lisbon and Cascais rows, byte-identical to before, plus 20 in Amadora). Events stay in fallback at 9 because today's feed fell below half.
- **Reuse.** A reusable [municipality checklist](../workstreams/amadora/checklist.md) covers the next candidate.

**Owner decisions (17 December 2026):**
- Approved the ODbL position: OSM rows ship as a distinct, credited ODbL portion plus extract. The fallback, if challenged, is a separate `places-osm.json`.
- Approved the one-time `ALLOW_LEGACY_LIVE` migration.

**Verification:**
- `npx playwright test`: 211 passed.
- `npm run build` and `node scripts/verify-dist.mjs dist` pass on 4 files.
- An independent tester passed every executable bullet below.
- Two independent reviews ran. The four major recovery defects are fixed and rechecked.

**Not run:** a `verified-release` run (S6 gate), and a ground check of pins. All 48 OSM objects were rechecked live, but nobody visited the sites.

**Accepted risks:**
- Two consecutive deploys that report failure but land need the manual override.
- The partial note list is hand-maintained.
- The bbox is a rectangle. Every pin was checked against the boundary polygon by hand.
- Access for 14 rows relies on the absence of restrictions and council listings, which were used as leads only.

**Next municipality:** compare Oeiras, Sintra and Odivelas with the checklist.

## Delivery on GitHub Pages

Ship Amadora through the current importer, twice-daily GitHub Actions refresh and static Astro site at `/pequenos-passos/`. Keep the combined places, events and coverage JSON files. No database, file splitting, hosting change or ads are needed. [Plan 010](010-cloudflare.md#resume-here) can reuse these outputs later.

## Reusable catalogue

1. **Separate reviewed inputs from generated files.** Use a versioned JSON format under `data/catalogue/` with one reviewed file per municipality and a shared source register. The importer reads these alongside automated feeds. Merge by explicit ID mappings, flag conflicting values for review and preserve verified additions on refresh. Never edit generated JSON by hand.
2. **Trace each claim.** Record the source key, publisher, evidence URL, original ID, licence, required credit, changes, provider update date if known and Lisbon review date. Link fields to a shared evidence record when they have the same origin. Record separate evidence for mixed sources. For example, a cleared location with an unsupported shade claim can appear with shade unknown. Withhold a place lacking reusable coordinates. Require documented redistribution and commercial eligibility. Keep restricted material and private notes out of the public repo, fixtures, logs and exports.
3. **Preserve identity.** Map each stable app ID to its municipality and source IDs, including OSM object type and number. Keep aliases after merges. Document how places, sources and field evidence map to future D1 tables. Round-trip a synthetic fixture through the portable format and verify IDs, aliases, evidence and public fields survive. No D1 provision or migration in 009.

## Recovery across scheduled runs

The [workflow](../.github/workflows/refresh.yml) checks out committed JSON and publishes a build without saving refreshed data back to Git. A new runner can therefore start with older data than parents saw on the last deployment.

- Persist a versioned snapshot of places, events and coverage for each successful Pages deployment. A proposed zero-cost approach is to reuse the deployed static files with a release manifest and checksums. Verify the last successful deployment identity and file integrity before importing. Bootstrap once from reviewed committed data only when no prior deployment exists.
- Compare each source with its last good candidate and eligible counts independently. On failure or a drop below 50%, reapply current publication rules to that source’s prior rows. Preserve its last successful counts and date across repeated failures. Record fallback reasons in coverage. Allow healthy sources to advance.
- If the prior release cannot be verified, stop deployment and leave the live site intact. Never promote a failed build or resurrect deliberately withdrawn records. Document recovery using the last verified release.

## Pilot

A parent should be able to select Amadora, compare verified outdoor places on the list and map, and save a destination. Describe partial coverage honestly. Leave events, classes, indoor venues and new weather forecasts for separate source reviews.

1. **Verify the evidence.** The council lists a playground at [Parque Urbano Dr. Armando Romão](https://www.cm-amadora.pt/pt/desporto-lazer/parques-e-jardins/683-parque-urbano-dr-armando-romao.html) and describes play equipment at [Parque Urbano do Rio da Costa](https://www.cm-amadora.pt/pt/territorio/informacao-geografica/99-conteudos/desporto-lazer/parques-e-jardins/701-parque-urbano-do-rio-da-costa.html). Checked 16 December 2026. Treat both as leads. An equipment age limit cannot establish suitability for a whole park. Check access, closures, location and duplicates, including parks containing a playground.
2. **Choose a source.** Prefer a licensed municipal dataset with reliable geometry and stable identifiers. If unavailable, use a small reviewed file of independently reusable facts and coordinates with evidence links and a review date per listing. Keep unverified entries out. If neither route works, record the missing evidence and keep Amadora out of the selector. Never scrape or copy descriptions on uncertain terms.
3. **Integrate one source at a time.** Use the existing place schema, source credits and coverage report. Check the importer’s geographic bounds and verify municipal boundaries. A centre point is no proof of an entrance. Give each place a stable unique ID compatible with the audit’s numeric suffix. Preserve existing favourite IDs. Audit candidates and eligible totals separately. Retain the previous snapshot on failure or a drop below half at either stage. Validate the first batch manually against source records.
4. **Use the existing interface.** The selector derives municipalities from places and events. Check map framing, search, distance, favourites, metadata and PT/EN credits. Explain missing event coverage and link to an official agenda only if verified. Keep forecasts explicitly scoped to Lisbon. Leave unsupported ages and amenities unknown. Selecting an age must hide and count unknowns, even if it leaves no matches.

## Verification and rollout

- Simulate clean runners with 6 committed rows and 10 subsequently published. A timeout followed by 4 eligible rows must retain the 10 across both runs. Exactly 5 passes the volume check. Test a corrupt snapshot, a failed deployment and an unrelated healthy source.
- Test mixed evidence, conflicting claims, repeated merges and withdrawal of permission. Confirm restricted fields cannot appear in public outputs and independently reviewed facts survive a feed refresh.
- Add isolated fixtures for invalid coordinates, duplicate IDs, an unavailable feed and drops on either side of the 50% threshold. For example, 4 of 10 eligible rows must restore the prior 10 even if all candidates still arrive. Test stable IDs across repeated imports.
- Add Playwright checks for Amadora on mobile in PT and EN, including map/list agreement, combined filters, empty results, clearing filters and saved places after reload. Confirm Lisbon and Cascais results and favourites stay unchanged on a fixed snapshot.
- Before release, reconcile published and withheld counts by reason, review every pilot pin, document attribution and refresh ownership, then run `npm run build` and `npx playwright test`. Publish only verified listings. If an issue emerges, restore the last reviewed source snapshot or withdraw the new source and rebuild.
- Record the source assessment and test cases as a reusable checklist. Compare Oeiras, Sintra and Odivelas next on reuse terms, verified family places, reliable coordinates, freshness and maintenance effort. Pick the strongest supported municipality. The order remains open.

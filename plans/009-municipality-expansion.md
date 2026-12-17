# 009 · Municipality expansion, starting with Amadora

P1 · Planned · Unassigned · 17 December 2026 · Independent of 008 and 010

## Resume here

Start with the [Geofabrik Portugal extract](https://download.geofabrik.de/europe/portugal.html). Work locally outside the public repo. Record the snapshot date and a reproducible filter for parks and playgrounds inside a verified Amadora boundary. Count candidates, duplicates, uncertain access and verified destinations. Check parks containing playgrounds and sites along the border. Compare against the [existing assessment](../workstreams/amadora/README.md) for gaps only.

Review OSM attribution and ODbL share-alike obligations for the proposed combined export before integration. Keep source records distinguishable. If reuse remains unresolved, use independently verified and cleared records or defer publication. Revisit the municipal catalogues only for new evidence or changed terms. See the [ads review](../docs/sources.md#advertising-review).

Planning only at `217a499`. Screened 41 articles, 30 play leads and two decimal locations. No commercial municipal feed verified. Overpass timed out. No runtime edits, imports, app tests, outreach or deployment. Obtain approval before contacting publishers or publishing. Keep the pilot free and independent of cloud services.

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

# 002 · Review withheld parks and playgrounds

**P0 · Ready to start** · [Parallel work rules](README.md)

Resolve the 39 non-library records withheld in the [release audit](../docs/audit.md). Start with school access and duplicate pins.

## Ownership and output

Work in `workstreams/place-review/`. Write `decisions.json` with source ID, reason, decision, canonical ID if duplicated, evidence URL, checked date and rationale. Include a short handoff and a Playwright spec in this folder. Leave shared production files to the integration owner.

## Tasks

1. Reconstruct the baseline from the v0.2.0 coverage file. Compare it with the latest [coverage report](../public/data/coverage.json). Record missing or changed IDs separately.
2. Check municipal listings for evidence that families may enter each school site. Separate public hours from pupil-only access.
3. For duplicates compare names, addresses, boundaries and equipment. Preserve distinct play areas inside one park. Flag references from favourites, amenities and comments before proposing an ID change.
4. Choose keep withheld, restore or merge for each case. Document unresolved access and retain the current exclusion.

## Acceptance checks

Account for all 39 original IDs exactly once. Reject self-merges, circular mappings, missing canonical targets and unsupported restorations. Test two distinct play areas with matching names. Recheck that APEDV stays excluded.

## Integration handoff

Review decisions against scripts/audit.mjs and regenerate the catalogue only after approval. Reconcile linked IDs before merging any records.

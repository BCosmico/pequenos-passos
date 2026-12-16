# 005 · Verify age guidance in Lisbon

**P1 · Completed · 16 December 2026** · [Plan index](README.md) · [Handoff](../workstreams/lisbon-ages/HANDOFF.md)

20 checked, no usable Lisbon ranges. Owner chose lenient overlap everywhere. Use [production rules](../src/ages.mjs) over early proposals.

Improve strict age searches for existing Lisbon listings using explicit provider guidance. Keep this sample independent of new indoor candidates.

## Ownership and output

Work in `workstreams/lisbon-ages/`. Write `ages.json` with place ID, activity or equipment, minimum and maximum age with units, inclusivity, restrictions, source URL and checked date. Include a short handoff and a Playwright spec in this folder. Leave shared production files to the integration owner.

## Tasks

1. Sample twenty published Lisbon playgrounds from different neighbourhoods. Record the IDs and selection method.
2. Search municipal and operator material for explicit age limits by play area or equipment. Preserve months where provided. Record missing boundaries as unknown.
3. Compare exact ranges with the current baby, toddler, preschool and school filters. Document boundary cases and propose a conservative mapping for review.
4. Keep evidence scoped to the named equipment. Do not assign a sibling activity or a whole venue the same range without evidence.

## Acceptance checks

Report the number checked and the number with usable ranges. Test overlapping bands, a maximum age with no lower bound, a months-only range, conflicting sources and a family label without ages. School evidence alone must never qualify preschool.

## Integration handoff

Obtain agreement on age-band semantics before changing the importer or filters. Preserve existing Cascais evidence and the hidden-unknown count.

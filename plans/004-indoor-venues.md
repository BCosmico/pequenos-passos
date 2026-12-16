# 004 · Find indoor family venues and classes

**P1 · Completed · 16 December 2026** · [Plan index](README.md) · [Handoff](../workstreams/indoor/HANDOFF.md)

17 candidates assessed and seven rechecked. [Evidence holds](../workstreams/indoor/recheck.md) remain. No new feed activated.

Find year-round indoor options beyond libraries in Lisbon and Cascais. Start with the leads in the [source register](../docs/sources.md).

## Ownership and output

Work in `workstreams/indoor/`. Write `venues.json` with candidate ID, operator, municipality, address, family offer, setting, age evidence, booking conditions, source, reuse status and review date. Include a short handoff and a Playwright spec in this folder. Leave shared production files to the integration owner.

## Tasks

1. Investigate at least twelve candidates across both municipalities. Cover indoor play centres, shopping-centre play areas, museums, children’s theatre and workshops.
2. Check official operator pages for a concrete activity, public access, restrictions and location. Distinguish permanent facilities from dated sessions and recurring classes.
3. Compare candidates with the current catalogue by operator, address and location. Link co-located activities without duplicating the venue.
4. Separate publishable facts from leads awaiting evidence or reuse permission. Keep an evidence link for each positive claim.

## Acceptance checks

Return a shortlist and a reason for each hold. Test a mixed venue with one indoor room, a temporary workshop, a family programme with unknown ages and an event at an indoor venue. No event inherits the venue setting.

## Integration handoff

Agree new categories, stable IDs and source fallback rules before enabling a feed. Keep the library warning and strict age filters intact.

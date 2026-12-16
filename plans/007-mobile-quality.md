# 007 · Check mobile usability and accessibility

**P1 · Completed · 16 December 2026** · [Plan index](README.md) · [Handoff](../workstreams/mobile-quality/HANDOFF.md)

Audit and main fixes shipped. [Deferred items](../workstreams/mobile-quality/findings.md) include text zoom, category state, location feedback and theme announcement.

Identify barriers to finding and saving a suitable outing on a small screen. Work against the current site using deterministic fixtures.

## Ownership and output

Work in `workstreams/mobile-quality/`. Write `findings.md` with reproduction steps, viewport, locale, expected and actual behaviour, severity and proposed fix. Include a short handoff and a Playwright spec in this folder. Leave shared production files to the integration owner.

## Tasks

1. Exercise Portuguese and English at 320, 360 and 412 CSS pixels, with light and dark themes. Check zoom, wrapping and keyboard focus.
2. Find an indoor option, combine all four amenity filters, clear an empty search and switch between events and places. Check active filters remain understandable.
3. Simulate denied location, blocked storage, unavailable weather and failed map tiles. Verify list browsing and directions remain usable.
4. Open a contribution draft, toggle a favourite and check text retention. Intercept external navigation. Never send a message or request real coordinates.

## Acceptance checks

Deliver repeatable Playwright checks and a prioritised report. Include accessible names, keyboard navigation, horizontal overflow and clear recovery from zero results. Keep newly discovered failures reproducible in the isolated suite until fixes land.

## Integration handoff

Hand findings to the UI owner with exact selectors. Promote passing regression tests into the main suite alongside fixes and verify both languages.

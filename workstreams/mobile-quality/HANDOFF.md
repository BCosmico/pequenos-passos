# Handoff · plan 007 mobile quality

- Starting commit: `63a1797` (v0.2.0 + plans). Branch `t3/mobile-sources-ux-tests`. Commit SHA: see `git log -1 -- workstreams/mobile-quality` (one commit, message "Add mobile quality suite and findings (plan 007)").
- Owned files (only these): `workstreams/mobile-quality/{playwright.config.mjs, fixtures.mjs, mobile-quality.spec.mjs, findings.md, HANDOFF.md, .gitignore}`. No shared file touched.
- Sources: none external. The current built site, with route-mocked `data/places.json`, `data/events.json`, IPMA and OSM tiles. Fixtures are synthetic (no real venues or coordinates).
- Run: `npx playwright test --config workstreams/mobile-quality/playwright.config.mjs` (builds, previews on port 4333 under `/pequenos-passos/`). `RAW=1` removes the known-failure markers.

## Results (2026-12-16)
| Command | Result |
| --- | --- |
| `npm ci` | ok (npm audit reports vulnerabilities in the lockfile; not touched) |
| 007 suite | 110 passed (1.6 min): 78 genuine passes + 32 tracked known failures (12 × C-01 matrix, 19 `known` tests, T-01) that fail as expected |
| `npx playwright test` (main) | 18 passed |
| `RAW=1` | all 32 tracked tests fail with the messages quoted in findings.md; each failure reason was inspected |

## Acceptance checks
- PT/EN at 320/360/412, light/dark, zoom/text size, wrapping, focus: covered (matrix + keyboard + zoom tests). Failures: C-01, H-01, Z-01, T-01.
- Indoor option, four amenity filters, empty search, events↔places: covered, pass. Recovery gap: F-01, F-04, F-05.
- Denied location, blocked storage, unavailable weather, failed tiles: covered, browsing and directions pass. Gaps: L-01, L-02, M-01, D-01, D-02.
- Draft, favourite, text retention, intercepted navigation, never sending: covered. Gaps: R-01, R-02, R-03.
- Accessible names, keyboard, overflow, zero-result recovery: covered. Gaps: A-01, A-02, A-03, F-01.

## Decisions needed from the owner
1. Brand teal: darken `--brand` (C-01) or change selected-chip styling?
2. Approve fix order: D-01, R-01/R-02, C-01, H-01, A-01, F-01 first.
3. Should drafts be kept in memory across re-renders (R-01/R-02)? That keeps the no-storage privacy rule.

## Unresolved / not done
Real assistive technology, 400 % browser zoom, the `PUBLIC_CONTACT_EMAIL` mailto path (no contact configured), and the real events feed were not tested. See findings.md.

## Update · fixes landed
See the status table in findings.md. Fixed tests live in `tests/mobile.spec.mjs`; this suite keeps Z-01 and F-04 as `known` failures (80 passed).

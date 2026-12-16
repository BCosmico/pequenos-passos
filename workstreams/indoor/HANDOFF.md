# Handoff · plan 004 indoor venues

- Starting commit `63a1797` (branch `t3/mobile-sources-ux-tests`; plan 007 was committed first as `2868f29`). Commit SHA: `git log -1 -- workstreams/indoor`.
- Owned files: `workstreams/indoor/{venues.json, rules.mjs, indoor.spec.mjs, playwright.config.mjs, HANDOFF.md, .gitignore}`. Nothing in shared paths was edited.
- Evidence method: official operator pages were read on 2026-12-16 by web-fetch sub-agents. Quotes are as reported by them and were not independently re-fetched. Press pages were used only to find leads. **No terms-of-use page was read**, so every reuse status is `terms-not-read`, `restricted-images` or `unknown`.

## Result
17 candidates (Lisboa 12, Cascais 5), all five categories.

| Status | Candidates |
| --- | --- |
| shortlist (operator states indoor; ages numeric) | SandCastle Lisboa (`indoor:sandcastle-lisboa`, drop-in, ages 1–7, 13 € per hour, no booking); Anima Park Cascais (`indoor:anima-park-cascais`, "dois parques infantis indoor", ages 4–14 on the official page; price unknown) |
| listing_only (real family offer, setting or ages unstated, so **never in the Indoor filter**) | Playbowling Cascais (mixed: 7 of 16 activities indoor), Pavilhão do Conhecimento, Oceanário (age bands stated, setting not), Museu da Marioneta (dated workshop 2027-01-31, ages 6+, 10 €), LU.CA (ages non-numeric) |
| hold | Cascais museum workshops (details empty), Hello Park (site HTTP 500, press only), Hide and Sip (no reachable official page), TIL (no verifiable site), Alto do Duque covered playground (cm-lisboa 403), MNHNC (guessed domain failed), Museu da Água (403) |
| no_offer_found | Colombo (kids filters empty; only a dated Father Christmas visit), CascaiShopping (no play area on pages read; two linked pages unread), Gulbenkian (museum pages unread, so not a final negative) |

Unchecked leads: Vasco da Gama, Teatro Armando Cortez, Casa das Histórias, Casa de Santa Maria, Quantum Park and others (see `leadsNotChecked`).

Catalogue comparison (done by address and distinctive name tokens against `public/data/places.json`): Hello Park's press address (Estrada da Serafina, 1070-257) equals the catalogue park `lx-jd-4178` and playground `lx-pi-16`: possible co-location, link do not duplicate. MNHNC and Gulbenkian share an operator with parks `lx-jd-4149`, `lx-jd-4183`. Oceanário and Pavilhão are in the same district as `lx-jd-4224/4227/4243`, different places. Name-only collisions are recorded (Playbowling "Chesol", LU.CA "Camões", etc.).

## Proposal for the integration owner
Categories, ID scheme (`indoor:<slug>`, `#offer`, `@date`), settings (indoor/mixed/unknown, per offer), age rule (a bucket matches if the stated range overlaps the bucket) and fallback rules are in `venues.json › proposal`. Production code is untouched; `rules.mjs` is a standalone reference implementation.

## Tests
`npx playwright test --config workstreams/indoor/playwright.config.mjs`: **20 passed** (no browser). Covers: ≥12 candidates, both municipalities, every category; validator on every record; evidence link and date per positive claim; no guessed coordinates; catalogue overlaps documented; and the acceptance cases: mixed venue (Playbowling), temporary workshop (Marioneta, expiry on 2027-02-01), unknown ages (LU.CA hidden by any age), event at an indoor venue → setting unknown, library warning untouched, and 8 negative validator cases.
Main suite after commit: see the final report (18 passed).

## Decisions needed from the owner
1. Reuse: confirm that own-words facts plus a link are acceptable while terms pages remain unread, or have each operator's terms read first.
2. Commercial venues (SandCastle, Anima Park) as shortlisted per the lead's default; confirm price display ("stated, date checked") is acceptable.
3. Anima Park age conflict: official 4–14 vs press 1+ with a baby area. Ask the operator before widening.
4. Coordinates are required for the map and none are recorded. Which source (official map link or hand-checked OSM/ODbL)?
5. A "covered" (roofed, open-sided) setting value is needed if the Alto do Duque playground is confirmed.
6. Cascais agenda items seen (Conto Contigo, Contos à Solta para Bebés) are events: they belong to plan 006.

See [recheck.md](recheck.md) for the later operator review. The original shortlist is retained as a snapshot.

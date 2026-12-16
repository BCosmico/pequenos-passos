# Handoff · plan 006 Cascais events

- Starting commit `63a1797`; plans 007 (`2868f29`) and 004 (`1ec573a`) were committed first on `t3/mobile-sources-ux-tests`. Commit SHA: `git log -1 -- workstreams/cascais-events`.
- Owned files: `workstreams/cascais-events/{sources.json, normalise.mjs, cascais.spec.mjs, playwright.config.mjs, HANDOFF.md, .gitignore}`. No shared file edited. `normalise.mjs` and the spec import (read-only) `scripts/audit.mjs` so that the volume rule under test is the production one.

## Outcome: no feed qualifies, no importer activated
Assessed 2026-12-16 (Europe/Lisbon), by a web-fetch sub-agent; nobody was contacted.

| Source | Decision | Why |
| --- | --- | --- |
| Agenda Cascais 360º (360.cascais.pt) | unsuitable | HTML only; no ICS/RSS/JSON found. Municipal portal terms (section 8) reportedly forbid automated extraction, crawling and scraping and caching, with no open licence and no attribution rule. Dates are single days or ranges; no cancellation marker seen. |
| Cascais Cultura (cultura.cascais.pt) | unsuitable | Same publisher, no licence, no feed. |
| dados.gov.pt catalogue | unsuitable | Searches "cascais agenda" and "cascais eventos" returned 0 datasets. Only two queries were run. |
| Visit Cascais events | hold | events URL 404; robots.txt allows all but is not a licence; terms unread. |

robots.txt is 404 on the three municipal hosts; absence is not permission. **Caveat:** the terms text reached us partly as a summary, so the owner should read section 8 of https://www.cascais.pt/termos-e-condicoes-do-portal-mycascais directly. It is titled for the MyCascais portal; applicability to 360.cascais.pt is assumed, not confirmed.

## Deliverables
- `sources.json`: source ID, publisher, URL, licence, access method, pagination, occurrence semantics, cancellation signal, assessment date, decision, reason, reuse evidence, unresolved items, plus an activation checklist.
- `normalise.mjs`: standalone, tested on synthetic fixtures. Source-prefixed IDs (`cs-ev-`), dates by actual occurrence in Europe/Lisbon (never expanding a range), explicit family audience only (baby adds `baby`), `setting: 'unknown'` always, cancellation reporting, per-source `combine()` with the production `selectEvents`, cross-matching with Agenda LX (`duplicates` dropped from the Cascais side; `uncertain` kept for review) and `assertReusable()` which refuses any source not cleared in sources.json.

## Tests
`npx playwright test --config workstreams/cascais-events/playwright.config.mjs`: **29 passed** (no browser, no network). Acceptance checks, one by one: missing pages (previous events kept per source) ✔; duplicate occurrences and duplicate pages ✔; cancellation of event, of one occurrence, and "cancellation on any page wins" ✔; daylight-saving (2026-03-29 and 2026-10-25, repeated hour, summer UTC evening rolls to next Lisbon day) ✔; weekend-spanning event without a weekend session ✔ (not matched; range-only events flagged `occurrencesKnown: false` and judged by start); 49% volume drop rejected and exactly 50% accepted ✔ (also against `checkVolume`); failed Cascais feed leaves Lisbon intact and the reverse ✔; Agenda LX duplicate vs uncertain ✔; activation guard ✔.

## Observations for the importer owner
- `selectEvents` discards all fresh pages of a source when any single page fails (`!pagesFailed`) and keeps the previous snapshot. Safe, but a flaky page freezes updates. Not changed.
- Existing app logic judges a range-only event by `start` only; the normaliser keeps that and flags it.
- The app's municipality select is built from places and events, so a Cascais event feed would appear in it automatically; check the Events tab's zero-result message for Cascais (finding F-05 in 007).

## Decisions needed from the owner
1. Read the terms directly and decide whether to ask Câmara Municipal de Cascais for an export or written licence (not done; no one was contacted).
2. Search dados.gov.pt and data.cascais.pt with further terms; locate Visit Cascais' current events page and read its terms.
3. Cascais agenda items noticed (Conto Contigo, Contos à Solta para Bebés) can be shown as link-outs only; they must not be imported.

# Handoff · plan 006 Cascais events (research v2)

Branch `research/cascais-events-v2` (from `t3/mobile-sources-ux-tests`). Commit SHA: `git log -1 -- workstreams/cascais-events`. Assessed 2026-12-16 (Europe/Lisbon). Nobody was contacted, no form submitted, no account created, no access restriction bypassed.

Owned files: `workstreams/cascais-events/{sources.json, normalise.mjs, cascais.spec.mjs, playwright.config.mjs, permission-request.md, HANDOFF.md, .gitignore}`. `scripts/import.mjs` is untouched.

## Verdict: no lawful route exists TODAY for Cascais family events. The route is permission.

| Source | Verdict | Key evidence |
| --- | --- | --- |
| Agenda Cascais 360º (360.cascais.pt) | **forbidden** | Terms read directly (not a summary). 8.2: "Fica igualmente vedada qualquer extração, ou tentativa de extração de informação, por meios automáticos (incluindo [...] crawling ou scrapping e [...] software spider)". 8.1 also bans caching and republishing "salvo [...] consentimento prévio e expresso do Município". Section 1 names 360.cascais.pt and agenda.cascais.pt as part of "o Portal", so the first pass's open caveat is closed. |
| cultura.cascais.pt incl. municipal libraries | **forbidden** | 8.1 covers "todos os [...] subdomínios e domínios". Library story hours are published only in the 360 agenda. |
| Municipal open data (dadosabertos.cascais.pt, dados.gov.pt org) | **no feed** | 55 datasets on dados.gov.pt (58 on the portal), all CC BY (one CC0), refreshed 2026-12-15, but zero events: searches cascais agenda/eventos/espetáculos/biblioteca/museu return 0. Useful for places (see below). |
| GEPAC "Eventos do Portal da Cultura" (national JSON API) | **usable with attribution**, one condition | Dataset on dados.gov.pt, licence cc-by, resource updated daily. 79 events, explicit audience field. Cascais: 2 events, both "Adultos" (Fundação D. Luís I exhibitions), so **0 Cascais family events today**. Condition: robots.txt has `Disallow: /umbraco/`, which covers the endpoint; get written confirmation first (permission-request.md no. 3). |
| Teatro Gil Vicente | **needs permission** | schema.org TheaterEvent JSON-LD on /programacao, robots allow `/`. No terms or licence found, and no audience field, so the "explicit audience only" rule drops every show (a children's show on 19-20 Dec exists). |
| Visit Cascais (/en/events) | **needs permission** | Real events URL found (the old one was a 404). Terms: use or reproduction of content "is subject to prior approval by Visit Cascais". Only 7 tourist events, no family content. |
| Fundação D. Luís I / Bairro dos Museus | **needs permission** | Highest-value family content outside the municipal portal; no feed, no terms found, /wp-json/ 403 (not bypassed). |
| Mirita Casimiro, TEC | **no feed** | Only listed in the forbidden 360 agenda. |
| Juntas de freguesia | **no feed** | São Domingos de Rana RSS is news only (5 items June-Sept). Others: no feed found; one host unreachable. |

Quotes, robots lines and URLs per source are in `sources.json`. Disclosed in it: two single requests went to robots-disallowed API paths (`dadosabertos.cascais.pt/api/...` once to list datasets, `culturaportugal.gov.pt/umbraco/...` once to read the data resource named in a CC BY dataset record). Neither is automated here.

## Recommended route
1. **Send `permission-request.md` no. 1 (Município) and no. 2 (Fundação D. Luís I) now.** Best outcome: the Município publishes its agenda as a CC BY dataset on dados.gov.pt, which fits the importer exactly as the playgrounds dataset does. Second best: an iCal/JSON export or written consent.
2. Send no. 3 (GEPAC) and no. 4 (Teatro Gil Vicente); both are quick. Ask the theatre to add `audience`/`typicalAgeRange` and fix the `+00:00` suffix.
3. Meanwhile, hand-curated link-outs ("ver agenda de Cascais" to https://360.cascais.pt/en/agenda/children) are not extraction. No data is copied.
4. Separately (places workstream): the CC BY layer "Equipamentos Culturais" (geocascais-equipamentocultural on dados.gov.pt) can add museums, libraries and theatres as venues with attribution.

## What was built (all synthetic fixtures, not connected to the importer)
`normalise.mjs` adds, on top of the v1 normaliser:
- `adaptGepac(item, { municipalities })`: only listed municipalities (default Cascais), explicit "Família"/"Crianças" audience, skips permanent, undated and school-only; ID derived from the URL slug (`cs-ev-gepac-...`); date part only (the time is a template artefact); never expands a range; https upgrade for the same host only.
- `adaptJsonLdEvent(node)`: schema.org Event nodes; audience only from `audience.audienceType` or a child `typicalAgeRange` (max age 12); honours EventCancelled / EventPostponed; Lisbon day from the instant.
- `importFrom(adapter, items, source, opts)`: adapter skips and normaliser skips are counted together.
- `combineMany({ lisbon, others })`: each source judged alone by the production `selectEvents` (all pages ok and at least 50% of previous volume, else previous kept); Lisbon wins duplicates; duplicates between Cascais sources dropped once; uncertain matches listed for review.
- Guard `assertReusable` unchanged: every source in `sources.json` currently throws, so nothing can be activated by accident.

## Integration proposal (for the integration owner; not done here)
Only after `reuse.automatedAllowed` is true for a source:
1. In `scripts/import.mjs` add the source next to Agenda LX: fetch, `importFrom(adapter, items, source)`, then pass `{ events, previous, pagesOk, pagesFailed }` per source into `combineMany`, mirroring `selectEvents` use for Lisbon. Keep `public/data/events.json` ids prefixed (`lx-ev-`, `cs-ev-`).
2. Add `coverage.json` entries per source (`cascaisCal`, `gepacEvents`) with `ok`, counts and the attribution text.
3. Show the attribution on each event ("GEPAC, Portal da Cultura (CC BY)" or whatever the written consent specifies).
4. Review the municipality select and the Events tab zero-result message for Cascais (finding F-05, plan 007). A Cascais source yielding few events will show an almost empty tab, so keep a "see Cascais agenda" link-out beside it.
5. Add a Playwright test for the Cascais filter and the 50% fallback with real `public/data` fixtures.

## Tests
`npx playwright test --config workstreams/cascais-events/playwright.config.mjs` (no browser, no network): **43 passed** (v1: 29; new: sources assessment, quote presence, permission file without personal data, GEPAC adapter, JSON-LD adapter, multi-source health and dedupe).

## Open questions for the owner
- Does the owner want the permission emails sent, and from which identity? (placeholders `[NOME]`, `[URL DO SITE]`, `[CONTACTO DE RESPOSTA]`)
- Verify the Fundação D. Luís I contact (the bookings address `envolvete@fdl.pt` came from a web search, not the site) and the GEPAC contact.
- ViralAgenda (third-party aggregator listing Fundação events) was not assessed; it is not an official publisher and its terms are unread.
- Cascais Ambiente and Carcavelos e Parede sites did not respond from here; not assessed.

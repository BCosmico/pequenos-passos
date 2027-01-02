# 018 · Venues and more event sources

P2 · Completed · 2 January 2027 · v0.11.0

## Resume here

Completed. **v0.11.0 went live on 2 January 2027** (GitHub Actions run 53330079035). On Actions every event source read: CCB 39 records, Serralves 22, Museu do Oriente 2, Casa da Música 19, Viral Agenda 243, Agenda LX 29, Agenda Porto 20, Lisbon Metropolitan Area 44 and all 28 council feeds; 308 events. Follow-up: check Serralves and Museu do Oriente in April 2027.

Local import, 2 January 2027: 309 events in 63 municipalities. Casa da Música 4, CCB 8, Museu do Oriente 2, Serralves 2. Viral Agenda still refused this PC (`fetch failed`), so 224 events came from the last good run; it read from Actions on v0.10.0. Not retried. Full suite: 507 passed, 2 skipped (one earlier run had a Playwright worker crash in `forecast.spec.mjs` that did not repeat).

| Candidate | Outcome |
| --- | --- |
| CCB | Live: events API, category Famílias (39 sessions, 13 titles, 8 within 90 days). Many are also tagged for schools, so some weekday dates may be school sessions. One talk for educators comes with the category. |
| Serralves | Live: activity cards whose title names families or children, only at Serralves spaces. |
| Museu do Oriente (Fundação Oriente) | Live: family workshop cards; no year or page per event, so the year is inferred and the link is the listing. |
| Casa da Música | Live, `commercialUse: "no"`: filters "até 6 anos", "+6 anos" and "Música para Famílias". Ad-enabled builds drop its events. Only the first page of each filter is read. |
| Teatro Gil Vicente | Not added: 2 sessions, no stated audience. |
| Pavilhão do Conhecimento | Not added: no dated events readable on the programme page. |
| Jardim Zoológico | Not added: the agenda lists adult training only. `robots.txt` also sets `ai-input=no`. |
| Exploratório | Not added: no dated events readable by a plain request (Wix page). |
| Portugal dos Pequenitos (`agenda.fbb.pt`) | Not added: its page lists no events; the foundation's agenda has no child events. |
| Ohana Eco Park, Teatro Para Bebés | Not added: no dated events. |
| Oeiras | Not added: the site answers a first request with a cookie check (DiamWall). The client keeps no cookies and does not pass such checks. |
| Councils with iCal or an event API | Not added: 10 event APIs read, 18 upcoming events, none for children. |

A source with under five child events a quarter should be dropped. Serralves and Museu do Oriente show two each now: check them in April 2027.

## Goal

More events from the people who organise them, which carry less risk than aggregators.

## Candidates, in order

Checked only by screening on 2 January 2027. Read terms and `robots.txt` before writing each adapter. A source with no dated events readable by a plain request is recorded as such and skipped.

| Source | Place | Note |
| --- | --- | --- |
| Serralves `https://www.serralves.pt/agenda-serralves/` | Porto | structured data |
| Teatro Gil Vicente `https://www.teatrogilvicente.pt/programacao` | Cascais | structured data; states no audience, so most events will not qualify |
| CCB `https://www.ccb.pt/eventos/` | Lisboa | API and iCal; few family sessions |
| Pavilhão do Conhecimento, Jardim Zoológico, Fundação Oriente | Lisboa | pages |
| Exploratório, Portugal dos Pequenitos `https://agenda.fbb.pt/` | Coimbra | pages |
| Ohana Eco Park | Cascais | no dated events seen yet |
| Teatro Para Bebés `https://teatroparabebes.com/` | touring | no dates or places seen yet |
| Casa da Música `https://casadamusica.com/agenda/` | Porto | non-commercial only, see below |
| Oeiras `https://www.oeiras.pt/eventos-1-` | Oeiras | plain request works; `/agenda` lists nothing |
| Councils with iCal (11) or an event API (10) | various | counts unconfirmed, see [municipalities.json](../workstreams/event-sources/municipalities.json) |

Before enabling a non-commercial source, make ad-enabled builds drop its events (mid tier, `scripts/`, with a test): ads are off today but the Cloudflare build can turn them on.

Not in this plan: sites that need a browser (Coimbra Agenda, Visit Portugal, Museus e Monumentos). The importer has none. Do not use: the list in [event sources](../workstreams/event-sources/README.md#do-not-use).

## Acceptance

Each adapter is either live with its count in `coverage.json` or recorded here with the reason. Full suite passes. Minor version bump. The owner approves before any push.

## Risks and cost

Parsers for single sites break more often than they add events: drop a source that yields under five child events a quarter. Zero spend.

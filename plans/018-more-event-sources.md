# 018 · Venues and more event sources

P2 · Planned · unassigned · 2 January 2027 · after [017](017-events-nationwide.md)

## Resume here

Waits for plan 017's adapter framework. Nothing is implemented. Follow 017's rules, contract and done checks. One adapter per source, each its own small slice with a fixture and a test.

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

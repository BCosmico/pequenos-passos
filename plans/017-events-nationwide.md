# 017 · Events across all of Portugal

P1 · Built, not published · 2 January 2027 · v0.10.0

## Resume here

All slices, including S10 (added by the owner on 2 January: council places were stuck at the previous release's rows), are done on branch `dev-team/events-nationwide-a6f3` (worktree `C:/Users/bcosm/.t3/worktrees/baby-app/dev-team-events-nationwide-a6f3`). **Next: publish.** The owner authorised publishing after verification; the coordinator thread does the push and tag. Every push to `main` deploys. The project root still holds the same planning files uncommitted (they are the branch's first commit): check they match and restore them before merging. Do not drop the stashes.

After the push: tag `v0.10.0`, check the live site and record each source's result from GitHub Actions here (reachability from Actions is untested). The seven council feeds should show `keptFrom: "committed"` with the local import's date.

**Open: Viral Agenda.** After several full imports that day, the last two (about 16:49 and 16:50 Lisbon time) and one single `robots.txt` request could not open a connection to `www.viralagenda.com` (connect timeout). It may be an outage or a block of this PC. The committed data keeps the 226 Viral events from the last good run, marked `ok: false`. Do not retry in a loop or work around it. Check its line in `coverage.json` after publishing; if it is a lasting block, set `enabled: false`.

S10 verified on 2 January: 500 tests passed and 2 skipped; a real local import dated all seven council feeds that day; a simulation starting from the live v0.9.1 files with those seven unreachable kept the committed rows (734 places).

Verified on 2 January: full Playwright suite; a real local import (295 events, 63 municipalities, about 140 KB, all 32 sources ok); 30 random events compared with their own pages (title, date, municipality and child relevance matched).

Choices made while building, open to the owner:
- Duplicates within one source also need the same venue, so two libraries' story hours both stay.
- A date range from Viral or Agenda Porto is listed as every day in it and shown as "first – last". Some sessions may only be on some of those days.
- Viral's own dates are kept even when odd (one Christmas house runs to December 2027).
- Council feeds lose their date filters; they return the same items without them.
- Area names come from CAOP2025 (CC BY), credited on the credits page.
- Events appear on cards with their source name; on the same day, one-off events come first.

## S10 · Council places

When a place feed fails or drops, `runPipeline` keeps whichever is newer by `lastGood.at`: the previous release's rows or the committed rows. Committed rows pass `auditFeed` and the register check, and are refused when empty or under half of the previous rows. When they win, the release records their `lastGood`. Catalogue sources are unchanged.

## Goal

Parents anywhere in Portugal see upcoming events for babies and children, choose their district or municipality, and every event links to where it came from.

## Owner decisions (2 January 2027)

- **Scraping rule:** a site may be read if it does not expressly prohibit it. No permission requests and no contact.
- **Events first.** Places stay in the four current municipalities ([plan 019](019-places-nationwide.md)).
- **Include Viral Agenda**, knowing it is their commercial database (they sell an API) and they could object. Facts and a link only, with an off switch.
- Blueticket is dropped. Single venues are wanted ([plan 018](018-more-event-sources.md)).

## Design (fixed, do not reopen)

**Rules for every source.** Listed in `data/event-sources.json` with `{key, name, enabled, priority, urls, termsUrl, checked, commercialUse: "ok"|"no"|"unknown", credit}`. Only `enabled: true` sources are read. `commercialUse: "no"` stays disabled in this plan. The client is `pequenos-passos-importer`. Read `robots.txt` once per host and obey `User-agent: *` including `*` and `$`; a fetch error other than 404 means do not read. Never retry or work around 403, 429 or a queue. At most 1 request a second per host and 150 requests a run, not counting Agenda LX. Store facts only: title, dates, venue, municipality, price, age wording and link. No descriptions or images. Test fixtures are trimmed to those facts, with invented text in place of descriptions.

**Adapter contract.** `scripts/events/sources/<key>.mjs`:

```js
export default async function load({ fetchText, today, source }) {
  return [/* Raw */];
}
// Raw = { sourceId, title, url, venue: string|null, municipality: string,
//         dates: ['YYYY-MM-DD'], price: string|null,
//         categories: string[], familySection: boolean, ageText: string|null }
```

An adapter only reads and parses. It throws if the page no longer has the expected structure: zero records from a non-empty page is an error. `fetchText` enforces the rules above.

**Published event** (`public/data/events.json`): `id, source, title, url, venue, municipality, district, dates, start, end, price, ages, ageNote?, setting: "unknown", credit`. Agenda LX IDs stay `lx-ev-<id>` because saved favourites use them. Others are `<key>-ev-<sourceId>`.

**Relevance** (`scripts/events/kids.mjs`). An event is published only with positive evidence: the source's children or family section or category, or a title that says so (bebé, criança, infantil, em família, para famílias, pais e filhos, an age range). A description alone is not evidence. Drop titles marked for adults or seniors (M/16, M/18, adultos, seniores). An event whose municipality is not in `data/areas.json` is dropped and counted.

**Ages.** Only from explicit wording: "dos 3 aos 6 anos", "6-36 meses", "para bebés", and "M/N" or "maiores de N" (a minimum with no maximum) on an event that is already relevant. Convert with `bandsFor` in `src/ages.mjs`. Keep the wording in `ageNote: {source: "text", text}` and show it on the card. Nothing stated means unknown.

**Duplicates.** Same normalised title and municipality with a date in common: keep the lowest `priority` number. Venue 1, Agenda LX and Agenda Porto 2, council 3, AML 4, Viral Agenda 5.

**Dates and size.** Europe/Lisbon. Keep only dates from today to today + 90 days; drop events with none left. `events.json` stays under 500 KB uncompressed; if not, shorten the horizon to 60 days and record it.

**Failure.** Each source advances or falls back on its own. It falls back on error, or when it returns fewer than half of its previous records that are still in the future (past events never count, so a quiet month cannot freeze a source). The fallback is the newer of the last release's rows and the committed rows, by a per-source `fetchedAt` kept in `coverage.json` under `sources.events.bySource`. This lets a local import repair a source GitHub Actions cannot reach. The whole-list check in `selectEvents` uses the same still-future baseline.

**Areas.** `data/areas.json`: all 308 municipalities as `{name, district, prep}`, where `district` is one of the 18 mainland districts, `Açores` or `Madeira`, and `prep` is `em`, `no` or `na` (default `em`). Built from an official open list (DGT CAOP or INE) with its source and licence recorded in `docs/sources.md`.

**Interface.** The area select lists only areas with places or events, grouped by district, with "Todo o distrito de X" (value `d:X`) and "Todo o país" as default. The choice is remembered in `localStorage` (try/catch) and the privacy page says so. The event strip shows at most 20 cards; the full list shows 40 and "Ver mais". Event cards name the municipality. An area with no places says so instead of showing an empty list. The Lisbon rain banner is hidden when the chosen area is outside the four current municipalities. Every string in PT and EN.

## Sources in this plan

| Key | Read | Parse | Municipality |
| --- | --- | --- | --- |
| `lx` | `https://www.agendalx.pt/wp-json/agendalx/v1/events?per_page=50&page=N` until empty | `target_audience` criancas, familias, bebes; `occurences`; `venue`; `price_cat` | Lisboa |
| `viral` | `https://www.viralagenda.com/pt/<district>/kids`, one per district | `li.viral-item`: `data-date-start`, `data-url`, link `title`, `.viral-event-place` | `a.node-name` href `/pt/<district>/<municipality>`. Only the first 20 per page: `?page=2` answers 403, do not use it |
| `wiremaze` | RSS of each council with `platform` wiremaze and `rss` in [municipalities.json](../workstreams/event-sources/municipalities.json) (28), after reading its terms | `item`: `title`, `link`, `pubDate` (the event date), `category` ("Atividades para Crianças") | the council |
| `aml` | `https://www.aml.pt/agenda/?ano=Y&mes=MM&eventos[]=infantil`, this month and the next 3 | day headers `anchor-day-N`, cards with title link, categories and `a.data-mun` | `a.data-mun` |
| `porto` | `https://www.agenda-porto.pt/seccao/familias/` | cards with relative links `evento/DDMM-slug/` (resolve against the site root), venue link `local/...` | Porto. Detail pages are at `/evento/DDMM-slug/`; `wp-json` answers 403 |

Cascais council sites are prohibited and stay off. Structures were checked on 2 January 2027; recheck before writing each parser.

## Execution slices

Frugal routing (owner asked for a lean team). Escalate one tier only after a real failure.

| Slice | Tier | After | Files (one writer each) | Done check |
| --- | --- | --- | --- | --- |
| S1 Foundation: `fetchText` with robots and limits, orchestrator, register, `lx` adapter, per-source fallback, duplicates, horizon, wiring | mid or manager | — | `scripts/events/index.mjs`, `lib.mjs`, `sources/lx.mjs`, `data/event-sources.json`, `scripts/import.mjs`, `scripts/pipeline.mjs`, `scripts/audit.mjs`, `tests/events-pipeline.spec.mjs`, affected existing tests | `npx playwright test tests/events-pipeline.spec.mjs tests/pipeline.spec.mjs tests/recovery.spec.mjs tests/plan009-verify.spec.mjs` |
| S2 Areas list | free | — | `data/areas.json`, `tests/areas.spec.mjs` | 308 unique names, 20 groups, every municipality in places, events and municipalities.json present |
| S3 Relevance and ages, as in Design | small | — | `scripts/events/kids.mjs`, `tests/events-kids.spec.mjs` | cases for each rule, including "M/16" dropped, "Cinema" with no evidence dropped, "6-36 meses" → baby and toddler |
| S4 Viral adapter | small | S1 | `sources/viral.mjs`, fixture, test | fixture test passes; live run lists districts read and records; no URL with `page=` |
| S5 Wiremaze adapter and terms review | small | S1 | `sources/wiremaze.mjs`, fixture, test, `workstreams/event-sources/wiremaze-terms.md` | each council has terms checked for `robôs`, `scrap`, `crawl`, `bots`, `scripts`, `sistema automatizado`, `ferramentas automáticas` and commercial use; doubtful ones disabled |
| S6 AML adapter | small | S1 | `sources/aml.mjs`, fixture, test | fixture test; live count recorded |
| S7 Agenda Porto adapter | small | S1 | `sources/porto.mjs`, fixture, test | fixture test; live count recorded |
| S8 Interface | mid | S1, S2 | `src/pages/index.astro`, credits and privacy pages, `tests/events-areas.spec.mjs`, `tests/filters.spec.mjs` | area, district, remember choice, strip cap, empty states, age wording, PT and EN, 360 px |
| S10 Council places stop being stuck | manager | S9 | `scripts/pipeline.mjs`, `scripts/import.mjs`, `tests/pipeline.spec.mjs`, `public/data/`, docs | newer committed rows win, newer release wins, under half never wins; real local import dates all seven feeds today; full suite |
| S9 Integration and release | manager | all | `public/data/`, `README.md`, `docs/`, `AGENTS.md`, `plans/`, `package*.json` | real import run; 30 random events checked by hand for child relevance and correct date and area; full suite via `python C:/Users/bcosm/.agents/tools/heavy.py -- npx playwright test` |

S2 and S3 can run beside S1. S4–S7 are parallel. S1 registers each adapter key up front so later slices only add their file; register entries for councils come from S5 and are added by the manager.

## Acceptance

- Every enabled source in `coverage.json` has a count, a date and an error when it failed.
- Events outside the four current municipalities appear and can be filtered by district and municipality.
- No event without evidence that it is for children or families; unknown ages never match an age filter.
- No descriptions or images stored. No disallowed URL requested.
- `events.json` under 500 KB. Full test suite passes.
- After the owner approves the push: v0.10.0 tagged, live site checked, and each source's result from GitHub Actions recorded here (reachability from Actions is untested).

## Risks and recovery

- **Legal:** absence of a ban is not permission; EU database rights apply, most of all to Viral Agenda. Off switch: `enabled: false`, then import and release.
- **Coverage:** Viral gives only the first 20 per district (about two weeks in busy ones). Outside Lisbon and Porto many municipalities will have few or no events. Say so rather than fill gaps.
- **Fragile parsers:** a changed page makes that source fall back and shows in `coverage.json`.
- **Rollback:** revert the release commit and push, with approval.

Zero spend throughout.

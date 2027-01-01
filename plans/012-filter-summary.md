# 012 · Filter summary and events strip

P1 · Implemented, not published · 1 January 2027

## Resume here

Slices S1–S4 are complete on local branch `t3/plano-012-resumo-de-filtros-dev-team`, prepared as v0.5.0. Nothing is pushed, tagged or deployed. Next action: the owner decides whether to publish. To publish, check that `main` has not moved, merge, push, tag `v0.5.0` and verify the live site.

Baseline: v0.4.0 at `c5924c9`. Releasing needs the owner's approval, because every push to `main` deploys.

## Result

- **Checks** — build and the full Playwright suite pass (286 tests). In Portuguese the first event starts at 218 px with filters closed, at 360 and 412 px.
- **Review** — an independent reviewer found seven issues. Six were fixed with regression tests or stricter assertions: clock-change dates, an unreachable date filter, damaged saved ages, a retry that broke loaded data, late callbacks, and repeated announcements. A second pass on the fixes found four rarer retry and focus cases. These are fixed with regression tests, without a third review.
- **Kept as is** — with Saved on and no favourites, "Ver todas as idades" is not offered, because clearing ages cannot produce a result.
- **Choices made while building** — the full events list is titled "Próximos eventos"; "Ver todos" shows a count only for confirmed events; a search hides the no-events line for an area; "Limpar" also turns off saved and near me.
- **Not checked** — a real phone and screen reader speech.

Build the prototype to compare against: `node workstreams/filter-summary/build-prototype.cjs <output path outside the repo>`. It is a reference for layout and wording. Where it differs from this plan, follow the plan.

## Goal

User feedback: the filters take too much space and should be hideable, and "Locais / Eventos" is confusing. On a Pixel 7 the first result starts at 608 px of 839. Replace the filter panel with a one-line summary that opens on demand, and replace the two tabs with one page: events first as a short strip, then places.

## Decisions

1. **Page order** — header, summary sentence, weather or partial-coverage banner, events, places. There is no place/event mode.
2. **Summary sentence** — always visible, for example "Para **todas as idades** em **qualquer zona**, **interior ou exterior**". EN: "For **all ages**, **anywhere**, **indoor or outdoor**". Age, area and setting are buttons that open the panel at their group and move focus there. Type, near me and amenities are added only when active. A search term shows in the search field, not in the sentence.
3. **Panel** — closed on load and not remembered. Order: setting, age, area, type, near me, amenities. Results update live. The footer has "Limpar" and "Ver N sítios", which closes the panel and moves focus to the status line.
4. **Setting** — two buttons, Interior and Exterior, at most one active. None active means both. There is no "Todos" button. `state.indoor` becomes `state.setting: '' | 'indoor' | 'outdoor'`.
5. **Area and type stay native selects.** The prototype uses buttons, but the municipality list will grow and selects keep the panel short.
6. **Several ages** — keep today's rule: a place must match every selected age (`ageOk`). The prototype shows places matching any of them, which is wrong. Join ages with "e" / "and" in the sentence.
7. **Events strip** — "Esta semana" shows events with a date in the next seven days, today included, Europe/Lisbon. If there are none but later ones exist, title it "Próximos eventos" and show those. "Ver todos (N)" expands a vertical list of every upcoming event with the existing date filter (`#when`), so today's date filtering is not lost. Search, area and saved apply to events as well as places.
8. **Unconfirmed events** — with an age or setting selected, apply the evidence rule to each event. Matching events stay in the strip. The rest collapse into one line, for example "5 eventos esta semana sem idade ou ambiente confirmado · Ver". "Ver" reveals them, each labelled with what is unconfirmed. Name only facts that are actually missing. Events with a documented mismatch are never revealed.
9. **No events for an area** — keep the Cascais agenda link and the Amadora partial message, as one line in the events position. Omit the events section when no event matches a search.
10. **Zero places with an age selected** — show the count of places without a confirmed age and a "Ver todas as idades" button, as well as "Limpar filtros". Interior plus any age gives zero today, because all 15 libraries have unknown ages.
11. **Header** — search and saved become 44 px icon buttons beside theme and language. Search opens a row under the header with `#q`; closing it clears the term. The saved button shows its pressed state and filters both sections. Move the version to the footer. The title may wrap to two lines at 320 px.
12. **Map** — the map button sits beside the "Sítios" heading and the map opens below it.
13. **Weather** — keep the current rules. The rain button sets Interior and the heat button sets shade. Hide a banner once its filter is active.
14. **Cards** — keep the current full place card. The compact card in the prototype was for illustration and is out of scope.

## Frozen selectors

Tests and markup share these. Keep: `#q`, `#muni`, `#kind`, `#when`, `#near`, `#indoor`, `#favs`, `#toggle-map`, `#map`, `#amenities`, `#active-count`, `#clear`, `#status`, `#list`, `#more`, `#rain-btn`, `#heat-btn`, `#retry`, `[data-age]`, `[data-amenity]`.

Add: `#filters-toggle`, `#filters-panel`, `#filters-reset` and `#filters-done` in the panel footer, `#outdoor`, `[data-open-filter=age|muni|setting]`, `#search-toggle`, `#events`, `#events-strip`, `#events-all`, `#events-list`, `#events-unconfirmed`, `#show-unconfirmed`, `#any-age`.

Remove: `[data-tab]`, `state.tab`, `state.indoor`.

`#status` stays the only live region for results and counts places. `#list` holds places only.

## Execution slices

| ID | Goal | Files | Depends on | Tier | Done check |
| --- | --- | --- | --- | --- | --- |
| S1 | Build the page described above in PT and EN | `src/pages/index.astro` | — | mid | `npm run build` passes and each decision is checked in the running page at 360 and 412 px |
| S2 | Adapt browser tests to the new selectors and add the cases under Tests | `tests/*.spec.mjs`, new `tests/filters.spec.mjs`, `tests/fixtures/` helper | selector list; final run needs S1 | mid | Changed specs pass against S1, and no data rule assertion is weakened |
| S3 | Independent review of data rules, accessibility and test coverage | read-only | S1, S2 | mid, separate from the author | Findings with reproduction, or none |
| S4 | Fix findings, integrate, update docs, run the full suite | docs, plans, version files | S3 | planner | All acceptance checks below |

S1 and S2 can start in parallel. `index.astro` has one writer at a time: keep S1 whole, because markup, state and styles share one file.

Context for S1: `src/pages/index.astro` and the prototype template. Context for S2: this plan, `tests/app.spec.mjs`, `mobile.spec.mjs`, `amadora.spec.mjs`, `plan009-verify.spec.mjs`, `ages.spec.mjs`, `places-integration.spec.mjs`, `community.spec.mjs`.

## Tests

Keep every existing data rule assertion. Where a test used the events tab, assert the same behaviour in the events section. Add:

- the panel is closed on load, opens from the toggle and from each sentence button, and returns focus sensibly;
- the sentence matches the active filters in PT and EN, and after a reload with saved ages;
- Interior and Exterior exclude each other, and pressing the active one clears it;
- an age or setting hides unconfirmed events, counts them and reveals them labelled; a fixture event with confirmed age and setting stays in the strip; a documented mismatch is never revealed;
- this week, upcoming fallback, all events with the date filter, no events for an area and a failed events file;
- zero places with an age offers "Ver todas as idades";
- search and saved filter both sections;
- no horizontal page scroll at 320, 360 and 412 px, and 44 px targets for the new controls;
- with filters closed and no banner, the first event starts above 260 px on a 412 px wide screen.

## Acceptance

- [x] Decisions 1–14 hold in PT and EN, light and dark.
- [x] Keyboard and screen reader: panel state exposed with `aria-expanded`, focus never lost or hidden under the sticky header, strip reachable by keyboard.
- [x] Build and the full Playwright suite pass on the integrated branch.
- [x] Independent review findings are resolved or recorded.
- [x] `README.md`, `AGENTS.md`, `docs/architecture.md` and this plan describe the new page.
- [x] Version 0.5.0 prepared.
- [ ] Push, tag and deploy after the owner approves.

## Constraints, cost and recovery

Zero spend, no new dependencies, no tracking, relative paths, existing `localStorage` keys unchanged. Importer, catalogue and data files are out of scope. To undo a release, revert the release commit and publish it as a new patch version.

## Gotchas

- Rapid taps on mobile buttons can trigger double-tap zoom. Use `touch-action: manipulation` on buttons.
- Full Playwright runs are heavy on this shared PC. Prefix them with `python C:/Users/bcosm/.agents/tools/heavy.py --` and use a free preview port.
- `plan009-verify.spec.mjs` drives the filters too, not only pipeline code.

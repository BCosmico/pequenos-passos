# 007 · Mobile usability and accessibility — findings

Checked 2026-12-16 (Europe/Lisbon) against `63a1797` (v0.2.0). Spec: `mobile-quality.spec.mjs`; fixtures: `fixtures.mjs`. All data, weather and tiles are route-mocked; external navigation is intercepted; geolocation, clipboard and Web Share are stubbed (no real coordinates, no message sent).

Every finding below has an isolated test marked as a known failure (`known(ID, …)` → `test.fail`). The test asserts the **expected** behaviour. When the fix lands the test "unexpectedly passes", so promote it to `tests/` and drop the marker. `RAW=1` disables the markers so that you can see the raw failure message.

Viewport/locale applies to all unless stated. Matrix tested: 320, 360, 412 px × pt-PT, en-GB × light, dark.

## Fix status (Dev 3, branch `integration/mobile-007`)

| ID | Status | Note |
| --- | --- | --- |
| D-01 | fixed | `Promise.allSettled`; error and retry only on the failed dataset's tab. |
| D-02 | fixed | "Tentar novamente" / "Retry" button next to the load error. |
| R-01, R-02 | fixed | Drafts (text, selects, open state) kept in an in-memory map in `src/community.ts`; never in storage. Lost on reload by design. |
| C-01 | fixed | `--brand` `#2f8f83` → `#23786d`: white 5.28:1; text on it ≥ 5.05:1 light, 5.28–7.86:1 dark. Dark pressed chips get a `#6fd0c3` border. `theme-color`, manifest and map marker follow. |
| H-01 | fixed | `html { scroll-padding-top: 88px }`. |
| A-01 | fixed | `aria-label` "Guardar {name}" / "Save {name}" plus `aria-pressed` (places and events). |
| A-02 | fixed | Language button name "English (EN)" / "Português (PT)". |
| A-03 | fixed | `#rain` has `role=status`. |
| F-01 | fixed | Zero results show "Limpar filtros" / "Clear filters": resets indoor, ages (also stored), amenities, category, municipality, date, search. Saved view and favourites are untouched. |
| F-02, F-03 | fixed | Singular "1 resultado" / "1 result". |
| F-05 | fixed | Zero events for a municipality without events: "Ainda não temos eventos para {m}." |
| M-01 | fixed | Leaflet `tileerror` shows a notice inside the map; list and directions unchanged. |
| L-01 | fixed | Location message is appended to the count. |
| L-02 | fixed | "Perto de mim" has `aria-pressed` and a second tap switches distance sorting off. The up-to-8 s wait still has no feedback (deferred). |
| R-03 | fixed | Empty Saved view: "Ainda não guardou nenhum local…". |
| K-01 | fixed | Unsaving in the Saved view moves focus to the neighbouring heart (or the Saved button). |
| T-01 | fixed | Card and footer links `inline-block` with 6 px block padding; theme button min-width 44 px. |
| Z-01 | deferred | `font: 100%` makes the header, tab and age chips overflow at 320 px with 150 % / 200 % text. Needs wrapping layouts first. |
| F-04 | deferred | Hidden category filter is ignored on Events, so low risk. Needs a product decision (reset or label). |
| Info: theme state | deferred | Theme button has no pressed state or announcement. |

Fixed tests moved to `tests/mobile.spec.mjs` (PT and EN where text is involved). This suite keeps only Z-01 and F-04 as tracked failures.

## Passed (regression coverage, no action)
- No horizontal overflow in the 12 matrix combinations with amenities, map, a contribution form, events tab and weekend filter open; long unbreakable names and addresses wrap. Same at 320 px with root text enlarged to 150 % and 200 %.
- Viewport meta does not block pinch zoom.
- All controls have a non-empty accessible name, 44 px height (the theme button is 43 px wide, rounding only).
- Chips, hearts, tabs and Saved expose `aria-pressed`; `#status` is `role=status aria-live=polite`; one `main`, one `h1`, no skipped heading levels.
- Keyboard: logical tab order, Enter/Space toggle chips, `details` open from keyboard, map does not trap Tab, every stop shows a focus indicator.
- Indoor: only indoor cards, library warning kept. Four amenity filters combine (count `(4)` visible with the panel closed). Events never inherit indoor. Places ↔ events switch keeps pressed state and shows the right controls.
- Denied / unavailable / timed-out location, IPMA 500 / abort / garbage / null / empty, failed map tiles, blocked `localStorage`: list, search, filters, favourites (in-session), language, theme and directions all keep working; no page errors.
- Contribution draft: text and selects survive toggling a favourite (same or other card). Copy writes only to the clipboard; clipboard failure falls back to a read-only, named text box; Web Share path works; no `mailto:` exists while no contact address is configured.
- English UI shows no Portuguese chrome strings. External links have `target=_blank rel=noopener`; the app is never navigated away.

## Findings, prioritised

Selectors refer to `src/pages/index.astro` unless noted (`community.ts` for the draft).

### High
**D-01 · One failing data file takes everything offline** — all viewports/locales
- Repro: `events.json` returns 500 (fixture option `eventsStatus: 500`); open the site.
- Expected: places render; events tab shows an error or empty state. Actual: `#status` = "Erro ao carregar dados.", no cards at all.
- Cause: `Promise.all([fetch places, fetch events])` with a single `.catch`. Fix: load independently, e.g. `Promise.allSettled`, and show the error only for the failed list. Matters directly for rule 2 (a failed source must not wipe the experience).

**R-01 / R-02 · A drafted comment is lost when the list re-renders** — 360 px pt (any)
- Repro: open a card's `[data-community] summary`, type in `textarea`, then toggle `#favs` twice (R-01), or type in `#q` while that card stays in the results (R-02), or press "Mostrar mais", change a filter, or switch language.
- Expected: draft kept (or confirm before discarding). Actual: `render()` replaces `#list.innerHTML` so the details panel closes and the text is gone.
- Fix: keep drafts in a `Map<id,{text,fields}>` (in memory, not `localStorage`, per privacy rules) and restore in `mountCommunity`; or reuse existing `<li>` elements keyed by id. Toggling a favourite on its own is already safe (tested, passes).

### Medium
**C-01 · Brand teal fails text contrast** — all 12 matrix combos
- White on `#2f8f83` is 3.91:1 (needs 4.5:1). Affects `.top .ghost` (theme and language buttons), every selected chip `.chip[aria-pressed=true]` / `.ghost[aria-pressed=true]`, `.brand small` (v0.2.0), and, in light theme, `.card a` (teal on white, bold 16 px, not "large text"). Dark theme card links `#6fd0c3` pass.
- Fix: darken `--brand` to about `#23786d` (≥ 4.6:1 with white; check it against `--bg`) or use dark text on a lighter teal; also set the `theme-color` meta. Re-run C-01 in both themes.

**H-01 · Focused controls end up fully hidden under the sticky header** — 360 px (any locale/theme)
- Repro: focus `#more`, press Shift+Tab repeatedly. Several stops land at `top=0` while the header is 68 px high (`SUMMARY`, `A` "Direções", `BUTTON.heart`). WCAG 2.4.11 (Focus Not Obscured).
- Fix: `html { scroll-padding-top: 84px; }` (header height plus margin; for 320 px with wrapped header check actual height).

**A-01 · Every favourite button is named "Guardados"** — all
- `.heart` has `aria-label=t('saved')` for every card, so a screen-reader list reads "Guardados, toggle button" 40 times. Fix: `aria-label` = `${t('saved')}: ${name}` (or "Guardar X"/"Remover X dos guardados").

**F-01 · Zero results has no way out** — all
- Repro: type `zzzzzz` in `#q` (or combine indoor + four amenities). Actual: `li.empty` only says the coverage message. Expected: a "Limpar filtros / Clear filters" button that resets indoor, ages, amenities, kind, municipality, search, Saved. (Clearing individual controls works, tested.)

**F-05 · Zero events for Cascais is unexplained** — all
- Repro: Events tab, municipality "Cascais" (events are Lisbon only). Actual: generic message. Expected: say that no events are covered for that municipality. Same for F-04 below.

**M-01 · Failed map tiles give no explanation** — 360 px
- With OSM tiles blocked the map is a grey rectangle with markers and "© OpenStreetMap" only. Expected: a short note ("Mapa indisponível; a lista continua a funcionar") via Leaflet `tileerror`. List, markers and directions work (tested, passes).

### Low
**L-01 · Denied location overwrites the results count** — `#status` now reads only "Sem localização. Pode escolher o município." until the next render. Expected: keep the count, add the message (or put the message in its own region).
**L-02 · "Perto de mim" has no state** — no `aria-pressed`, no way to turn the distance sort off after success, and no feedback while waiting up to 8 s.
**F-02 / F-03 · "1 resultados" / "1 results"** — singular missing in both languages (`#status`).
**F-04 · Hidden category filter silently retained** — pick a category in `#kind`, switch to Events (select hidden) and back; the filter is still applied with no hint on the Events tab (it is ignored there, so low risk). Consider resetting or labelling.
**R-03 · Saved view with nothing saved** shows the coverage message instead of "Ainda não guardou nenhum local".
**D-02 · Load error has no retry and is not an alert** (`#status` polite). Add a "Tentar novamente" button.
**A-02 · Language button** shows "EN"/"PT" but its accessible name is "Idioma"/"Language" (WCAG 2.5.3 Label in Name). Use `aria-label="English"` / `"Português"`, or "Idioma: EN".
**A-03 · Weather banner `#rain` is not announced** when it appears after load. Add `role="status"` to the banner or place it in a live region.
**Z-01 · `body { font: 16px … }`** does not follow the browser's default font size. Elements in `rem` scale but text inheriting from `body` stays 16 px (`#status`, card text), so users who raise their default font size get a mixed result. Use `font: 100%/1.45 …`.
**T-01 · Card footer links are 20–22 px high** (`.card .links a`, `.visit dd a`, `footer a`; under 24 px, WCAG 2.5.8, with a borderline spacing exception). Add `padding-block: 6px; display:inline-block`.
**Info** · `#theme` is 43 px wide (all else ≥ 44). The theme button has no pressed state or announcement of the new theme. Drafts are intentionally not persisted across reloads.

## Not covered / limits
- Real screen readers (VoiceOver/TalkBack), real touch zoom and browser-level 400 % zoom were not run; font-size tests emulate text enlargement with `html{font-size}` at 320 px.
- The header at 320 px was only checked for overflow, not for wrapping in every locale beyond the tested matrix.
- The contribution mail path (`PUBLIC_CONTACT_EMAIL`) is untested because no contact is configured; `mailto:` navigation could not be intercepted by routing, so the test asserts no `mailto:` link exists.
- Tests use relative fixture dates; the real events feed (9 events, all upcoming on 2026-12-16) was not exercised.

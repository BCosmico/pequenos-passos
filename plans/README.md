# Work plans

**4 open · 15 closed** · 2 January 2027

- **[008 · Cloud moderation](008-cloud-moderation.md#resume-here)** — P0, planned and unassigned. Start at “Resume here”. No live activation authorised.
- **[011 · Place thumbnails and photo links](011-place-images.md#resume-here)** — P1, Codex. v0.4.0 passed 216 tests. Verify live Maps search results and Android handoff.
- **[015 · Ready for ads](015-ads-readiness.md#resume-here)** — P1, unassigned. v0.8.0 released with ads off. Next: owner steps before ads (identity and contact, new address, AdSense and consent).
- **[010 · Cloudflare hosting and D1](010-cloudflare.md#resume-here)** — P2, deferred and unassigned. Keep GitHub Pages. Reassess only when the owner reopens the hosting or database decision.
- **001 closed** — superseded by 008. Skip local deployment.
- **002–007, 009, 012, 013, 014, 016–019 completed** — original assignments delivered. Remaining gaps are recorded below.

## Handoff checklist

This index is the source of truth for pending plans. Before finishing or pausing, the responsible agent must check the following. Edit only what changed.

1. **Index** — Update the date, counts and one line per open plan with priority, status, owner, next action or blocker and a direct link to the relevant section. Include paused and blocked work. When closing a plan, record the outcome and link any successor.
2. **Plan** — Refresh “Resume here” with verified progress, tests run or still needed, decisions, unresolved risks, required approvals and the next concrete step. Distinguish local changes, deployed code and live services. Keep credentials and personal data out.
3. **Shared summary** — Sync the top of [AGENTS.md](../AGENTS.md), its known gaps and [README status](../README.md#status). Update relevant docs when behaviour or decisions change. Replace stale guidance instead of appending a session log.
4. **Verify** — Check counts, statuses and links against the plan files. In parallel work, the integration owner consolidates handoffs before closing the task.

## Closed plans · reference only

| Plan | Status | Handoff and remaining work |
| --- | --- | --- |
| [001 · Community moderation foundation](001-multi-agent-community-moderation.md) | Closed · superseded by 008 | [Handoff](../agents/HANDOFF.md) · Reuse the tested code. All remaining work belongs to 008. |
| [002 · Place review](002-place-review.md) | Completed | [Handoff](../workstreams/place-review/HANDOFF.md) · 39 cases reviewed. Two restored, four duplicates redirected, 33 withheld pending new evidence. |
| [003 · Pushchair access](003-pushchair-access.md) | Completed | [Handoff](../workstreams/pushchair/HANDOFF.md) · 20 destinations checked. Owner kept verified entrances eligible. Route and surface remain separate. Only one entrance documented. |
| [004 · Indoor venue research](004-indoor-venues.md) | Completed | [Handoff](../workstreams/indoor/HANDOFF.md) · 17 candidates assessed and seven rechecked. [Evidence holds](../workstreams/indoor/recheck.md) remain. No new feed activated. |
| [005 · Lisbon age research](005-lisbon-ages.md) | Completed | [Handoff](../workstreams/lisbon-ages/HANDOFF.md) · 20 checked, no usable Lisbon ranges. Owner chose lenient overlap everywhere. Use [production rules](../src/ages.mjs) over early proposals. |
| [006 · Cascais event feed assessment](006-cascais-events.md) | Completed | [Handoff](../workstreams/cascais-events/HANDOFF.md) · Assessment and fixtures complete. Official agenda linked. Owner dropped permission requests (1 January 2027). Automated sources remain off. |
| [009 · Municipality expansion](009-municipality-expansion.md) | Completed · v0.3.0 | [Checklist](../workstreams/amadora/checklist.md) · 20 Amadora playgrounds from OSM (ODbL) live. Recovery verified in Actions; legacy flag removed. Next municipality and pin ground-checks open. |
| [007 · Mobile audit](007-mobile-quality.md) | Completed | [Handoff](../workstreams/mobile-quality/HANDOFF.md) · Audit and main fixes shipped. [Deferred items](../workstreams/mobile-quality/findings.md) include text zoom, category state, location feedback and theme announcement. |
| [012 · Filter summary and events strip](012-filter-summary.md) | Completed · v0.5.0 | [Result](012-filter-summary.md#result) · One page with a filter sentence, events strip and places. Real-phone and screen reader checks remain open. |
| [013 · Real photos](013-real-photos.md) | Completed · v0.6.0 | [28 photos](../workstreams/place-photos/contact-sheet.html) on 37 Lisbon cards. [Review log](../workstreams/place-photos/review.md) records exclusions. |
| [017 · Events across all of Portugal](017-events-nationwide.md#resume-here) | Completed · v0.10.0 | Live on 2 January 2027 (run 53327796027): 295 events. Council place feeds still need local imports. |
| [018 · Venues and more event sources](018-more-event-sources.md#resume-here) | Completed · v0.11.0 | Live on 2 January 2027 (run 53330079035): 308 events. Review small sources in April 2027. |
| [019 · Places across all of Portugal](019-places-nationwide.md#resume-here) | Completed · v0.12.0 | Live on 2 January 2027 (run 53332291071): 4580 OpenStreetMap places in the other municipalities, not reviewed or visited. Refresh by hand with `npm run import:osm`. |
| [014 · OpenStreetMap beside council data](014-osm-places.md#resume-here) | Completed · v0.7.0 | 40 new playgrounds in Oeiras, Lisbon and Amadora. See the [council pin check](../workstreams/osm-source/council-pins.md) for visits still needed. |

## How to start

1. Read [AGENTS.md](../AGENTS.md), the [project status](../README.md), the [coordination guide](../docs/agents.md) and the selected plan. Tell the coordinator your plan number, starting commit and owned paths. The coordinator records assignments in the shared task list.
2. Use the same committed data snapshot for all parallel work. Keep research, fixtures, isolated tests and proposed changes inside the assigned folder. Avoid concurrent edits to shared files, including this index.
3. Use free, permitted sources. Save URLs, dates in Europe/Lisbon, claim scope and uncertainty. Keep unknowns explicit. A sample size measures research effort and never requires a minimum number of positive matches. Keep private messages, credentials and personal information out of Git.
4. For plans 002–007, put a local Playwright configuration in the assigned folder with its own test and output directories. Run `npx playwright test --config workstreams/<folder>/playwright.config.mjs` with the actual folder name. The root configuration discovers only the main tests. For browser work, use the project subpath and a dedicated preview port.

## Handoff and integration

Report the starting commit, owned files, affected IDs, sources, commands, results, unresolved cases and any decisions needed. Include a small reproducible example for each proposed rule. Avoid publishing changes or enabling services during independent work.

The integration owner checks affected place IDs and overlapping venues or events. Re-run the mobile checks after shared UI changes. Apply approved changes to the importer, catalogue, PT/EN dictionaries and documentation together. Add regression tests under `tests/` for each new filter or data rule. Run the build and full Playwright suite before an authorised push.

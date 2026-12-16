# Work plans

Updated 16 December 2026 after [deployment of 21c501c](https://github.com/BCosmico/pequenos-passos/actions/runs/49801535351). Completed means the original assignment was delivered. Outstanding evidence, permissions and follow-ups are listed below. Historical task descriptions remain for traceability.

## Next implementation

**P0 · [008 · Cloud moderation without a local machine](008-cloud-moderation.md)** — planned, unassigned. Start with the readiness check. The owner requested documentation only. This plan grants no live permissions.

## Earlier assignments

| Plan | Status | Handoff and remaining work |
| --- | --- | --- |
| [001 · Community moderation foundation](001-multi-agent-community-moderation.md) | Partial | [Handoff](../agents/HANDOFF.md) · Offline implementation complete. Owner verified sheet access, 491 IDs and synthetic classification. Live operation unconfirmed. Continue in [008](008-cloud-moderation.md). |
| [002 · Place review](002-place-review.md) | Completed | [Handoff](../workstreams/place-review/HANDOFF.md) · 39 cases reviewed. Two restored, four duplicates redirected, 33 withheld pending new evidence. |
| [003 · Pushchair access](003-pushchair-access.md) | Completed | [Handoff](../workstreams/pushchair/HANDOFF.md) · 20 destinations checked. Owner kept verified entrances eligible. Route and surface remain separate. Only one entrance documented. |
| [004 · Indoor venue research](004-indoor-venues.md) | Completed | [Handoff](../workstreams/indoor/HANDOFF.md) · 17 candidates assessed and seven rechecked. [Evidence holds](../workstreams/indoor/recheck.md) remain. No new feed activated. |
| [005 · Lisbon age research](005-lisbon-ages.md) | Completed | [Handoff](../workstreams/lisbon-ages/HANDOFF.md) · 20 checked, no usable Lisbon ranges. Owner chose lenient overlap everywhere. Use [production rules](../src/ages.mjs) over early proposals. |
| [006 · Cascais event feed assessment](006-cascais-events.md) | Completed | [Handoff](../workstreams/cascais-events/HANDOFF.md) · Assessment and fixtures complete. Official agenda linked. [Permission requests](../workstreams/cascais-events/permission-request.md) unsent. Automated sources remain off. |
| [007 · Mobile audit](007-mobile-quality.md) | Completed | [Handoff](../workstreams/mobile-quality/HANDOFF.md) · Audit and main fixes shipped. [Deferred items](../workstreams/mobile-quality/findings.md) include text zoom, category state, location feedback and theme announcement. |

## How to start

1. Read [AGENTS.md](../AGENTS.md), the [project status](../README.md), the [coordination guide](../docs/agents.md) and the selected plan. Tell the coordinator your plan number, starting commit and owned paths. The coordinator records assignments in the shared task list.
2. Use the same committed data snapshot for all parallel work. Keep research, fixtures, isolated tests and proposed changes inside the assigned folder. For plan 001, follow its internal package boundaries. Avoid concurrent edits to shared files, including this index.
3. Use free, permitted sources. Save URLs, dates in Europe/Lisbon, claim scope and uncertainty. Keep unknowns explicit. A sample size measures research effort and never requires a minimum number of positive matches. Keep private messages, credentials and personal information out of Git.
4. For plans 002–007, put a local Playwright configuration in the assigned folder with its own test and output directories. Run `npx playwright test --config workstreams/<folder>/playwright.config.mjs` with the actual folder name. The root configuration discovers only the main tests. For browser work, use the project subpath and a dedicated preview port.

## Handoff and integration

Report the starting commit, owned files, affected IDs, sources, commands, results, unresolved cases and any decisions needed. Include a small reproducible example for each proposed rule. Avoid publishing changes or enabling services during independent work.

The integration owner reconciles ID changes from 002 before applying 003 and 005, then checks new venues and events for overlaps. Re-run the mobile checks after shared UI changes. Apply approved changes to the importer, catalogue, PT/EN dictionaries and documentation together. Add regression tests under `tests/` for each new filter or data rule. Run the build and full Playwright suite before an authorised push.

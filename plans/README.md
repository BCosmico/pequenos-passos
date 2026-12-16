# Parallel work plans

Pick one unclaimed row. All seven plans can start independently. Priority reflects the order for reviewing results. Within plan 001, start with package A before assigning dependent work.

| Priority | Plan | Exclusive working area |
| --- | --- | --- |
| P0 | [001 · Community submissions and multi-agent moderation](001-multi-agent-community-moderation.md) | `agents/` |
| P0 | [002 · Review withheld parks and playgrounds](002-place-review.md) | `workstreams/place-review/` |
| P1 | [003 · Verify pushchair access](003-pushchair-access.md) | `workstreams/pushchair/` |
| P1 | [004 · Find indoor family venues and classes](004-indoor-venues.md) | `workstreams/indoor/` |
| P1 | [005 · Verify age guidance in Lisbon](005-lisbon-ages.md) | `workstreams/lisbon-ages/` |
| P2 | [006 · Assess a Cascais family events feed](006-cascais-events.md) | `workstreams/cascais-events/` |
| P1 | [007 · Check mobile usability and accessibility](007-mobile-quality.md) | `workstreams/mobile-quality/` |

## How to start

1. Read [AGENTS.md](../AGENTS.md), the [project status](../README.md), the [coordination guide](../docs/agents.md) and the selected plan. Tell the coordinator your plan number, starting commit and owned paths. The coordinator records assignments in the shared task list.
2. Use the same committed data snapshot for all parallel work. Keep research, fixtures, isolated tests and proposed changes inside the assigned folder. For plan 001, follow its internal package boundaries. Avoid concurrent edits to shared files, including this index.
3. Use free, permitted sources. Save URLs, dates in Europe/Lisbon, claim scope and uncertainty. Keep unknowns explicit. A sample size measures research effort and never requires a minimum number of positive matches. Keep private messages, credentials and personal information out of Git.
4. For plans 002–007, put a local Playwright configuration in the assigned folder with its own test and output directories. Run `npx playwright test --config workstreams/<folder>/playwright.config.mjs` with the actual folder name. The root configuration discovers only the main tests. For browser work, use the project subpath and a dedicated preview port.

## Handoff and integration

Report the starting commit, owned files, affected IDs, sources, commands, results, unresolved cases and any decisions needed. Include a small reproducible example for each proposed rule. Avoid publishing changes or enabling services during independent work.

The integration owner reconciles ID changes from 002 before applying 003 and 005, then checks new venues and events for overlaps. Re-run the mobile checks after shared UI changes. Apply approved changes to the importer, catalogue, PT/EN dictionaries and documentation together. Add regression tests under `tests/` for each new filter or data rule. Run the build and full Playwright suite before an authorised push.

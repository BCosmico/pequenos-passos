# Handoff · Dev 2 · Community platform (plan 001)

Starting commit: `63a1797` ("Document seven parallel work plans and integration checks"), branch `t3/community-moderation-platform`. Never pushed. Only `agents/` was edited.

## Commits (one per package)
| Package | Folder | Commit |
| --- | --- | --- |
| A | `agents/contracts/`, `agents/AGENTS.md`, `agents/package.json` | `d144ba4` |
| F | `agents/moderation/` | `f92fa94` |
| C | `agents/queue/` | `f79c060` |
| D | `agents/gateway/`, `agents/permissions/` | `4488b30` |
| E | `agents/mcp/`, `agents/examples/` | `00291ee` |
| B | `agents/gmail/` | `f2ac8cf` |
| G | `agents/tests/`, `agents/ACTIVATION.md`, `agents/HANDOFF.md`, `agents/moderation/site-compat.mjs` | see `git log` (last commit on the branch) |

## How to run (repository root, Node ≥ 20; developed on 24.15)
```sh
npm ci
node --test "agents/**/*.test.mjs"    # 83 tests. NB: `node --test agents/` fails on Node 24 (a directory is treated as a module path)
npm test --prefix agents              # same, via agents/package.json
node agents/tests/rehearsal.mjs       # end-to-end rehearsal (9 steps, 28 checks)
node agents/gmail/build.mjs           # regenerate agents/gmail/dist (a test fails if dist is stale)
```
Interactive demo: `PP_AGENT_IDENTITIES_FILE=<outside repo> node agents/permissions/mint.mjs demo-agent`, then `... node agents/gateway/main.mjs --sim`, then `PP_AGENT_TOKEN_FILE=<file> node agents/examples/rest-client.mjs list`.

## Test results
- `node --test "agents/**/*.test.mjs"`: **83 pass, 0 fail** (contracts 11, moderation 10, queue 22, permissions 4, gateway 9, mcp 7, gmail 18, e2e 2).
- `npx playwright test` (root config, port 4321): **18 pass, 0 fail**. A first run on port 4332 with a temporary config (kept in the gitignored `agents/.data/`) gave 17/18: the theme test hard-codes `localhost:4321` in its own context, so it fails whenever another port is used. That is an existing test quirk, not caused by this work. No site files were changed; `git status` outside `agents/` is clean.

## Plan §6 coverage
Covered by automated tests (all synthetic):
- Intake: two messages in one thread; retries with back-off; partial writes (spreadsheet failure at every write point in the queue; mid-chunk failure in intake); delays/overlap window; unknown and ambiguous IDs; Lisbon DST (both transitions, plus UTC/Lisbon date boundaries); recovery after 36 h without runs and manual `recoverRange`; "computer off" for 26 h in the rehearsal.
- Security: revoked credentials (identity file and queue registry); cross-role access (reader vs moderator; agent vs agent operation reads; service vs control sheet); formula injection (both sheets scanned); HTML/script; malicious instructions; contact details; children's names; attachments (flagged, never fetched; static check that only `Gmail.Users.Messages.list/get` are used); agents cannot approve/alter decisions.
- Concurrency: two simultaneous claims → one winner (queued together, via two transports, and via concurrent `process()` under the lock); expired-claim proposal rejected; restart + replay; idempotent replay incl. racing duplicate rows.
- Publication: export keeps only placeId/date/text; 500-char limit (500 ok, 501 rejected); unknown place rejected; rejection; removal suspends export (incl. already-published comments in the proposal) and resumes on resolution; output accepted by the real `scripts/community.mjs` `prepareCommunity`.
- Operations: Status tab and `engine.status()` give last success, failures, pending count, oldest-task age.
- Rollback: rehearsed (shutdown, revoked identity, revoked work-sheet access, queue preserved).

**Not covered / not possible locally:**
- Anything against real Gmail, Apps Script, Sheets, quotas, trigger latency, consent screens, apostrophe-neutralisation behaviour in real Sheets. Mocks encode my assumptions of those APIs.
- `npm run build` runs as part of the Playwright web server; no site files changed.
- Retention/deletion periods, real-world latency measurement, quota measurement (needs a live pilot).

## Security limitations (honest list)
1. **Regex anonymisation is not complete** (names, free-form addresses, unusual formats, other languages). The design never trusts it: agents get free text only after `authoriseText`, which re-runs detectors strictly and still relies on the owner reading it.
2. The work spreadsheet's `operations` table is writable by the service identity; a compromised gateway could forge `actor`, results or seq numbers there. Mitigations: processor revalidates payloads, registry check, and authoritative state/results live in the control sheet. Not mitigated: forged `actor` naming a real agent. Protected ranges in Sheets cannot fully prevent this for the identity that has edit access.
3. Gateway: loopback bind, Host/Origin checks, per-identity rate limit, size limits, constant-time token compare. No TLS (loopback only). Any local process that can read a token file can act as that agent. Tokens are bearer secrets with no scoping to a task.
4. Detectors for injection are heuristic (EN/PT patterns); they flag, they do not defend. The real defences are structural: agents have no approve/publish/send/Gmail capability, text is hidden by default, outputs are re-sanitised.
5. `child_info`/`address` detection is fuzzy (false positives and negatives). Export is strict: any detected risk blocks export, so the owner must edit text until clean.
6. Apps Script intake: Gmail's search is token-based, not exact; unrelated mail may be listed and is stored as `ignored` with no content. A flood of such mail is capped at 200 new IDs per run but still grows the sheet.
7. The processor in `agents/queue/engine.mjs` is a Node simulator, **not deployed code**. Its write-ahead log gives crash recovery in simulation; Apps Script locking/quotas may behave differently.
8. `message IDs` and Gmail links are in the control sheet (needed for the owner). The Gmail link format `#all/<id>` and account chooser behaviour need checking on the real account.

## Owner activation checklist
See [ACTIVATION.md](ACTIVATION.md): scopes requested are exactly `gmail.readonly`, `spreadsheets`, `script.scriptapp`. No step was executed.

## Open decisions for the owner / tech lead
1. **Apps Script port of the operations processor and a Sheets API adapter for the gateway are not built.** Package B covers intake only (as specified); C is a simulator. Decide who writes the production processor (plan 001 §2 assumes it exists) and whether the local service should call the Sheets API or an Apps Script web app.
2. Retention/deletion periods for message index, audit and drafts.
3. Whether `text_not_authorised` (agents cannot propose revised comments until the owner approves an anonymised text) is the intended flow, or the owner prefers agents to see only metadata and only flag.
4. Strict export blocking (any detected risk) vs owner override.
5. Should unknown fields be *rejected* (current, stricter) or *ignored* (plan wording for identities: "ignore")? Currently a model-supplied `agentId`/`actor` yields a 400, which is safer and more visible.
6. Whether `agents/gmail/dist` should stay committed (convenient for paste/clasp) or be built on demand.
7. `node --test agents/` as written in the task does not work on Node 24; the glob form is used instead.
8. Which clients get which role (`reader` vs `moderator`); no per-task scoping exists.
9. The mailbox address is deliberately not in the repo.

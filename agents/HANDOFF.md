# Handoff · Dev 2 · Community platform (plan 001)

> **Status: simulator only.** The production Apps Script **operations processor** and the **Sheets API adapter for the gateway are NOT built**. `agents/queue/engine.mjs` is a Node simulator (the executable specification) and `agents/gateway/adapters/queue.mjs` talks to it in memory. Live activation (REST/MCP against real sheets, real review/export flow) needs both written and reviewed first. Only the read-only Gmail intake (`agents/gmail`) is deployable code, and it has been tested against mocks only.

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
node --test "agents/**/*.test.mjs"    # 96 tests. NB: `node --test agents/` fails on Node 24 (a directory is treated as a module path)
npm test --prefix agents              # same, via agents/package.json
node agents/tests/rehearsal.mjs       # end-to-end rehearsal (10 steps, 222 checks)
node agents/gmail/build.mjs           # regenerate agents/gmail/dist (a test fails if dist is stale). dist/ is ignored by the root .gitignore
                                      # (pattern "dist"), so it is NOT in Git: run this after a fresh clone, before the tests
```
Interactive demo: `PP_AGENT_IDENTITIES_FILE=<outside repo> node agents/permissions/mint.mjs demo-agent`, then `... node agents/gateway/main.mjs --sim`, then `PP_AGENT_TOKEN_FILE=<file> node agents/examples/rest-client.mjs list`.

## Test results
- `node --test "agents/**/*.test.mjs"`: **96 pass, 0 fail** (contracts 11, moderation 13, queue 26, permissions 5, gateway 10, mcp 8, gmail 21, e2e 2).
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

## Review fixes (independent audit of plan 001)
1. Place IDs: Apps Script dictionaries are prototype-free (`dict_()`), so `constructor`, `toString`, `__proto__` … go to `private_review`. `QueueEngine` now **requires** a real `placeIds` Set and re-checks every task (`gateway/main.mjs --sim` loads `public/data/places.json`).
2. Export is idempotent: entries are deduplicated per place by `date|text`, `diffComments` is count-aware.
3. Removals actually remove (scope below).
4. Dashboard: `Status.pendingIntake` / `oldestPending*` count Intake rows that are not finished (`ignored`, `approved`, `rejected`, `closed` excluded). `Intake.status` mirrors the queue status via `gmail/bridge.mjs syncIntakeStatuses` (the production processor must do the same after each run). The numbers refresh on the next `intakeRun` (every 15 min), not instantly.
5. A malformed percent-encoding in a path is `400 bad_request`.
6. `reject()` throws `removal_open` if the task still has an open removal (resolve it with `resolveRemoval` first, otherwise the place would stay suspended with nothing able to resolve it). `resolveRemoval` updates every matching `removals` row. A run that cannot get the Apps Script lock returns without writing anything, including status.
7. Revocation: `QueueEngine({ identityCheck })` rejects queued operations (`agent_revoked`) from an identity that was revoked in the identities file after it submitted. `gateway/main.mjs --sim` wires it to the file and never registers revoked or expired identities. A revocation must still be done in both places in production: the identities file (stops new requests at the gateway) and the control sheet's `agents` registry (stops queued ones when no `identityCheck` is wired). See ACTIVATION.md.
8. MCP stdio counts bytes while reading and drops an oversize line (answering `Message too large` once) instead of buffering it.
9. The rehearsal privacy sweep also scans the Intake/Places/Status sheets, both export files and everything the agents received over REST and MCP, for sender addresses/names, header names and message-body lines.

### Removal scope (decided)
A removal request names a **place** (subject `Pedir remoção · <placeId>`; the form cannot name one comment). `resolveRemoval(taskId, 'removed')` therefore withdraws **every community comment of that place**: the owner's earlier approved decisions for the place get `withdrawn: true` (and `approvedRecords()` stops returning them), and `buildExport` drops the place's comments from `existing` and refuses any approval decided at or before the resolution time (`reason: withdrawn`) even if a stale record list is replayed. A comment the owner approves **after** the resolution is a new decision and is exported normally. `resolveRemoval(taskId, 'kept')` withdraws nothing and re-enables export. While a request is open the whole place stays suspended. To remove only one comment, the owner edits `data/comments.json` by hand; a per-comment removal needs the form to carry the comment (open decision). Feed `new RemovalRegistry(owner.removals())` into `buildExport` so past withdrawals are honoured on every export. Git history keeps the old text.

## Known limits and activation caveats (documented, not fixed)
- **Gmail listing order and cap.** `Gmail.Users.Messages.list` returns newest first and `PP.MAX_LIST` caps one run at 2000 IDs. In a run that hits the cap or the time budget the oldest matches may not be listed; the run is marked `incomplete`, the watermark does not advance, and the next run retries (new IDs are limited to 200 per run), so a backlog drains over several runs. If more than 2000 matching messages accumulate inside one window (e.g. mail flood or a very long outage), the oldest ones can stay unreachable to scheduled runs: recover them manually with `recoverRange(fromIso, toIso)` in slices of up to 31 days (use smaller slices so each has fewer than 2000 messages), then check the Intake count against Gmail's search count.
- **OAuth scope.** The intake uses `spreadsheets` (any spreadsheet the account can open) because it calls `openById`. Preferred hardening, **not implemented**: create the script **bound to the control spreadsheet** (Extensions → Apps Script), use `SpreadsheetApp.getActiveSpreadsheet()` instead of `openById` and request `https://www.googleapis.com/auth/spreadsheets.currentonly`, which limits it to that one file. The `spreadsheets` scope is kept in the shipped manifest only because a standalone script is simpler to paste and test, and the code never opens any other ID; the dedicated mailbox account holds no other spreadsheets, which bounds the exposure. Switching needs a small code change plus a re-run of the mocks.
- **File permissions.** `mintIdentity` writes the identities file with mode `0o600`, which has **no effect on Windows**. Keep the identities file and token files in a folder only your user can read (e.g. under `%USERPROFILE%\`, not shared or synced) and check its Security tab.
- **Formula neutralisation read-back.** `neutraliseCell` prefixes `'` to cells that start with `= + - @`; `unneutraliseCell` removes it when reading our own cells back. In real Sheets a leading apostrophe written through `setValues` is normally consumed as a text prefix and not returned by `getValues`, so the read-back may already be unprefixed (harmless: the stripper then does nothing), and a legitimate text that really starts with `'=` would be altered by it. This was **not verified against real Sheets**; ACTIVATION step 1.7(a) tests it. A CSV/Excel export of the sheet may also lose the guard.

## Security limitations (honest list)
1. **Regex anonymisation is not complete** (names, free-form addresses, unusual formats, other languages). The design never trusts it: agents get free text only after `authoriseText`, which re-runs detectors strictly and still relies on the owner reading it.
2. The work spreadsheet's `operations` table is writable by the service identity; a compromised gateway could forge `actor`, results or seq numbers there. Mitigations: processor revalidates payloads, registry check, and authoritative state/results live in the control sheet. Not mitigated: forged `actor` naming a real agent. Protected ranges in Sheets cannot fully prevent this for the identity that has edit access.
3. Gateway: loopback bind, Host/Origin checks, per-identity rate limit, size limits, constant-time token compare. No TLS (loopback only). Any local process that can read a token file can act as that agent. Tokens are bearer secrets with no scoping to a task.
4. Detectors for injection are heuristic (EN/PT patterns); they flag, they do not defend. The real defences are structural: agents have no approve/publish/send/Gmail capability, text is hidden by default, outputs are re-sanitised.
5. `child_info`/`address` detection is fuzzy (false positives and negatives). Export is strict: any detected risk blocks export, so the owner must edit text until clean.
6. Apps Script intake: Gmail's search is token-based, not exact; unrelated mail may be listed and is stored as `ignored` with no content. A flood of such mail is capped at 200 new IDs per run but still grows the sheet.
7. The processor in `agents/queue/engine.mjs` is a Node simulator, **not deployed code**, and no production processor or Sheets adapter exists yet (see the status banner). Its write-ahead log gives crash recovery in simulation; Apps Script locking/quotas may behave differently.
8. `message IDs` and Gmail links are in the control sheet (needed for the owner). The Gmail link format `#all/<id>` and account chooser behaviour need checking on the real account.

## Owner activation checklist
See [ACTIVATION.md](ACTIVATION.md): scopes requested are exactly `gmail.readonly`, `spreadsheets`, `script.scriptapp`. No step was executed.

## Open decisions for the owner / tech lead
1. **Apps Script port of the operations processor and a Sheets API adapter for the gateway are not built.** Package B covers intake only (as specified); C is a simulator. Decide who writes the production processor (plan 001 §2 assumes it exists) and whether the local service should call the Sheets API or an Apps Script web app.
2. Retention/deletion periods for message index, audit and drafts.
3. Whether `text_not_authorised` (agents cannot propose revised comments until the owner approves an anonymised text) is the intended flow, or the owner prefers agents to see only metadata and only flag.
4. Strict export blocking (any detected risk) vs owner override.
5. Should unknown fields be *rejected* (current, stricter) or *ignored* (plan wording for identities: "ignore")? Currently a model-supplied `agentId`/`actor` yields a 400, which is safer and more visible.
6. `agents/gmail/dist` is currently built on demand and not committed (root `.gitignore` ignores any `dist`; changing that is outside `agents/`). Decide whether to un-ignore it for paste/clasp convenience.
10. Per-comment removal (needs the contribution form to carry the comment).
7. `node --test agents/` as written in the task does not work on Node 24; the glob form is used instead.
8. Which clients get which role (`reader` vs `moderator`); no per-task scoping exists.
9. The mailbox address is deliberately not in the repo.

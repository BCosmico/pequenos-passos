# Owner activation checklist (plan 001, section 5)

**Do not activate yet.** This package is a simulator plus a read-only intake script. The production Apps Script operations processor and the Sheets API adapter for the gateway are **NOT built**; only section 1 (intake) describes deployable code. Sections 2 to 4 cannot be carried out until those two parts are written and reviewed.

Nothing here has been done. Every step below needs the owner's own Google account and decisions. No agent may perform them, and none may ask for secrets in chat.

## 0 · Before connecting anything
1. `node --test "agents/**/*.test.mjs"` and `node agents/tests/rehearsal.mjs` must pass on your machine.
2. Stop if any step asks for billing, a Google Cloud project with billing, a Workspace paid plan, or scopes beyond the table below.
3. Decide retention and deletion periods for the private sheets (open decision, plan 001 §6).

## 1 · Apps Script intake (dedicated mailbox account, in a browser)
Requested OAuth scopes: **exactly three**.
| Scope | Why |
| --- | --- |
| `https://www.googleapis.com/auth/gmail.readonly` | Read messages. Cannot send, modify, label or delete. |
| `https://www.googleapis.com/auth/spreadsheets` | Write the control spreadsheet (`openById`). Broader than needed: it covers every spreadsheet the account can open. The code only ever opens `CONTROL_SHEET_ID`, and the dedicated account should own no other spreadsheet. Better, not yet implemented: bind the script to the control spreadsheet, use `getActiveSpreadsheet()` and request `spreadsheets.currentonly` instead (see HANDOFF.md). |
| `https://www.googleapis.com/auth/script.scriptapp` | Create and delete the single time-driven trigger. |

Steps:
1. Sign in with the **dedicated** account (the one that owns the public contact mailbox). Confirm the account chip before every step.
2. Create the private **control** spreadsheet (do not share it with anyone, including the service identity). Copy its ID.
3. Create an Apps Script project. Paste `agents/gmail/dist/Code.gs` and `dist/TextSafety.gs`; replace the manifest with `dist/appsscript.json` (Project Settings → "Show appsscript.json"). Enable the advanced **Gmail** service (v1) if the manifest does not do it for you.
4. Project Settings → Script properties: add `CONTROL_SHEET_ID`.
5. In the control spreadsheet create a tab `Places` and paste the output of `node agents/gmail/place-ids.mjs` into column A (row 2 down; row 1 = header `placeId`). Re-paste whenever `public/data/places.json` changes.
6. Run `setup()`. Review the consent screen: it must list only the three scopes above. Cancel if anything else appears.
7. **Verify** (these assumptions are untested against real Google services): (a) a cell written as `'=1+1` shows as text, not a formula, **and** reading it back with `getValues` returns either `=1+1` or `'=1+1` (both are handled; anything else is a bug) and no CSV export of that cell would be executed as a formula; (b) `Gmail.Users.Messages.list` with `-from:me after:<epoch>` returns your test message; (c) the trigger list shows exactly one trigger for `intakeRun`; (d) execution time per run is well under the 6-minute limit.
8. Send **one** test submission from another address using the site's draft format (`Contribuição · <placeId>`). Run `intakeRun()` manually. Check the `Intake` row: no sender, no body, only reason codes, observations and flags. Check `Status`.
9. Only then leave the trigger enabled (15 minutes, subject to quotas). Rollback: run `shutdown()`.
10. Limits to know: Gmail lists newest first and one run reads at most 2000 IDs (and creates at most 200 rows). After an outage or a flood, check the `Status` tab for `lastResult = incomplete`; if it persists, recover older mail with `recoverRange('<from>', '<to>')` in slices under 31 days, then compare the Intake row count with Gmail's own search count for the subject keywords. The Status dashboard (`pendingIntake`, oldest age) only reflects reality once the processor writes the queue status back into `Intake.status` (the simulator does this in `gmail/bridge.mjs syncIntakeStatuses`; the production processor must too).

## 2 · Work spreadsheet and service identity (not built here)
1. Create the **work** spreadsheet (second file). Share it only with a dedicated service identity (editor). Never share the control spreadsheet with it.
2. Verify with that identity that the control spreadsheet and Gmail return "no access".
3. The production operations processor (accept/reject operations, refresh the agent view, mirror queue status into `Intake.status`) must run as Apps Script under the owner. **It is not written yet**: `agents/queue/engine.mjs` is its executable specification (plain table logic). See open decisions in `HANDOFF.md`.
4. The local gateway needs a Sheets API adapter in place of `agents/gateway/adapters/queue.mjs`. Not written; do not activate REST/MCP against real sheets before it is reviewed.

## 3 · Local credentials (outside Git)
1. Choose a folder outside the repository, e.g. `%USERPROFILE%\.pequenos-passos\`.
2. `PP_AGENT_IDENTITIES_FILE=<that folder>\identities.json node agents/permissions/mint.mjs <agent-id> [moderator|reader]` prints a token once. Save it to a file in that folder, one token per agent; point `PP_AGENT_TOKEN_FILE` at it in the client config.
3. Revoke with `... mint.mjs --revoke <agent-id>`; the gateway notices on the next request. **Revoke in both places**: the identities file (stops new requests) and the control sheet's `agents` table (`active = false`, stops operations that were queued before the revocation). The local simulator wires the file into the processor (`identityCheck`); the production processor must check both.
4. The mint tool refuses to write inside the repository. Never paste tokens in chat, issues or commits.
5. **Windows:** the `0o600` mode used for the identities and token files has no effect. Keep them in a folder only your Windows user can read (not shared, not synced to cloud storage) and check the folder's Security tab.

## 4 · Connect clients (rehearse before real data)
- MCP: see `agents/examples/codex.config.toml` and `claude.mcp.json`. REST/local models: `agents/examples/rest-client.mjs`.
- Rehearse: two agents claiming the same task, a proposal, a rejection, an approval, a removal request. Check what each role can read.

## 5 · Publication
Agents never publish. Export a reviewed copy (`agents/moderation`, `buildExport`), inspect the diff, run `npm run build` and `npx playwright test`, then push only with the owner's separate confirmation. A removal from the site does not erase earlier Git history.

## Rollback
Run `shutdown()`; delete the Apps Script triggers; stop the gateway; revoke identities; remove the service identity's access to the work spreadsheet. The private queue is kept for reconciliation; the site keeps its last published version.

# Owner activation checklist (plan 001, section 5)

**Plan 001 · Partial.** On 16 December 2026 the owner confirmed both spreadsheet connections, 491 IDs and synthetic classification in Apps Script. Real intake and trigger state remain unconfirmed. See [plan 008](../plans/008-cloud-moderation.md) before resuming. The remaining instructions describe the original local gateway option.

Live steps require the owner. Both `setup()` and `setupOperations()` enable scheduling. Check existing state first. No agent may perform them, and none may ask for secrets in chat.

## 0 · Before connecting anything
1. Run `node agents/gmail/build.mjs` first. `node --test "agents/**/*.test.mjs"` and `node agents/tests/rehearsal.mjs` must pass on your machine.
2. Stop if any step asks for billing, a Google Cloud project with billing, a Workspace paid plan, or scopes beyond the table below.
3. Decide retention and deletion periods for the private sheets (open decision, plan 001 §6).

## 1 · Apps Script intake (dedicated mailbox account, in a browser)
Requested OAuth scopes: **exactly three**.
| Scope | Why |
| --- | --- |
| `https://www.googleapis.com/auth/gmail.readonly` | Read messages. Cannot send, modify, label or delete. |
| `https://www.googleapis.com/auth/spreadsheets` | Read and write the private control and work spreadsheets. This scope covers all accessible spreadsheets. Isolate the dedicated account. |
| `https://www.googleapis.com/auth/script.scriptapp` | Create and delete the single time-driven trigger. |

Steps:
1. Sign in with the **dedicated** account (the one that owns the public contact mailbox). Confirm the account chip before every step.
2. Create the private **control** spreadsheet (do not share it with anyone, including the service identity). Copy its ID.
3. Run `node agents/gmail/build.mjs` locally. In a dedicated Apps Script project copy every generated .gs file from agents/gmail/dist and its appsscript.json manifest. Use no other triggers in this project.
4. Project Settings → Script properties: add `CONTROL_SHEET_ID`.
5. In the control spreadsheet create a tab `Places` and paste the output of `node agents/gmail/place-ids.mjs` into column A (row 2 down; row 1 = header `placeId`). Re-paste whenever `public/data/places.json` changes.
6. Run `setup()`. Review the consent screen: it must list only the three scopes above. Cancel if anything else appears.
7. **Verify** (these assumptions are untested against real Google services): (a) a cell written as `'=1+1` shows as text, not a formula, **and** reading it back with `getValues` returns either `=1+1` or `'=1+1` (both are handled; anything else is a bug) and no CSV export of that cell would be executed as a formula; (b) `Gmail.Users.Messages.list` with `-from:me after:<epoch>` returns your test message; (c) the trigger list shows exactly one trigger for `tick`; (d) execution time per run is well under the 6-minute limit.
8. Send **one** test submission from another address using the site's draft format (`Contribuição · <placeId>`). Run `intakeRun()` manually. Check the `Intake` row: no sender, no body, only reason codes, observations and flags. Check `Status`.
9. Only then leave the trigger enabled (15 minutes, subject to quotas). Rollback: run `shutdown()`.
10. Limits to know: Gmail lists newest first and one run reads at most 2000 IDs (and creates at most 200 rows). After an outage or a flood, check the `Status` tab for `lastResult = incomplete`; if it persists, recover older mail with `recoverRange('<from>', '<to>')` in slices under 31 days, then compare the Intake row count with Gmail's own search count for the subject keywords. The Status dashboard (`pendingIntake`, oldest age) only reflects reality once the processor writes the queue status back into `Intake.status` (the simulator does this in `gmail/bridge.mjs syncIntakeStatuses`; the production processor must too).

## 2 · Work spreadsheet and service identity
1. Create the **work** spreadsheet (second file). Share it only with a dedicated service identity (editor). Never share the control spreadsheet with it.
2. Verify with that identity that the control spreadsheet and Gmail return "no access".
3. Set WORK_SHEET_ID to the second file ID. Run setupOperations() as owner, then registerAgent(id) for each active local identity. Check the control-only decisions tab and the work tasks and operations tabs. Use revokeAgent(id) alongside local revocation.
4. Run only one gateway. Set PP_WORK_SHEET_ID and PP_SHEETS_TOKEN_FILE (absolute path outside Git to a private, short-lived, Sheets-only service identity access token renewed externally). Start `node agents/gateway/main.mjs --sheets` with the identities file configured below. The gateway rereads the token on each request. Never pass the Google token to a model.

## 3 · Local credentials (outside Git)
1. Choose a folder outside the repository, e.g. `%USERPROFILE%\.pequenos-passos\`.
2. `PP_AGENT_IDENTITIES_FILE=<that folder>\identities.json node agents/permissions/mint.mjs <agent-id> [moderator|reader]` prints a token once. Save it to a file in that folder, one token per agent; point `PP_AGENT_TOKEN_FILE` at it in the client config.
3. Revoke with `... mint.mjs --revoke <agent-id>`; the gateway notices on the next request. **Revoke in both places**: the identities file (stops new requests) and the control sheet's `agents` table (`active = false`, stops operations that were queued before the revocation). The local simulator wires the file into the processor (`identityCheck`); Apps Script checks the private agents table.
4. The mint tool refuses to write inside the repository. Never paste tokens in chat, issues or commits.
5. **Windows:** the `0o600` mode used for the identities and token files has no effect. Keep them in a folder only your Windows user can read (not shared, not synced to cloud storage) and check the folder's Security tab.

## 4 · Connect clients (rehearse before real data)
- MCP: see `agents/examples/codex.config.toml` and `claude.mcp.json`. REST/local models: `agents/examples/rest-client.mjs`.
- Rehearse: two agents claiming the same task, a proposal, a rejection, an approval, a removal request. Check what each role can read.

## 5 · Publication
Agents never publish. Export a reviewed copy (`agents/moderation`, `buildExport`), inspect the diff, run `npm run build` and `npx playwright test`, then push only with the owner's separate confirmation. A removal from the site does not erase earlier Git history.

## Rollback
Run `shutdown()`; delete the Apps Script triggers; stop the gateway; revoke identities; remove the service identity's access to the work spreadsheet. The private queue is kept for reconciliation; the site keeps its last published version.

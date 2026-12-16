# Owner activation checklist (plan 001, section 5)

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
| `https://www.googleapis.com/auth/spreadsheets` | Write the control spreadsheet only (`openById`). |
| `https://www.googleapis.com/auth/script.scriptapp` | Create and delete the single time-driven trigger. |

Steps:
1. Sign in with the **dedicated** account (the one that owns the public contact mailbox). Confirm the account chip before every step.
2. Create the private **control** spreadsheet (do not share it with anyone, including the service identity). Copy its ID.
3. Create an Apps Script project. Paste `agents/gmail/dist/Code.gs` and `dist/TextSafety.gs`; replace the manifest with `dist/appsscript.json` (Project Settings → "Show appsscript.json"). Enable the advanced **Gmail** service (v1) if the manifest does not do it for you.
4. Project Settings → Script properties: add `CONTROL_SHEET_ID`.
5. In the control spreadsheet create a tab `Places` and paste the output of `node agents/gmail/place-ids.mjs` into column A (row 2 down; row 1 = header `placeId`). Re-paste whenever `public/data/places.json` changes.
6. Run `setup()`. Review the consent screen: it must list only the three scopes above. Cancel if anything else appears.
7. **Verify** (these assumptions are untested against real Google services): (a) a cell written as `'=1+1` shows as text, not a formula; (b) `Gmail.Users.Messages.list` with `-from:me after:<epoch>` returns your test message; (c) the trigger list shows exactly one trigger for `intakeRun`; (d) execution time per run is well under the 6-minute limit.
8. Send **one** test submission from another address using the site's draft format (`Contribuição · <placeId>`). Run `intakeRun()` manually. Check the `Intake` row: no sender, no body, only reason codes, observations and flags. Check `Status`.
9. Only then leave the trigger enabled (15 minutes, subject to quotas). Rollback: run `shutdown()`.

## 2 · Work spreadsheet and service identity (not built here)
1. Create the **work** spreadsheet (second file). Share it only with a dedicated service identity (editor). Never share the control spreadsheet with it.
2. Verify with that identity that the control spreadsheet and Gmail return "no access".
3. The production operations processor (accept/reject operations, refresh the agent view) must run as Apps Script under the owner. **It is not written yet**: `agents/queue/engine.mjs` is its executable specification (plain table logic). See open decisions in `HANDOFF.md`.
4. The local gateway needs a Sheets API adapter in place of `agents/gateway/adapters/queue.mjs`. Not written; do not activate REST/MCP against real sheets before it is reviewed.

## 3 · Local credentials (outside Git)
1. Choose a folder outside the repository, e.g. `%USERPROFILE%\.pequenos-passos\`.
2. `PP_AGENT_IDENTITIES_FILE=<that folder>\identities.json node agents/permissions/mint.mjs <agent-id> [moderator|reader]` prints a token once. Save it to a file in that folder, one token per agent; point `PP_AGENT_TOKEN_FILE` at it in the client config.
3. Revoke with `... mint.mjs --revoke <agent-id>`; the gateway notices on the next request.
4. The mint tool refuses to write inside the repository. Never paste tokens in chat, issues or commits.

## 4 · Connect clients (rehearse before real data)
- MCP: see `agents/examples/codex.config.toml` and `claude.mcp.json`. REST/local models: `agents/examples/rest-client.mjs`.
- Rehearse: two agents claiming the same task, a proposal, a rejection, an approval, a removal request. Check what each role can read.

## 5 · Publication
Agents never publish. Export a reviewed copy (`agents/moderation`, `buildExport`), inspect the diff, run `npm run build` and `npx playwright test`, then push only with the owner's separate confirmation. A removal from the site does not erase earlier Git history.

## Rollback
Run `shutdown()`; delete the Apps Script triggers; stop the gateway; revoke identities; remove the service identity's access to the work spreadsheet. The private queue is kept for reconciliation; the site keeps its last published version.

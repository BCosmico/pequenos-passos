# 008 · Cloud moderation without a local machine

**P0 · Planned, unassigned · 16 December 2026** · [Index](README.md) · [Prior plan](001-multi-agent-community-moderation.md)

The owner asked to save this proposal for future implementation. No activation, third-party processing, payment, account creation, email, push or publication is authorised by this document. Start offline with synthetic data. Keep this checklist current as each stage is verified.

## Outcome

A parent sends a contribution through the existing email draft. Google checks for mail on a schedule, processes it even with the owner's computer off and queues a recommendation for the owner. The owner can review from a phone, reject, request changes, resolve removals or approve exact public copy. Publishing requires a separate explicit action. No browser extension, public webhook, local daemon, exposed port, running Codex/Claude session or paid API is required.

Proposed runtime

~~~text
Gmail → Apps Script tick → private Control tasks and removal holds
                               ↓ limited Work view
                 cloud reviewer → Cloudflare Workers AI
                               ↓ validated operations
                  Control review → owner decision
                               ↓ owner previews and releases public fields only
                  GitHub review and tests → main → Pages
~~~

The model is optional. Intake, private review and removal handling must work when it is off, unreachable or out of quota. The owner can keep a manual queue indefinitely.

## Resume here

Baseline [21c501c](https://github.com/BCosmico/pequenos-passos/commit/21c501c) was deployed. The 100 Node tests, 222 rehearsal checks and 79 main Playwright tests passed at handoff. These results cover the old implementation only.

| Evidence | What it establishes |
| --- | --- |
| Owner confirmed the dedicated inbox, then ran a connection check | The script could open two distinct files named `Pequenos Passos - Control` and `Pequenos Passos - Work` using `CONTROL_SHEET_ID` and `WORK_SHEET_ID`. Recheck edit access and sharing separately. |
| Owner reported `Verified 491 place IDs` | Control had a `Places` tab with `placeId` in A1 and IDs below it. This is a snapshot, never a permanent expected count. |
| Owner reported `PASS: contribution, unknown place, removal and privacy` | A synthetic message passed in Apps Script. No proof of a real Gmail read, queue writes, trigger execution, AI call or publication. |
| No later activation result | A one-message test was offered. The owner was also shown setup commands. Execution of those steps is unknown. No Cloudflare connection is confirmed. |

**First action for the next implementer** — inspect the current checkout and ask the owner for the trigger count and non-sensitive status only. Never request IDs, tokens, mailbox contents or private sheet rows in chat. Check `ENABLED`, `PROCESS_ENABLED`, presence of a watermark, recent executions, tab names, access lists and the installed script version with the owner. Do not overwrite an existing project. Locally generated `PreparePlaces.gs`, `TestContribution.gs`, `TestOneGmailMessage.gs` and the owner's `checkConfiguration` may exist only in the editor or ignored build output. Recreate safe diagnostics in versioned sources with tests.

**Do not use setup as a probe.** Both `setup()` and `setupOperations()` install a 15-minute `tick` and enable processing. Initial intake searches approximately 30 days plus two hours of overlap. `intakeRun()` is a real mailbox scan. The user has not selected a historical import window. Preserve existing watermarks and queues. If already active, agree on a maintenance window before changing anything.

## Code map and ownership

Read [repo instructions](../AGENTS.md), [agent restrictions](../agents/AGENTS.md), [handoff](../agents/HANDOFF.md), [old activation guide](../agents/ACTIVATION.md), [moderation rules](../docs/moderation.md) and [runbook](../docs/runbook.md). The older setup guide describes the local gateway path. Its local token and service identity steps are unnecessary for this proposal. Use the owner checks above as the starting point.

| Area | Reuse or extend |
| --- | --- |
| Intake | [Code.gs](../agents/gmail/src/Code.gs) handles subject parsing, structured observations, paging, deduplication, status and shutdown. [Operations.gs](../agents/gmail/src/Operations.gs) owns tick, agent registration, text authorisation and processor locking. [Store.gs](../agents/gmail/src/Store.gs) checks headers and encodes writes. |
| Shared contracts | [Processor](../agents/contracts/processor-core.cjs), [tables](../agents/contracts/tables.cjs), [tools](../agents/contracts/tools.mjs), schemas and text safety. Preserve parity with the [simulator](../agents/queue/engine.mjs). |
| Reviewer | Proposed new `agents/cloud/` for the provider adapter, prompt, schema, budget and test doubles. Extend [build.mjs](../agents/gmail/build.mjs) deliberately. Generated dist is ignored. Do not patch generated artifacts as the implementation. |
| Owner decisions | Port the simulator's owner-only checks, [review rules](../agents/moderation/review.mjs) and [export semantics](../agents/moderation/export.mjs). A decisions tab alone does not implement approval or publication. |
| Integration | One owner coordinates [public comment validation](../scripts/community.mjs), [comments](../data/comments.json), [Pages workflow](../.github/workflows/refresh.yml), PT/EN copy and tests. No private code or credentials in Astro. |

## Implementation sequence

### A · Safe setup and intake

- [ ] Split idempotent tab preparation, manual test, schedule enablement and shutdown. Default new deployments to disabled. Report only version, counts, states and redacted error codes. Provide a one-page PT/EN owner guide with the function to run, expected result and recovery for each step.
- [ ] Validate file IDs differ, ownership and private sharing, expected headers and protected decision ranges. Refuse mismatched layouts. Back up privately and migrate with a schema version. Preserve unknown columns or abort. Never clear a nonempty sheet to fix a mismatch.
- [ ] Provide an owner-run, single-message check with a fresh unique marker, exact subject and narrow time window, from another account. Require exactly one match. Verify a known ID and observation in memory, log no content and leave the watermark unchanged. Rehearse writes separately on isolated synthetic sheets. Never send test mail on the owner's behalf.
- [ ] Offer start-from-now or explicit bounded backfill. Ensure overlap cannot silently cross the chosen initial cutoff. Keep message-level deduplication and recovery after partial writes, outages and delayed delivery. Reconcile catalogue IDs against the latest deployed data, including duplicate aliases. Reject missing, malformed or unexpectedly shrunken snapshots and preserve the last good set. Route uncertain IDs to private review.

### B · Isolate the cloud reviewer

- [ ] Recommended boundary is a separate Apps Script project reading only Work and appending operations. Use a dedicated free identity with access to Work alone, subject to owner approval. A second project under the same owner with broad Sheets access does not isolate Control. If a separate identity is unavailable, evaluate a Work-bound script with current-document-only access and verify isolation before use. Keep Gmail intake free of outbound AI calls. Never deploy a publicly callable script.
- [ ] Keep the existing Gmail manifest's three scopes unchanged. The separate reviewer needs minimal Sheets access, external requests and trigger management if it creates its own trigger. No Gmail, Drive-wide, GitHub or mail-sending privileges. Test denied access to Control. Restrict script editors since they can read script properties. No model or visitor gets spreadsheet access.
- [ ] Owner creates a Workers Free account only after explicit approval. Confirm free inference is available for the selected PT/EN model and its licence permits this use. Create a dedicated account-scoped token with the minimum inference permissions. Store only in the reviewer's private Script Properties. Suggested names are `WORK_SHEET_ID`, `CF_ACCOUNT_ID`, `CF_API_TOKEN`, `CF_MODEL`, `AI_ENABLED`, `AI_DRY_RUN`, `AI_DAILY_LIMIT` and `AI_BATCH_LIMIT`. Default off and dry-run. No secrets in Sheets, logs, examples, browser bundles, Git or prompts.
- [ ] Use the [official REST API](https://developers.cloudflare.com/workers-ai/get-started/rest-api/) via [UrlFetchApp](https://developers.google.com/apps-script/reference/url-fetch/url-fetch-app). Fix the HTTPS host and allowlist the model path in trusted configuration. Use bearer auth, disable redirects, suppress raw error bodies and validate both HTTP and provider envelopes. Do not enable request logging, caching, tools, browsing or model-selected destinations.
- [ ] Maintain one owner tick and at most one reviewer trigger in its own project. Avoid duplicate triggers on reinstall. The separate worker polls, submits a claim, then waits for the owner processor's accepted result before inference. Persist operation IDs between runs. Align claim expiry with both schedules and processing delays, including the next tick for proposal acceptance. The [limits](../agents/contracts/limits.mjs) allow 5–120 minutes and default to 30. With two 15-minute schedules, test a 60-minute claim and reject expired results even if the provider responded successfully. Never hold a sheet lock across network calls or busy-wait for the next tick.

### C · Model inputs, decisions and limits

- [ ] Deterministic checks first. Removals, disputed safety information, unknown places, suspected child details, personal information, attachments and injection attempts go directly to private review. Immediately suspend affected exports on removal. Do not wait for inference. If only structured data is available, prefer rules where they suffice.
- [ ] Build an allowlist from the limited task view. Only task type, language if available, enumerated observations and explicitly owner-authorised anonymised text may reach the provider. Omit internal identifiers, sender, raw subject/body, Gmail links, signatures, precise locations and all credentials. Regex alone cannot authorise text. Verify authorisation is still valid immediately before use and discard stale results. Review privacy notice, provider terms, retention, region and transfer implications before any real submission leaves Google.
- [ ] Treat every input and output as untrusted. Use a fixed versioned prompt in PT/EN that asks for classification only. Suggested response schema has `recommendation` in `review | suggest_accept | suggest_reject`, allowlisted `reasonCodes` and optional `revisedText` up to 500 characters. Reject extra keys, HTML, formulas, links, personal data and malformed or oversized responses. No executable commands. Do not infer ages, access, indoor status or other facts. No original text means no rewritten comment.
- [ ] Map valid responses to existing flag, review or proposal operations. If a recommendation has no safe mapping, add a versioned advisory record and tests. Never treat a recommendation as a decision. Evidence-backed corrections require independent sources. Replies are drafts only. Recheck actor, capability, task version, claim, expiry and holds inside the trusted processor. Work rows are untrusted. Never accept identity, owner actions or capabilities from model output.
- [ ] Persist a unique job key per actor, task, input version and operation. Deduplicate before spending quota and again when applying results. Save pending, attempted, retry time, attempt count and terminal status. Handle concurrent claims, crashes after inference, revoked agents and late replies. Route uncertain outcomes to manual review instead of unbounded repeat calls.
- [ ] Start with one task per run. Cap input, output, attempts, elapsed time and daily requests. Budget for model-specific Neurons and other account usage. Reserve capacity before sending and stop on unknown budget. Back off transient failures across triggers, respect Retry-After, stop on auth errors or exhausted allowance, and alert the owner in Status. Never fall back to paid inference. Keep queue entries for later review.

### D · Human review, retention and publication

- [ ] Build a mobile-friendly Control dashboard with pending count, oldest age, removal holds, failures, last successful intake and AI runs, daily budget and paused state. Provide owner-only actions for authorising anonymised text, rejecting, requesting changes, approving final text and resolving a removal. Validate transitions and versions server-side, record an audit entry and neutralise spreadsheet formulas. Demonstrate that Work edits cannot forge an approval.
- [ ] Reconcile the sheet's decision field `text` with the exporter's `finalText`. Require publication consent, an existing place, plain text, at most 500 characters, Lisbon date and no open risk. Keep strict blocking unless the owner explicitly decides otherwise. Current removals are place-wide. Never guess which comment a requester means. Show the impact before withdrawal and prevent reappearance on a later export.
- [ ] Agree retention separately for Gmail, private rows, projections, drafts, retries, audit, exports and backups. Earlier suggestions of 30 days for closed submissions and 90 for anonymised audit are unapproved. Add a dry-run purge with counts, open-case holds and replay protection. Read-only Gmail cannot delete mail. Document owner cleanup without expanding scopes.
- [ ] First support publication entirely from a browser. Generate a reviewed diff against current `data/comments.json` with only place ID keys and arrays of `{date,text}`. Require separate release confirmation before anything enters public Git, including a branch or PR. Owner can use GitHub's web editor and a reviewed PR. No private queue, model rationale or raw email in GitHub, logs, workflow inputs or artifacts. Public Git history persists after removal.
- [ ] For an automated release path, design a separate least-privilege publisher with no inbox or AI access. Obtain approval for the integration and its credentials first. Bind approval to the exact diff and base SHA. Abort on changed base, new holds, stale decisions, unknown IDs, duplicate entries or unexpected deletions. Validate with the existing importer and comment rules. Require build and Playwright checks before authorised pushes, including a cloud check of the candidate before writing public Git. Keep manual release available if no safe free transport is agreed. The existing refresh workflow only builds and deploys tracked content. It does not import Control decisions or run the test suite.
- [ ] Verify the resulting Pages deployment, comment, removal link and withdrawal. A hold alone cannot retract an already deployed comment. Provide an urgent owner withdrawal path and verify the next scheduled refresh does not restore it.

## Costs and references to recheck before activation

At planning time [Workers Free](https://developers.cloudflare.com/workers-ai/platform/pricing/) included 10,000 Neurons per UTC day. This is a compute allowance, not a message count. Stay on Free, with no paid upgrade, prepaid credits or paid fallback. Review [provider data use](https://developers.cloudflare.com/workers-ai/platform/data-usage/) and model terms. No training does not guarantee no retention. Check [Apps Script quotas](https://developers.google.com/apps-script/guides/services/quotas), [trigger ownership](https://developers.google.com/apps-script/guides/triggers/installable) and [Gmail filtering](https://developers.google.com/workspace/gmail/api/guides/filtering). Budget separately for each account and include trigger runtime, network calls and retries. Use UTC for storage and provider resets, Europe/Lisbon for displayed dates. Stop if a new charge or broader permission is required.

## Verification and release gates

Run from the root with synthetic fixtures and mocked Google and Cloudflare services. No live credentials in tests. Use Node 22 or newer and install Playwright Chromium if missing.

~~~sh
npm ci
node agents/gmail/build.mjs
node agents/gmail/build.mjs --check
node --test "agents/**/*.test.mjs"
node agents/tests/rehearsal.mjs
npm run build
npx playwright test
~~~

- [ ] Add the new bundle build and tests to these commands. Test fresh installation, upgrades, unchanged disabled mode, emulator parity, simultaneous ticks, expired claims, retry after restart, quota rollover, multi-message threads, backfill limits and Lisbon DST. Include PT/EN examples, adversarial text and provider errors including 401, 403, 429, 5xx, timeout and invalid JSON. Assert the exact outbound payload, zero calls while disabled and no contact or secret leakage in every output.
- [ ] Test approval, rejection, consent, revocation, unauthorised Work edits, duplicate export, changed base, hold, withdrawal and purge. Add Playwright tests for new public data rules or filters. Rerun mobile tests if UI changes. Inspect the built site and release diff for private content. Obtain independent review of privacy, access boundaries, costs and publication before activation.
- [ ] Owner pilot in order — isolated synthetic sheets, one owner-selected Gmail message, dry-run reviewer, one approved synthetic AI request, one end-to-end recommendation, rejection and removal, then opt-in scheduling. Verify with the PC off across several trigger intervals. Verify backlog recovery after disabling the reviewer. Do not publish test content. Record only non-sensitive results.
- [ ] Rollback — turn off AI, remove its trigger, revoke the provider token and Work access, disable release credentials, preserve private pending work. For a full stop run the owner's `shutdown()` and verify both projects' trigger lists. It cannot stop a separate reviewer project. Reconcile pending work before restarting. Keep the last safe public release, respecting any later withdrawals.
- [ ] Finish by updating the README, plan index, activation guide, moderation, budget and runbook. Report commit, tests, unresolved owner choices, enabled services, verified quotas and rollback rehearsal. Mark implementation, owner pilot and production activation separately.

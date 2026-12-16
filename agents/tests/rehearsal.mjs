#!/usr/bin/env node
// Local end-to-end rehearsal of plan 001 with synthetic data only (package G).
// Mock Gmail → Apps Script intake → queue processor → REST gateway + MCP → owner review → export.
// Run: node agents/tests/rehearsal.mjs        (prints each step; exits non-zero on any failed check)
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createWorld } from '../gmail/test/mocks.mjs';
import { rowsToDrafts } from '../gmail/bridge.mjs';
import { messages, dstMessages, PLACES } from '../contracts/fixtures/messages.mjs';
import { makeEngine, Clock } from '../queue/testkit.mjs';
import { IdentityStore, mintIdentity, revokeIdentity } from '../permissions/identities.mjs';
import { createService } from '../gateway/service.mjs';
import { createGateway } from '../gateway/server.mjs';
import { createQueueAdapter } from '../gateway/adapters/queue.mjs';
import { createRestBackend } from '../mcp/backends.mjs';
import { handleMessage } from '../mcp/server.mjs';
import { proposeAnonymised, buildExport, RemovalRegistry, writeExportFile } from '../moderation/index.mjs';

const root = p => fileURLToPath(new URL(`../../${p}`, import.meta.url));
const json = v => JSON.parse(JSON.stringify(v));

export async function runRehearsal({ log = () => {} } = {}) {
  const report = { steps: [], checks: 0 };
  const step = (name, detail = '') => { report.steps.push(name); log(`✔ ${name}${detail ? ' · ' + detail : ''}`); };
  const check = (cond, msg) => { assert.ok(cond, msg); report.checks++; };

  const places = JSON.parse(readFileSync(root('public/data/places.json'), 'utf8'));
  const placeIds = new Set((Array.isArray(places) ? places : places.places).map(p => p.id));
  const commentsBefore = readFileSync(root('data/comments.json'), 'utf8');

  // 1 · Intake while the "computer is off": Apps Script keeps collecting; nothing local runs.
  const t0 = Date.parse('2026-05-10T08:00:00Z');
  const world = createWorld({ messages, now: t0 + 20 * 3600000, places: [...Object.values(PLACES)] });
  world.owner.setup();
  for (let h = 0; h < 4; h++) { world.ctx.intakeRun(); world.clock.t += 15 * 60000; }
  const intakeRows = world.intake().body();
  check(intakeRows.length === messages.length, 'every fixture indexed once');
  check(world.state.triggers.length === 1, 'exactly one trigger');
  step('intake ran unattended', `${intakeRows.length} index rows, 1 trigger`);

  // 2 · Computer comes back after 26 h: bridge rows into the queue and process.
  const clock = new Clock('2026-05-11T10:00:00.000Z');
  const k = makeEngine({ clock, placeIds, agents: ['codex-agent', 'claude-agent', 'reader-1'] });
  const drafts = rowsToDrafts(intakeRows);
  const ing = k.engine.ingest(drafts);
  check(ing.created === drafts.length && k.engine.ingest(drafts).duplicate === drafts.length, 'ingest is idempotent');
  await k.engine.process();
  check(k.owner.openRemovals().length === 2, 'two removal requests escalated');
  step('queue restored after outage', `${ing.created} tasks, ${k.owner.openRemovals().length} removal requests waiting for the owner`);

  // 3 · Gateway + identities (credentials live outside the repository).
  const dir = mkdtempSync(join(tmpdir(), 'pp-rehearsal-'));
  const file = join(dir, 'identities.json');
  const tokens = { codex: mintIdentity(file, { agentId: 'codex-agent' }), claude: mintIdentity(file, { agentId: 'claude-agent' }), reader: mintIdentity(file, { agentId: 'reader-1', role: 'reader' }) };
  const gwLogs = [];
  const gw = createGateway({ service: createService({ adapter: createQueueAdapter(k.engine) }), identities: new IdentityStore(file), log: e => gwLogs.push(e) });
  const { port } = await gw.listen();
  const url = `http://127.0.0.1:${port}`;
  const rest = createRestBackend({ baseUrl: url, token: tokens.codex });           // "Codex": REST adapter
  const mcpBackend = createRestBackend({ baseUrl: url, token: tokens.claude });    // "Claude": MCP → gateway
  const wire = [];                                                                  // everything agents received, for the privacy sweep
  for (const b of [rest, mcpBackend]) { const orig = b.call.bind(b); b.call = async (...a) => { const r = await orig(...a); wire.push(JSON.stringify(r)); return r; }; }
  const mcp = async (name, args) => { const m = await handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, { backend: mcpBackend }); return m.result.structuredContent; };
  const opResult = async (get, id) => (await get('get_operation', { operationId: id })).operation.result;
  const getRest = async (n, a) => (await rest.call(n, a)).body;

  let exportPath, exportOut;
  try {
    const list = (await rest.call('list_pending_contributions', {})).body.tasks;
    check(list.length > 0 && list.every(t => t.text === null && !('messageId' in t)), 'agents see metadata only');
    const target = list.find(t => t.placeId === PLACES.a && t.observations.shade === 'no') ?? list[0];

    // 4 · Competing claims through two different transports.
    const a = await rest.call('claim_contribution', { taskId: target.taskId, idempotencyKey: 'rehearsal-claim-A' });
    const b = await mcp('claim_contribution', { taskId: target.taskId, idempotencyKey: 'rehearsal-claim-B' });
    await k.engine.process();
    const ra = await opResult(getRest, a.body.operationId);
    const results = [ra.outcome, (await mcpBackend.call('get_operation', { operationId: b.operationId })).body.operation.result.outcome].sort();
    check(results.join() === 'accepted,rejected', 'exactly one claim wins');
    const winnerIsCodex = ra.outcome === 'accepted';
    step('competing claims', `winner: ${winnerIsCodex ? 'codex-agent (REST)' : 'claude-agent (MCP)'}`);
    const wb = winnerIsCodex ? rest : mcpBackend;
    const wonClaim = winnerIsCodex ? ra.claim : (await mcpBackend.call('get_operation', { operationId: b.operationId })).body.operation.result.claim;

    // 5 · Owner authorises an anonymised text; agent proposes a revision; owner approves; export.
    const cand = proposeAnonymised('O escorrega fica ao sol à tarde. Contacto: ana.exemplo@example.invalid 912 345 678');
    check(cand.status === 'pending_owner_approval' && !cand.candidate.includes('example.invalid'), 'candidate only, redacted');
    k.owner.authoriseText(target.taskId, 'O escorrega fica ao sol à tarde.');
    await k.engine.process();
    check((await wb.call('get_contribution', { taskId: target.taskId })).body.task.text === 'O escorrega fica ao sol à tarde.', 'text visible only after owner approval');
    const sub = await wb.call('submit_for_review', { taskId: target.taskId, version: wonClaim.version, claimId: wonClaim.claimId, idempotencyKey: 'rehearsal-rev-0001', revisedText: 'O escorrega fica ao sol à tarde; convém levar chapéu.', rationale: 'Clarify.' });
    await k.engine.process();
    check((await wb.call('get_operation', { operationId: sub.body.operationId })).body.operation.result.outcome === 'accepted', 'proposal accepted');
    check((await wb.call('get_operation', { operationId: sub.body.operationId })).status === 200, 'owner of the operation can read it');
    const other = winnerIsCodex ? mcpBackend : rest;
    check((await other.call('get_operation', { operationId: sub.body.operationId })).status === 404, 'another agent cannot read it');
    k.owner.startReview(target.taskId);
    const record = k.owner.approve(target.taskId);
    k.owner.close(target.taskId);
    step('review path', 'authorise text → propose → owner approves');

    // 6 · Rejection path.
    const second = (await rest.call('list_pending_contributions', {})).body.tasks.find(t => t.taskId !== target.taskId);
    const c2 = await rest.call('claim_contribution', { taskId: second.taskId, idempotencyKey: 'rehearsal-claim-C' });
    await k.engine.process();
    const cl2 = (await rest.call('get_operation', { operationId: c2.body.operationId })).body.operation.result.claim;
    const p2 = await rest.call('propose_place_update', { taskId: second.taskId, version: cl2.version, claimId: cl2.claimId, idempotencyKey: 'rehearsal-prop-0002', action: 'no_change', rationale: 'No evidence found.', sources: [] });
    await k.engine.process();
    check((await rest.call('get_operation', { operationId: p2.body.operationId })).body.operation.result.outcome === 'accepted', 'second proposal accepted');
    k.owner.startReview(second.taskId); k.owner.reject(second.taskId, 'not useful'); k.owner.close(second.taskId);
    check(k.owner.approvedRecords().length === 1, 'only the approved record is exportable');
    step('rejection path');

    // 7 · Expired claim.
    const third = (await rest.call('list_pending_contributions', {})).body.tasks[0];
    const c3 = await rest.call('claim_contribution', { taskId: third.taskId, idempotencyKey: 'rehearsal-claim-D', ttlMinutes: 5 });
    await k.engine.process();
    const cl3 = (await rest.call('get_operation', { operationId: c3.body.operationId })).body.operation.result.claim;
    clock.advanceMinutes(6);
    const p3 = await rest.call('propose_place_update', { taskId: third.taskId, version: cl3.version, claimId: cl3.claimId, idempotencyKey: 'rehearsal-prop-0003', action: 'no_change', rationale: 'Late.', sources: [] });
    await k.engine.process();
    check((await rest.call('get_operation', { operationId: p3.body.operationId })).body.operation.result.code === 'claim_expired', 'expired claim rejected');
    step('claim expiry');

    // 8 · Removal request on the approved place suspends export until the owner resolves it.
    const removals = new RemovalRegistry(k.owner.openRemovals().map(r => ({ placeId: r.placeId, taskId: r.taskId, openedAtUtc: r.openedAtUtc, status: 'open' })));
    const approved = k.owner.approvedRecords();
    const blocked = buildExport({ approved, placeIds, removals });
    check(removals.isSuspended(PLACES.a) && !blocked.comments[PLACES.a] && blocked.suspended.includes(PLACES.a), 'removal suspends export');
    const removalTask = k.owner.openRemovals().find(r => r.placeId === PLACES.a);
    k.owner.resolveRemoval(removalTask.taskId, 'kept');
    removals.resolve(removalTask.taskId, 'kept', clock.now().toISOString());
    const openElsewhere = k.owner.openRemovals();
    for (const r of openElsewhere) { k.owner.resolveRemoval(r.taskId, 'kept'); removals.resolve(r.taskId, 'kept', clock.now().toISOString()); }
    const out = buildExport({ approved, placeIds, removals, existing: {} });
    check(out.comments[PLACES.a]?.length === 1 && out.rejected.length === 0, 'export resumes after resolution');
    const prepareCommunity = await (await import('../moderation/site-compat.mjs')).loadPrepareCommunity();
    prepareCommunity(places, {}, out.comments);
    exportPath = join(dir, 'comments.export.json');
    writeExportFile(exportPath, out.comments);
    check(readFileSync(root('data/comments.json'), 'utf8') === commentsBefore, 'rehearsal never touches data/comments.json');
    const publishedBefore = out.comments;
    step('removal and export', `diff: +${out.diff.added.length} −${out.diff.removed.length}; accepted by scripts/community.mjs`);

    // 8b · A removal resolved as "removed" withdraws the place's comments, and they stay gone on every later export.
    const again = draft => k.engine.ingest([draft]);
    again({ messageId: 'rehearsal-rem-0001', taskId: 'tsk_rehearsalrm1', threadId: 'rehearsal-th-1', receivedAtUtc: clock.now().toISOString(), placeId: PLACES.a, type: 'removal', priority: 0,
      status: 'new', reason: 'ok', lang: 'pt', flags: ['removal_request'], observations: { parking: 'unknown', shade: 'unknown', stroller: 'unknown', cafe: 'unknown' } });
    await k.engine.process();
    const reg2 = new RemovalRegistry(k.owner.removals());
    const held = buildExport({ approved: k.owner.approvedRecords(), placeIds, removals: reg2, existing: publishedBefore });
    check(held.suspended.includes(PLACES.a) && !held.comments[PLACES.a], 'new removal request suspends the place again');
    k.owner.resolveRemoval('tsk_rehearsalrm1', 'removed');
    check(k.owner.approvedRecords().length === 0 && k.owner.withdrawnPlaces().join() === PLACES.a, 'decisions withdrawn');
    const reg3 = new RemovalRegistry(k.owner.removals());
    const gone = buildExport({ approved: k.owner.approvedRecords(), placeIds, removals: reg3, existing: publishedBefore });
    check(!gone.comments[PLACES.a] && gone.diff.removed.length === 1 && gone.diff.added.length === 0 && gone.withdrawn.includes(PLACES.a), 'published comment removed from the proposal');
    const gone2 = buildExport({ approved: k.owner.approvedRecords(), placeIds, removals: reg3, existing: gone.comments });
    check(JSON.stringify(gone2.comments) === JSON.stringify(gone.comments) && !gone2.diff.added.length && !gone2.diff.removed.length, 'second export is identical (idempotent)');
    const stale = buildExport({ approved: [record], placeIds, removals: reg3, existing: publishedBefore });
    check(!stale.comments[PLACES.a], 'even the old approval record, if replayed, does not bring it back');
    exportOut = gone.comments;
    step('removal resolved as removed', 'comment withdrawn; later exports stay clean');

    // 9 · Revocation and rollback.
    revokeIdentity(file, 'codex-agent');
    const later = new Date(Date.now() + 10000); (await import('node:fs')).utimesSync(file, later, later);
    check((await rest.call('list_pending_contributions', {})).status === 401, 'revoked credentials rejected');
    world.ctx.shutdown();
    check(world.state.triggers.length === 0 && json(world.ctx.intakeRun()).skipped === 'disabled', 'triggers removed, intake disabled');
    k.work.revoke('service:gateway');
    check((await mcpBackend.call('list_pending_contributions', {})).status === 503, 'work sheet access removed');
    check(k.owner.pendingReview().length >= 0 && k.control.rawTab('tasks').length === drafts.length + 1, 'private queue preserved for reconciliation');
    step('revocation and rollback');

    // 10 · Privacy sweep over everything any component could have stored or emitted: work sheet, gateway logs, the Intake/Places/Status
    //      sheets, both export files and everything the agents received over REST and MCP. Senders, headers and bodies must appear nowhere.
    writeExportFile(join(dir, 'comments.after-removal.json'), exportOut);
    const intakeDump = JSON.stringify([...world.state.sheets.values()].map(s => s.data));
    const exportDump = readFileSync(exportPath, 'utf8') + readFileSync(join(dir, 'comments.after-removal.json'), 'utf8');
    const bodyLines = [...messages, ...dstMessages].flatMap(m => String(m.body ?? '').split('\n')).map(l => l.trim())
      .filter(l => l.length >= 12 && !/^\S+ · \S+$/.test(l) && !/escorrega/.test(l) && !/^(.)\1+$/.test(l));   // the approved text is meant to be visible
    const senders = [...new Set([...messages, ...dstMessages].map(m => m.from))];
    const secrets = ['example.invalid', 'visitante', 'Visitante', 'Tomás', 'evil.example', 'From:', 'Reply-To', 'Received:', ...senders, ...bodyLines, ...Object.values(tokens)];
    const scanned = { 'work sheet': JSON.stringify(k.work.tabs), 'gateway logs': JSON.stringify(gwLogs), 'Intake/Status sheets': intakeDump, 'export files': exportDump, 'REST/MCP output': wire.join('\n') };
    check(wire.length > 10 && intakeDump.length > 500 && exportDump.length > 50, 'sweep has something to scan');
    for (const [where, dump] of Object.entries(scanned)) for (const secret of secrets) check(!dump.includes(secret), `no ${secret.slice(0, 14)} in ${where}`);
    step('privacy sweep', Object.keys(scanned).join(', '));
  } finally { await gw.close(); }
  return report;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  runRehearsal({ log: console.log }).then(r => console.log(`\nrehearsal passed: ${r.steps.length} steps, ${r.checks} checks`)).catch(e => { console.error('REHEARSAL FAILED:', e.message); process.exit(1); });
}

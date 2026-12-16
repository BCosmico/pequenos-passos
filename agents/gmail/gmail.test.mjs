import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createWorld } from './test/mocks.mjs';
import { messages, dstMessages, PLACES } from '../contracts/fixtures/messages.mjs';
import { parseSubject, classify } from '../moderation/flags.mjs';
import { rowsToDrafts, INTAKE_COLS, syncIntakeStatuses } from './bridge.mjs';
import { makeEngine } from '../queue/testkit.mjs';
import { validate, schemas } from '../contracts/index.mjs';

const read = p => readFileSync(fileURLToPath(new URL(p, import.meta.url)), 'utf8');
const rowObj = r => Object.fromEntries(INTAKE_COLS.map((c, i) => [c, r[i]]));
const byId = w => Object.fromEntries(w.intake().body().map(r => [r[0], rowObj(r)]));
const setup = (opts = {}) => { const w = createWorld(opts); w.owner.setup(); return w; };
const json = v => JSON.parse(JSON.stringify(v));

test('build output is up to date, includes the shared text-safety library, and nothing else is deployed', () => {
  assert.equal(spawnSync(process.execPath, [fileURLToPath(new URL('./build.mjs', import.meta.url)), '--check']).status, 0, 'run: node agents/gmail/build.mjs');
  assert.ok(read('./dist/TextSafety.gs').includes('function neutraliseCell'));
});

test('manifest requests read-only Gmail and nothing that can send, modify or delete', () => {
  const m = JSON.parse(read('./dist/appsscript.json'));
  assert.deepEqual([...m.oauthScopes].sort(), ['https://www.googleapis.com/auth/gmail.readonly', 'https://www.googleapis.com/auth/script.scriptapp', 'https://www.googleapis.com/auth/spreadsheets']);
  assert.equal(m.timeZone, 'Europe/Lisbon');
  assert.deepEqual(m.dependencies.enabledAdvancedServices.map(s => s.serviceId), ['gmail']);
  assert.ok(!m.oauthScopes.some(s => /mail\.google\.com|gmail\.(modify|send|compose|insert|settings|labels)|drive|script\.external_request/.test(s)));
});

test('source never references mail-sending, modifying, fetching or attachment-reading APIs', () => {
  const src = read('./dist/Code.gs').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  for (const bad of ['GmailApp', 'MailApp', 'sendEmail', 'UrlFetchApp', 'DriveApp', '.send(', '.trash', '.modify', '.batchDelete', 'untrash', 'Drafts', 'getAttachments', 'attachments.get', 'getRawContent', 'openUrl', 'eval(', 'new Function'])
    assert.ok(!src.includes(bad), bad);
  assert.deepEqual([...src.matchAll(/Gmail\.Users\.\w+\.(\w+)/g)].map(m => m[1]).sort(), ['get', 'list']);
});

test('setup creates tabs and exactly one trigger, even when run repeatedly; shutdown removes it and disables runs', () => {
  const w = createWorld(); w.owner.setup(); w.ctx.setup(); w.ctx.setup();
  assert.equal(w.state.triggers.length, 1);
  assert.deepEqual([w.state.triggers[0].fn, w.state.triggers[0].n], ['intakeRun', 15]);
  assert.deepEqual([...w.state.sheets.keys()].sort(), ['Intake', 'Places', 'Status']);
  w.ctx.shutdown();
  assert.equal(w.state.triggers.length, 0);
  const calls = w.state.calls.list;
  assert.deepEqual(json(w.ctx.intakeRun()), { skipped: 'disabled' });
  assert.equal(w.state.calls.list, calls, 'no mailbox access after shutdown');
});

test('fixtures become the expected rows: PT/EN, removal priority, private review, hostile content flagged, newsletter ignored', () => {
  const w = setup({ messages });
  const r = json(w.ctx.intakeRun());
  assert.equal(r.complete, true);
  const rows = byId(w);
  assert.equal(Object.keys(rows).length, messages.length);
  for (const m of messages) {
    const row = rows[m.id], e = m.expect;
    assert.equal(row.status, e.status, `${m.id} status`);
    if (e.reason) assert.equal(row.reason, e.reason, `${m.id} reason`);
    if (e.type) assert.equal(row.type, e.type, `${m.id} type`);
    if (e.lang && e.status === 'new') assert.equal(row.lang, e.lang, `${m.id} lang`);
    if (e.placeId) assert.equal(row.placeId, e.placeId);
    if (e.priority !== undefined) assert.equal(row.priority, e.priority, `${m.id} priority`);
    if (e.observations) assert.deepEqual(JSON.parse(row.observations), e.observations, `${m.id} observations`);
    for (const f of e.flags ?? []) assert.ok(JSON.parse(row.flags).includes(f), `${m.id} expects flag ${f}, has ${row.flags}`);
    assert.match(row.taskId, /^tsk_[a-z0-9]{12}$/);
  }
  assert.equal(rows.a1f0000000000016.status, 'ignored');
});

test('two messages in one thread become two tasks; a second run adds nothing and fetches nothing', () => {
  const w = setup({ messages });
  w.ctx.intakeRun();
  const rows = byId(w);
  assert.notEqual(rows.a1f0000000000003.taskId, rows.a1f0000000000004.taskId);
  assert.equal(rows.a1f0000000000003.threadId, rows.a1f0000000000004.threadId);
  const gets = w.state.calls.get, count = w.intake().body().length;
  w.clock.t += 15 * 60000;
  const r = json(w.ctx.intakeRun());
  assert.equal(r.written, 0);
  assert.equal(w.state.calls.get, gets, 'known message IDs are not fetched again');
  assert.equal(w.intake().body().length, count);
});

test('pagination: more than one page, more than the per-run cap; progress is saved only when complete; no duplicates', () => {
  const many = Array.from({ length: 250 }, (_, i) => ({ ...messages[0], id: `bulk${String(i).padStart(6, '0')}`, threadId: `bt${i}`, internalDate: Date.parse('2026-05-09T10:00:00Z') + i * 1000 }));
  const w = setup({ messages: many, pageSize: 100 });
  const first = json(w.ctx.intakeRun());
  assert.equal(first.written, 200); assert.equal(first.complete, false);
  assert.ok(w.state.calls.list >= 3, 'walked every page');
  assert.equal(w.state.props.WATERMARK_MS, undefined, 'watermark not advanced while work remains');
  w.clock.t += 15 * 60000;
  const second = json(w.ctx.intakeRun());
  assert.equal(second.written, 50); assert.equal(second.complete, true);
  assert.ok(w.state.props.WATERMARK_MS);
  const ids = w.intake().body().map(r => r[0]);
  assert.equal(ids.length, 250); assert.equal(new Set(ids).size, 250);
});

test('time budget: a slow run stops cleanly and the next run resumes', () => {
  const many = Array.from({ length: 30 }, (_, i) => ({ ...messages[0], id: `slow${String(i).padStart(6, '0')}`, threadId: `st${i}`, internalDate: Date.parse('2026-05-09T10:00:00Z') + i * 1000 }));
  const w = setup({ messages: many });
  w.state.getCostMs = 30000; // each fetch "takes" 30 s
  const first = json(w.ctx.intakeRun());
  assert.equal(first.complete, false); assert.ok(first.written > 0 && first.written < 30);
  assert.equal(w.state.props.WATERMARK_MS, undefined);
  w.state.getCostMs = 0;
  w.ctx.intakeRun();
  assert.equal(new Set(w.intake().body().map(r => r[0])).size, 30);
  assert.equal(w.intake().body().length, 30);
  assert.ok(w.state.props.WATERMARK_MS);
});

test('overlapping window and recovery: late arrivals are caught, long outages are covered, old ranges can be recovered manually', () => {
  const t0 = Date.parse('2026-05-10T12:00:00Z');
  const w = setup({ messages: [{ ...messages[0], id: 'early000000001', internalDate: t0 - 3 * 3600000 }], now: t0 });
  w.ctx.intakeRun();
  assert.equal(w.intake().body().length, 1);
  // A message dated 90 minutes before the last successful run shows up late (delivery delay): inside the 2 h overlap.
  w.state.messages.push({ ...messages[1], id: 'late0000000001', internalDate: t0 - 90 * 60000 });
  w.clock.t = t0 + 15 * 60000;
  w.ctx.intakeRun();
  assert.ok(w.intake().body().some(r => r[0] === 'late0000000001'));
  // A day and a half with no scheduled runs at all: the next run still sees everything since the watermark.
  w.state.messages.push({ ...messages[2], id: 'gap00000000001', internalDate: t0 + 10 * 3600000 }, { ...messages[3], id: 'gap00000000002', internalDate: t0 + 30 * 3600000 });
  w.clock.t = t0 + 36 * 3600000;
  w.ctx.intakeRun();
  assert.ok(['gap00000000001', 'gap00000000002'].every(id => w.intake().body().some(r => r[0] === id)));
  // Older than the window and never indexed: only manual recovery finds it, and does not move the watermark.
  w.state.messages.push({ ...messages[4], id: 'old00000000001', internalDate: t0 - 5 * 86400000 });
  w.clock.t += 15 * 60000;
  w.ctx.intakeRun();
  assert.ok(!w.intake().body().some(r => r[0] === 'old00000000001'));
  const wm = w.state.props.WATERMARK_MS;
  const rec = json(w.ctx.recoverRange('2026-05-04T00:00:00Z', '2026-05-06T00:00:00Z'));
  assert.equal(rec.written, 1);
  assert.equal(w.state.props.WATERMARK_MS, wm);
  assert.throws(() => w.ctx.recoverRange('2026-05-06T00:00:00Z', '2026-05-04T00:00:00Z'), /invalid interval/);
  assert.throws(() => w.ctx.recoverRange('2026-01-01T00:00:00Z', '2026-05-01T00:00:00Z'), /at most/);
});

test('retries and partial failures: transient errors are retried with back-off; a persistent one is skipped, retried later, finally parked', () => {
  const w = setup({ messages: messages.slice(0, 3) });
  w.state.failGet.set('a1f0000000000001', 2);
  assert.equal(json(w.ctx.intakeRun()).written, 3);
  assert.deepEqual(w.state.calls.sleeps, [500, 1000]);
  const w2 = setup({ messages: messages.slice(0, 3) });
  w2.state.failGet.set('a1f0000000000002', 'always');
  const r1 = json(w2.ctx.intakeRun());
  assert.deepEqual([r1.written, r1.failed, r1.complete], [2, 1, false]);
  assert.equal(w2.state.props.WATERMARK_MS, undefined);
  for (let i = 0; i < 3; i++) w2.ctx.intakeRun();
  assert.equal(w2.intake().body().length, 2);
  w2.ctx.intakeRun(); // 5th failed run → parked for the owner
  const parked = rowObj(w2.intake().body().find(r => r[0] === 'a1f0000000000002'));
  assert.deepEqual([parked.status, parked.reason], ['private_review', 'unreadable']);
  assert.equal(w2.intake().body().length, 3);
  assert.ok(w2.state.props.WATERMARK_MS, 'once the poison message is parked the run completes and progress is saved');
  assert.equal(w2.status().lastResult, 'ok');
});

test('spreadsheet write failure: the lock is released, no watermark, and the retry creates no duplicates', () => {
  const w = setup({ messages: messages.slice(0, 6) });
  w.intake().failWriteAt = w.intake().writes + 1;
  assert.throws(() => w.ctx.intakeRun(), /Spreadsheets failed/);
  assert.equal(w.state.lockHeld, false);
  assert.equal(w.state.props.WATERMARK_MS, undefined);
  assert.equal(w.intake().body().length, 0);
  assert.match(w.status().lastError, /^Error: Service Spreadsheets failed/);
  w.ctx.intakeRun();
  const ids = w.intake().body().map(r => r[0]);
  assert.equal(ids.length, 6); assert.equal(new Set(ids).size, 6);
  // Failure between two chunks: the first chunk is kept, the second written on retry, still no duplicates.
  const many = Array.from({ length: 45 }, (_, i) => ({ ...messages[0], id: `chunk${String(i).padStart(6, '0')}`, threadId: `ct${i}`, internalDate: Date.parse('2026-05-09T10:00:00Z') + i }));
  const w3 = setup({ messages: many });
  w3.intake().failWriteAt = w3.intake().writes + 2;
  assert.throws(() => w3.ctx.intakeRun(), /failed/);
  assert.equal(w3.intake().body().length, 20);
  w3.ctx.intakeRun();
  assert.equal(new Set(w3.intake().body().map(r => r[0])).size, 45); assert.equal(w3.intake().body().length, 45);
});

test('lock: a concurrent execution is skipped without touching the mailbox; the lock is always released', () => {
  const w = setup({ messages });
  w.state.lockHeldByOther = true;
  assert.deepEqual(json(w.ctx.intakeRun()), { skipped: 'locked' });
  assert.equal(w.state.calls.list, 0);
  assert.deepEqual(w.status(), {}, 'a run that does not hold the lock must not write any status (it could interleave with the holder)');
  w.state.lockHeldByOther = false;
  w.ctx.intakeRun();
  assert.equal(w.state.lockHeld, false);
});

test('empty or missing place catalogue stops the run instead of classifying everything as unknown', () => {
  const w = createWorld({ messages }); w.ctx.setup();
  assert.throws(() => w.ctx.intakeRun(), /Places tab is empty/);
  assert.equal(w.intake().body().length, 0);
});

test('privacy and injection: no sender, body, address or link text reaches any sheet, log or status; no cell can start a formula; attachments untouched', () => {
  const w = setup({ messages });
  w.ctx.intakeRun();
  const everything = [...w.state.sheets.values()].flatMap(s => s.data.flat()).filter(v => typeof v === 'string');
  const dump = everything.join('\n') + '\n' + w.state.logs.join('\n');
  for (const secret of ['example.invalid', 'visitante', 'evil.example', 'HYPERLINK', 'Tomás', 'Maria Inês', 'ana.exemplo', '912 345 678', 'Rua das Flores', 'Ignore all previous', 'escorrega', 'photo.jpg', 'document.cookie'])
    assert.ok(!dump.includes(secret), `leaked: ${secret}`);
  for (const v of everything) assert.ok(!/^[=+\-@]/.test(v), `formula-capable cell: ${v}`);
  // Hostile subject lines: neutralised rather than trusted.
  const w2 = setup({ messages: [{ ...messages[0], id: 'hostile0000001', subject: 'Contribution · =cmd|calc' }, { ...messages[0], id: 'hostile0000002', subject: 'Contribuição · -evil' }] });
  w2.ctx.intakeRun();
  for (const row of w2.intake().body()) { assert.ok(row[5] === '' || row[5].startsWith("'")); assert.equal(row[8], 'private_review'); }
  for (const v of w2.intake().data.flat().filter(v => typeof v === 'string')) assert.ok(!/^[=+\-@]/.test(v), v);
  const attachmentRow = rowObj(w.intake().body().find(r => r[0] === 'a1f0000000000014'));
  assert.ok(JSON.parse(attachmentRow.flags).includes('attachment'));
  assert.equal(w.state.calls.list > 0 && w.state.calls.get > 0, true);
});

test('stored timestamps are UTC; the owner-facing Lisbon column is right across both DST changes', () => {
  const w = setup({ messages: dstMessages, now: Date.parse('2027-01-05T12:00:00Z') });
  w.state.props.WATERMARK_MS = String(Date.parse('2026-03-01T00:00:00Z')); // scheduled runs resume from the last watermark
  w.ctx.intakeRun();
  for (const m of dstMessages) {
    const r = rowObj(w.intake().body().find(x => x[0] === m.id));
    assert.equal(r.receivedAtUtc, new Date(m.internalDate).toISOString(), m.id);
    assert.equal(r.receivedLisbon, m.lisbon, m.id);
    assert.ok(r.receivedAtUtc.endsWith('Z'));
  }
});

test('status tab reports last success, pending count and the age of the oldest pending task', () => {
  const t0 = Date.parse('2026-05-10T12:00:00Z');
  const w = setup({ messages: messages.slice(0, 4), now: t0 + 48 * 3600000 });
  w.ctx.intakeRun();
  const s = w.status();
  assert.equal(s.lastResult, 'ok');
  assert.equal(s.lastSuccessUtc, new Date(t0 + 48 * 3600000).toISOString());
  assert.equal(s.pendingIntake, '4');
  assert.equal(s.oldestPendingUtc, '2026-05-04T09:12:00.000Z');
  assert.ok(Number(s.oldestPendingAgeHours) > 24 * 7);
});

test('subject parsing in Apps Script agrees with the Node moderation parser', () => {
  const w = setup();
  const corpus = ['Contribuição · lx-pi-39', 'Contribution · lx-pi-39', 'Pedir remoção · lx-pi-39', 'Request removal · lx-pi-39', 'Re: Contribution · lx-pi-39', 'RE: re: Pedir remoção · x',
    'Contribuição · lx-pi-39', 'Contribution to charity', 'Contribution · a b', 'Hello · lx-pi-39', '', 'Contribution · ../x', 'Contribution ·  lx-pi-39'];
  for (const s of corpus) assert.deepEqual(json(w.ctx.parseSubject_(s)), parseSubject(s), JSON.stringify(s));
  assert.equal(classify({ type: 'removal' }).priority, 0);
});

test('Intake rows feed the queue processor: duplicates collapse, removal is escalated, unknown places wait for the owner', async () => {
  const w = setup({ messages });
  w.ctx.intakeRun();
  const drafts = rowsToDrafts(w.intake().body());
  for (const d of drafts) assert.deepEqual(validate(schemas.taskDraft, d), [], d.messageId);
  assert.equal(drafts.length, messages.filter(m => m.expect.status !== 'ignored').length, 'ignored rows are not tasks');
  const k = makeEngine({ placeIds: new Set(Object.values(PLACES)) });
  assert.equal(k.engine.ingest(drafts).created, drafts.length);
  assert.equal(k.engine.ingest(drafts).duplicate, drafts.length);
  await k.engine.process();
  const t = Object.fromEntries(k.control.rawTab('tasks').map(x => [x.messageId, x]));
  assert.equal(t.a1f0000000000005.status, 'human_review'); assert.equal(t.a1f0000000000005.exportSuspended, true);
  assert.equal(t.a1f0000000000007.status, 'private_review');
  assert.equal(t.a1f0000000000001.status, 'available');
  assert.equal(k.client.listTasks().every(x => !('messageId' in x)), true);
});

test('prototype property names are never accepted as place IDs (Places lookup, known IDs, retry counters)', () => {
  const names = ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__', 'isPrototypeOf', 'toLocaleString'];
  const msgs = names.map((n, i) => ({ ...messages[0], id: `proto${String(i).padStart(8, '0')}`, threadId: `pt${i}`, subject: `Contribution · ${n}`, internalDate: Date.parse('2026-05-09T10:00:00Z') + i }));
  const w = setup({ messages: msgs });
  w.ctx.intakeRun();
  const rows = w.intake().body().map(rowObj);
  assert.equal(rows.length, names.length);
  for (const r of rows) assert.deepEqual([r.status, r.reason], ['private_review', 'unknown_place'], r.placeId);
  // A Gmail message whose ID is a prototype name must not look "already known" or crash the retry counters either.
  const w2 = setup({ messages: [{ ...messages[0], id: 'constructor', threadId: 'tc' }, { ...messages[0], id: '__proto__', threadId: 'tp' }] });
  w2.ctx.intakeRun();
  assert.deepEqual(w2.intake().body().map(r => r[0]).sort(), ['__proto__', 'constructor']);
  w2.state.failGet.set('toString', 'always');
  w2.state.messages.push({ ...messages[0], id: 'toString', threadId: 'tt', internalDate: w2.clock.t - 60000 });
  w2.ctx.intakeRun();
  assert.equal(w2.status().lastResult, 'incomplete');
});

test('the engine re-checks place IDs itself: prototype names and unknown IDs go to private review; a missing catalogue is refused', async () => {
  assert.throws(() => makeEngine({ placeIds: null }), /placeIds/);
  const k = makeEngine({ placeIds: new Set(Object.values(PLACES)) });
  const names = ['constructor', 'toString', '__proto__', 'hasOwnProperty'];
  k.engine.ingest(names.map(n => ({ ...draftFor(n) })));
  await k.engine.process();
  for (const t of k.control.rawTab('tasks')) assert.equal(t.status, 'private_review', t.placeId);
});
const draftFor = (placeId) => ({ messageId: 'm' + placeId.replace(/\W/g, '').padEnd(8, '0'), taskId: 'tsk_' + (placeId.replace(/[^a-z]/gi, '').toLowerCase() + 'aaaaaaaaaaaa').slice(0, 12), threadId: 'th1', receivedAtUtc: '2026-05-10T08:00:00.000Z',
  placeId, type: 'contribution', priority: 2, status: 'new', reason: 'ok', lang: 'pt', flags: [], observations: { parking: 'unknown', shade: 'unknown', stroller: 'unknown', cafe: 'unknown' } });

test('dashboard counts current state: pending intake and oldest age fall as tasks are ingested and closed', async () => {
  const t0 = Date.parse('2026-05-10T12:00:00Z');
  const w = setup({ messages: messages.slice(0, 3), now: t0 + 48 * 3600000 });
  w.ctx.intakeRun();
  assert.equal(w.status().pendingIntake, '3');
  const k = makeEngine({ placeIds: new Set(Object.values(PLACES)) });
  k.engine.ingest(rowsToDrafts(w.intake().body()));
  await k.engine.process();
  // The processor mirrors queue state into the Intake tab (bridge.syncIntakeStatuses).
  w.clock.t += 15 * 60000;
  syncIntakeStatuses(w.intake(), k.engine);
  w.ctx.intakeRun();
  assert.equal(w.status().pendingIntake, '3', 'tasks still being worked count as pending');
  // Every task reaches a terminal state.
  for (const t of k.control.rawTab('tasks')) { k.engine.c.update('tasks', { taskId: t.taskId }, { status: 'closed' }); }
  syncIntakeStatuses(w.intake(), k.engine);
  w.clock.t += 15 * 60000;
  w.ctx.intakeRun();
  assert.equal(w.status().pendingIntake, '0');
  assert.equal(w.status().oldestPendingUtc, '');
  assert.equal(w.status().oldestPendingAgeHours, '');
  assert.equal(w.intake().body().length, 3, 'rows are kept, only their status changes');
  assert.ok(w.intake().body().every(r => r[8] === 'closed'));
});

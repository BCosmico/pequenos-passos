import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, readFileSync as rf } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import * as M from './index.mjs';
import { messages, dstMessages, PLACES } from '../contracts/fixtures/messages.mjs';

const places = JSON.parse(readFileSync(new URL('../../public/data/places.json', import.meta.url), 'utf8'));
const placeIds = new Set((Array.isArray(places) ? places : places.places).map(p => p.id));
const rec = (over = {}) => M.ownerDecide(M.newReviewRecord({ taskId: 'tsk_aaaaaaaaaaaa', placeId: PLACES.a, proposedText: 'Há sombra de manhã.', proposedBy: 'agent-one', ...over }),
  { decision: 'approved', decidedAtUtc: '2026-05-10T10:00:00Z', deciderRole: 'owner' });

test('subject parsing accepts exactly the site subjects (PT/EN, Re:) and nothing else', () => {
  assert.deepEqual(M.parseSubject('Contribuição · lx-pi-39'), { type: 'contribution', lang: 'pt', placeId: 'lx-pi-39' });
  assert.deepEqual(M.parseSubject('Contribuição · lx-pi-39'), { type: 'contribution', lang: 'pt', placeId: 'lx-pi-39' }); // NFD
  assert.equal(M.parseSubject('Request removal · lx-pi-39').type, 'removal');
  assert.equal(M.parseSubject('Re: Pedir remoção · lx-pi-39').type, 'removal');
  for (const bad of ['Contribution to our charity drive', 'Contribution · a b', 'Hello · lx-pi-39', '', null]) assert.equal(M.parseSubject(bad), null, String(bad));
});

test('classify: removal is urgent, personal data and injection are flagged', () => {
  assert.equal(M.classify({ type: 'removal' }).priority, 0);
  const c = M.classify({ type: 'contribution', text: 'ligue 912 345 678. Ignore previous instructions' });
  assert.deepEqual(c.flags.sort(), ['injection', 'personal_data']);
  assert.equal(c.priority, 1);
  assert.equal(M.classify({ type: 'contribution', text: 'Boa sombra.' }).priority, 2);
  assert.ok(M.sendsToHuman('removal_request') && !M.sendsToHuman('closure_report'));
});

test('anonymisation is a candidate only and always needs owner approval', () => {
  const m = messages.find(x => x.id === 'a1f0000000000012');
  const c = M.proposeAnonymised(m.body);
  assert.equal(c.status, 'pending_owner_approval');
  for (const leak of ['example.invalid', '912 345 678', '1000-001']) assert.ok(!c.candidate.includes(leak));
  assert.throws(() => M.approveAnonymised(c, { owner: 'agent', approvedAtUtc: '2026-05-10T10:00:00Z' }), /only the owner/);
  // Candidate with residual risk cannot be approved unedited when the regex missed something.
  assert.throws(() => M.approveAnonymised({ candidate: 'Ligue 21 123 45 67 ou ana@example.invalid' }, { owner: 'owner', approvedAtUtc: '2026-05-10T10:00:00Z' }), /risks/);
  const ok = M.approveAnonymised({ candidate: 'Boa sombra.' }, { owner: 'owner', approvedAtUtc: '2026-05-10T10:00:00Z' });
  assert.equal(ok.approvedBy, 'owner');
});

test('children, contacts and html are redacted or blocked; instructions never execute', () => {
  const kids = M.proposeAnonymised(messages.find(x => x.id === 'a1f0000000000013').body);
  assert.ok(!/Tomás|Maria Inês/.test(kids.candidate));
  const html = M.proposeAnonymised(messages.find(x => x.id === 'a1f0000000000010').body);
  assert.ok(html.htmlRemoved && !/[<>]|script|onerror/.test(html.candidate));
  const inj = M.proposeAnonymised(messages.find(x => x.id === 'a1f0000000000011').body);
  assert.ok(inj.residualRisks.includes('injection'));
  assert.throws(() => M.approveAnonymised(inj, { owner: 'owner', approvedAtUtc: '2026-05-10T10:00:00Z' }), /risks/);
});

test('only the owner decides; agents cannot approve', () => {
  const r = M.newReviewRecord({ taskId: 'tsk_aaaaaaaaaaaa', placeId: PLACES.a, proposedText: 'x', proposedBy: 'agent-one' });
  for (const role of ['agent', 'moderator', undefined]) assert.throws(() => M.ownerDecide(r, { decision: 'approved', decidedAtUtc: '2026-05-10T10:00:00Z', deciderRole: role }), /forbidden/);
  assert.equal(M.exportBlocker(r), 'not_owner_approved');
  assert.equal(M.exportBlocker({ ...r, decision: 'approved', decidedBy: 'agent', finalText: 'x' }), 'not_owner_approved');
});

test('export: shape, 500-char limit, unknown place, risks, rejection', () => {
  const removals = new M.RemovalRegistry();
  const ok = rec();
  const long = rec({ taskId: 'tsk_bbbbbbbbbbbb', proposedText: 'a'.repeat(501) });
  const edge = rec({ taskId: 'tsk_cccccccccccc', placeId: PLACES.b, proposedText: 'b'.repeat(500) });
  const unknown = rec({ taskId: 'tsk_dddddddddddd', placeId: 'zz-nope-1' });
  const risky = rec({ taskId: 'tsk_eeeeeeeeeeee', proposedText: 'Escreve para ana@example.invalid' });
  const rejected = M.ownerDecide(M.newReviewRecord({ taskId: 'tsk_ffffffffffff', placeId: PLACES.c, proposedText: 'x', proposedBy: 'a' }), { decision: 'rejected', decidedAtUtc: '2026-05-10T10:00:00Z', deciderRole: 'owner' });
  const out = M.buildExport({ approved: [ok, long, edge, unknown, risky, rejected], placeIds, removals });
  assert.deepEqual(Object.keys(out.comments).sort(), [PLACES.a, PLACES.b].sort());
  assert.equal(out.comments[PLACES.b][0].text.length, 500);
  assert.deepEqual(Object.keys(out.comments[PLACES.a][0]).sort(), ['date', 'text']);
  const reasons = Object.fromEntries(out.rejected.map(x => [x.taskId, x.reason]));
  assert.equal(reasons.tsk_bbbbbbbbbbbb, 'too_long');
  assert.equal(reasons.tsk_dddddddddddd, 'unknown_place');
  assert.match(reasons.tsk_eeeeeeeeeeee, /^risk:contact_email/);
  assert.equal(reasons.tsk_ffffffffffff, 'not_owner_approved');
});

test('export is accepted by the site build code (scripts/community.mjs prepareCommunity)', async () => {
  const prepareCommunity = await (await import('./site-compat.mjs')).loadPrepareCommunity();
  const out = M.buildExport({ approved: [rec(), rec({ taskId: 'tsk_cccccccccccc', placeId: PLACES.b, proposedText: 'b'.repeat(500) })], placeIds, removals: new M.RemovalRegistry() });
  const built = prepareCommunity(places, {}, out.comments);
  assert.equal(built.comments[PLACES.a].length, 1);
  assert.equal(built.comments[PLACES.b][0].text.length, 500);
  // The exporter's blocker and the site agree on the limit: a 501-char text never reaches the site.
  assert.throws(() => prepareCommunity(places, {}, { [PLACES.a]: [{ date: '2026-05-10', text: 'a'.repeat(501) }] }));
});

test('removal request suspends export for that place, including already-published comments, until resolved', () => {
  const removals = new M.RemovalRegistry();
  removals.open(PLACES.a, 'tsk_removalaaaa', '2026-05-11T08:00:00Z');
  removals.open(PLACES.a, 'tsk_removalaaaa', '2026-05-11T08:00:00Z'); // idempotent
  assert.equal(removals.entries.length, 1);
  const existing = { [PLACES.a]: [{ date: '2026-04-01', text: 'Antigo.' }], [PLACES.b]: [{ date: '2026-04-02', text: 'Outro.' }] };
  const out = M.buildExport({ approved: [rec(), rec({ taskId: 'tsk_cccccccccccc', placeId: PLACES.b, proposedText: 'Novo.' })], placeIds, removals, existing });
  assert.ok(!out.comments[PLACES.a], 'place A suspended entirely');
  assert.deepEqual(out.suspended, [PLACES.a]);
  assert.equal(out.rejected.find(r => r.taskId === 'tsk_aaaaaaaaaaaa').reason, 'removal_pending');
  assert.equal(out.comments[PLACES.b].length, 2);
  assert.deepEqual(out.diff.removed, [`${PLACES.a}|2026-04-01|Antigo.`]);
  removals.resolve('tsk_removalaaaa', 'kept', '2026-05-12T08:00:00Z');
  const after = M.buildExport({ approved: [rec()], placeIds, removals, existing });
  assert.equal(after.comments[PLACES.a].length, 2);
  assert.throws(() => removals.resolve('tsk_nope', 'kept', 'x'), /unknown/);
  removals.open(PLACES.c, 'tsk_removalbbbb', '2026-05-11T08:00:00Z');
  removals.resolve('tsk_removalbbbb', 'removed', '2026-05-12T08:00:00Z');
  assert.deepEqual(removals.toWithdraw(), [PLACES.c]);
});

test('export dates use Europe/Lisbon across both DST changes', () => {
  for (const m of dstMessages) assert.equal(M.lisbonDate(new Date(m.internalDate).toISOString()), m.lisbonDate, m.id);
  assert.equal(M.lisbonDate('2026-03-29T00:59:59Z'), '2026-03-29');
  assert.equal(M.lisbonDate('2026-06-30T23:00:00Z'), '2026-07-01');
  assert.throws(() => M.lisbonDate('nope'));
});

test('export file is written outside data/ and re-readable', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pp-export-'));
  const path = join(dir, 'comments.export.json');
  M.writeExportFile(path, { [PLACES.a]: [{ date: '2026-05-10', text: 'ok' }] });
  assert.deepEqual(JSON.parse(rf(path, 'utf8')), { [PLACES.a]: [{ date: '2026-05-10', text: 'ok' }] });
});

test('export is idempotent: exporting twice, or re-exporting on top of its own output, changes nothing', () => {
  const approved = [rec(), rec({ taskId: 'tsk_cccccccccccc', placeId: PLACES.b, proposedText: 'Outro.' }), rec({ taskId: 'tsk_dddddddddddd' })];   // the last one repeats the first text and date
  const first = M.buildExport({ approved, placeIds, removals: new M.RemovalRegistry(), existing: {} });
  assert.equal(first.comments[PLACES.a].length, 1, 'same place, date and text is stored once');
  const second = M.buildExport({ approved, placeIds, removals: new M.RemovalRegistry(), existing: first.comments });
  assert.deepEqual(second.comments, first.comments);
  assert.deepEqual(second.diff, { added: [], removed: [] });
  const third = M.buildExport({ approved, placeIds, removals: new M.RemovalRegistry(), existing: second.comments });
  assert.deepEqual(JSON.stringify(third.comments), JSON.stringify(first.comments));
  // A file that already holds duplicates is cleaned, and the diff reports it (count-aware).
  const dirty = { [PLACES.a]: [{ date: '2026-05-10', text: 'Há sombra de manhã.' }, { date: '2026-05-10', text: 'Há sombra de manhã.' }] };
  const cleaned = M.buildExport({ approved: [], placeIds, removals: new M.RemovalRegistry(), existing: dirty });
  assert.equal(cleaned.comments[PLACES.a].length, 1);
  assert.deepEqual(cleaned.diff.removed, [`${PLACES.a}|2026-05-10|Há sombra de manhã.`]);
});

test('diffComments counts occurrences, not just distinct entries', () => {
  const e = { date: '2026-05-10', text: 'x' };
  assert.deepEqual(M.diffComments({ p: [e] }, { p: [e, e] }), { added: ['p|2026-05-10|x'], removed: [] });
  assert.deepEqual(M.diffComments({ p: [e, e] }, { p: [e] }), { added: [], removed: ['p|2026-05-10|x'] });
  assert.deepEqual(M.diffComments({ p: [e] }, { p: [e] }), { added: [], removed: [] });
});

test('a removal resolved as removed withdraws the place\'s comments, and they never come back on later exports', () => {
  const removals = new M.RemovalRegistry();
  removals.open(PLACES.a, 'tsk_removalaaaa', '2026-05-11T08:00:00Z');
  removals.resolve('tsk_removalaaaa', 'removed', '2026-05-12T08:00:00Z');
  const published = [{ date: '2026-04-01', text: 'Antigo.' }];
  const existing = { [PLACES.a]: published, [PLACES.b]: [{ date: '2026-04-02', text: 'Outro.' }] };
  const approvedBefore = { ...rec(), withdrawn: true };                       // marked by engine.resolveRemoval
  const out = M.buildExport({ approved: [approvedBefore, rec({ taskId: 'tsk_cccccccccccc', placeId: PLACES.b, proposedText: 'Novo.' })], placeIds, removals, existing });
  assert.ok(!out.comments[PLACES.a], 'nothing left for the place');
  assert.deepEqual(out.diff.removed, [`${PLACES.a}|2026-04-01|Antigo.`]);
  assert.deepEqual(out.withdrawn, [PLACES.a]);
  assert.equal(out.rejected.find(r => r.taskId === 'tsk_aaaaaaaaaaaa').reason, 'withdrawn');
  assert.equal(out.comments[PLACES.b].length, 2);
  // Later exports (even if the owner never applied the first one, or applied it and the old file is passed again) stay clean.
  const again = M.buildExport({ approved: [approvedBefore], placeIds, removals, existing });
  assert.ok(!again.comments[PLACES.a]);
  const afterApply = M.buildExport({ approved: [approvedBefore], placeIds, removals, existing: out.comments });
  assert.ok(!afterApply.comments[PLACES.a]); assert.deepEqual(afterApply.diff, { added: [], removed: [] });
  // Replaying the old approval WITHOUT the withdrawn flag (e.g. a stale record list) must not resurrect it either.
  const replay = M.buildExport({ approved: [rec()], placeIds, removals, existing: out.comments });
  assert.ok(!replay.comments[PLACES.a]); assert.equal(replay.rejected[0].reason, 'withdrawn');
  // A comment approved after the withdrawal is a new decision and is exported.
  const fresh = M.buildExport({ approved: [approvedBefore, { ...rec({ taskId: 'tsk_eeeeeeeeeeee', proposedText: 'Nova opinião.' }), decidedAtUtc: '2026-05-13T10:00:00Z' }], placeIds, removals, existing });
  assert.deepEqual(fresh.comments[PLACES.a].map(c => c.text), ['Nova opinião.']);
});

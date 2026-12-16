import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { validate, TOOLS, toolByName, matchRoute, knownPath, canTransition, STATES, TRANSITIONS,
  ROLES, capabilitiesFor, FORBIDDEN_FOR_AGENTS, textSafety as ts, schemas, LIMITS } from './index.mjs';
import { messages, dstMessages, PLACES } from './fixtures/messages.mjs';

const places = JSON.parse(readFileSync(new URL('../../public/data/places.json', import.meta.url), 'utf8'));
const ids = new Set((Array.isArray(places) ? places : places.places).map(p => p.id));

test('every schema file is versioned and parseable', () => {
  for (const f of readdirSync(new URL('./schemas/', import.meta.url))) {
    const s = JSON.parse(readFileSync(new URL(`./schemas/${f}`, import.meta.url), 'utf8'));
    assert.equal(s.schemaVersion, 1, f);
    assert.match(s.$id, /\/v1$/, f);
  }
});

test('fixture place IDs exist in the catalogue', () => {
  for (const id of Object.values(PLACES)) assert.ok(ids.has(id), id);
});

test('8 tools, unique names and routes, each capability granted to the moderator role', () => {
  assert.equal(TOOLS.length, 8);
  assert.equal(new Set(TOOLS.map(t => t.name)).size, 8);
  assert.equal(new Set(TOOLS.map(t => t.method + t.path)).size, 8);
  for (const t of TOOLS) { assert.ok(ROLES.moderator.includes(t.capability)); assert.equal(t.inputSchema.additionalProperties, false); }
  assert.deepEqual(matchRoute('POST', '/v1/tasks/tsk_abcdefghijkl/claim').tool.name, 'claim_contribution');
  assert.equal(matchRoute('DELETE', '/v1/tasks/x'), null);
  assert.ok(knownPath('/v1/tasks'));
});

test('tool schemas reject unknown fields, identities supplied by the model, bad ids and control chars', () => {
  const claim = toolByName('claim_contribution').inputSchema;
  const ok = { taskId: 'tsk_abcdefghijkl', idempotencyKey: 'key-0000001' };
  assert.deepEqual(validate(claim, ok), []);
  assert.ok(validate(claim, { ...ok, agentId: 'someone-else' }).length);
  assert.ok(validate(claim, { ...ok, actor: 'x' }).length);
  assert.ok(validate(claim, { ...ok, taskId: '../etc' }).length);
  assert.ok(validate(claim, { ...ok, ttlMinutes: 9999 }).length);
  assert.ok(validate(claim, JSON.parse('{"taskId":"tsk_abcdefghijkl","idempotencyKey":"key-0000001","__proto__":{"x":1}}')).length);
  const rev = toolByName('submit_for_review').inputSchema;
  const base = { taskId: 'tsk_abcdefghijkl', version: 2, claimId: 'clm_abcdefghijkl', idempotencyKey: 'key-0000002', revisedText: 'ok', rationale: 'ok' };
  assert.deepEqual(validate(rev, base), []);
  assert.ok(validate(rev, { ...base, revisedText: 'x'.repeat(501) }).length, '500-char limit');
  assert.ok(validate(rev, { ...base, revisedText: 'bad\u0000text' }).length, 'control chars');
  assert.ok(validate(rev, { ...base, revisedText: 'rtl‮text' }).length, 'bidi override');
});

test('state machine: agents cannot approve, reject or close; owner alone decides', () => {
  assert.ok(canTransition('human_review', 'approved', 'owner'));
  for (const to of ['approved', 'rejected', 'closed']) {
    for (const from of STATES) assert.ok(!canTransition(from, to, 'agent'), `${from}->${to}`);
    for (const from of STATES) assert.ok(!canTransition(from, to, 'system'), `${from}->${to}`);
  }
  assert.ok(canTransition('available', 'claimed', 'agent'));
  assert.ok(canTransition('claimed', 'available', 'system'));
  assert.ok(!canTransition('available', 'proposed', 'agent'));
  assert.deepEqual(Object.keys(TRANSITIONS).sort(), [...STATES].sort());
});

test('roles never carry owner/system capabilities', () => {
  for (const caps of Object.values(ROLES)) for (const c of caps) assert.ok(!/approve|publish|send|gmail|owner/.test(c), c);
  assert.deepEqual(capabilitiesFor('nobody'), []);
  assert.ok(FORBIDDEN_FOR_AGENTS.includes('approve'));
});

test('text safety: formulas are neutralised', () => {
  for (const s of ['=1+1', '+cmd', '-2+3', '@SUM(A1)', '\t=x', ' =x', ' =x', '\n=x']) {
    assert.ok(ts.neutraliseCell(s).startsWith("'"), JSON.stringify(s));
    assert.equal(ts.unneutraliseCell(ts.neutraliseCell(s)), s);
  }
  for (const s of ['Parque', '12', "it's", '']) assert.equal(ts.neutraliseCell(s), s);
});

test('text safety: HTML and entities are reduced to inert text', () => {
  const m = messages.find(x => x.id === 'a1f0000000000010');
  const { text, html } = ts.sanitizeText(m.body, 500);
  assert.ok(html);
  assert.ok(!/[<>]/.test(text), text);
  assert.ok(!/script|onerror|fetch/.test(text), text);
  assert.match(text, /Bom parque/);
});

test('text safety: risk detectors fire on hostile fixtures and stay quiet on benign ones', () => {
  for (const m of messages) {
    const risks = ts.detectRisks(m.body);
    for (const flag of m.expect.flags ?? []) {
      if (['removal_request', 'long_text', 'attachment'].includes(flag)) continue;
      assert.ok(risks.includes(flag), `${m.id} expected ${flag}, got ${risks}`);
    }
  }
  for (const benign of messages.slice(0, 4)) assert.deepEqual(ts.detectRisks(benign.body.split('\n\n')[1] ?? ''), [], benign.id);
});

test('redaction removes obvious identifiers but is never reported as complete', () => {
  const m = messages.find(x => x.id === 'a1f0000000000012');
  const { text, counts } = ts.redact(m.body);
  for (const leak of ['example.invalid', '912 345 678', '@ana_exemplo', '1000-001']) assert.ok(!text.includes(leak), leak);
  assert.ok(counts.email && counts.phone && counts.url);
  const child = ts.redact(messages.find(x => x.id === 'a1f0000000000013').body).text;
  assert.ok(!/Tomás|Maria Inês/.test(child), child);
});

test('synthetic corpus covers PT/EN, removal, same thread, unknown IDs, DST', () => {
  const langs = new Set(messages.map(m => m.expect.lang).filter(Boolean));
  assert.deepEqual([...langs].sort(), ['en', 'pt']);
  assert.ok(messages.some(m => m.expect.type === 'removal' && m.subject.startsWith('Pedir')));
  assert.ok(messages.some(m => m.expect.type === 'removal' && m.subject.startsWith('Request')));
  const threads = Object.values(Object.groupBy(messages, m => m.threadId)).filter(g => g.length > 1);
  assert.ok(threads.length >= 1);
  assert.ok(dstMessages.length >= 6);
  assert.ok(messages.every(m => m.from.includes('.invalid')));
  assert.equal(LIMITS.commentChars, 500);
  assert.ok(schemas.task.properties.text.nullableString);
});

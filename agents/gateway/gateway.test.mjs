import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { IdentityStore, mintIdentity, revokeIdentity } from '../permissions/identities.mjs';
import { createService } from './service.mjs';
import { createGateway } from './server.mjs';
import { createMockAdapter } from './adapters/mock.mjs';
import { createQueueAdapter } from './adapters/queue.mjs';
import { makeEngine, draft } from '../queue/testkit.mjs';
import { TOOLS } from '../contracts/index.mjs';

function raw(port, { method = 'GET', path = '/', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path, headers }, res => {
      let d = ''; res.on('data', c => d += c); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, json: d ? JSON.parse(d) : null }));
    });
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

async function start({ adapter, rate, maxBodyBytes } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'pp-gw-'));
  const file = join(dir, 'identities.json');
  const tokens = { a: mintIdentity(file, { agentId: 'agent-a' }), b: mintIdentity(file, { agentId: 'agent-b' }), r: mintIdentity(file, { agentId: 'reader-1', role: 'reader' }) };
  const logs = [];
  const gw = createGateway({ service: createService({ adapter }), identities: new IdentityStore(file), log: e => logs.push(e), rateLimitPerMinute: rate ?? 1000, maxBodyBytes });
  const { port } = await gw.listen();
  const call = (who, method, path, body, extra = {}) => raw(port, { method, path, body: body === undefined ? undefined : JSON.stringify(body),
    headers: { Authorization: `Bearer ${tokens[who] ?? who}`, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...extra } });
  return { gw, port, tokens, logs, call, file };
}

test('refuses to bind anywhere but loopback', () => {
  for (const host of ['0.0.0.0', '::', '192.168.1.10', 'localhost', 'example.org'])
    assert.throws(() => createGateway({ service: {}, identities: {}, host }), /loopback/);
});

test('authentication: missing, malformed, wrong and revoked credentials get 401; health is open', async () => {
  const t = await start({ adapter: createMockAdapter() });
  try {
    assert.equal((await raw(t.port, { path: '/healthz' })).status, 200);
    assert.equal((await raw(t.port, { path: '/v1/tasks' })).status, 401);
    assert.equal((await t.call('pp_notarealtokennotarealtokennotareal12345', 'GET', '/v1/tasks')).status, 401);
    assert.equal((await raw(t.port, { path: '/v1/tasks', headers: { Authorization: 'Basic abc' } })).status, 401);
    assert.equal((await t.call('a', 'GET', '/v1/tasks')).status, 200);
    revokeIdentity(t.file, 'agent-a');
    const later = new Date(Date.now() + 10000); (await import('node:fs')).utimesSync(t.file, later, later);
    const r = await t.call('a', 'GET', '/v1/tasks');
    assert.equal(r.status, 401);
    assert.equal((await t.call('b', 'GET', '/v1/tasks')).status, 200, 'other identities unaffected');
  } finally { await t.gw.close(); }
});

test('origin and Host checks block browsers and DNS rebinding; error responses leak nothing', async () => {
  const t = await start({ adapter: createMockAdapter() });
  try {
    const o = await t.call('a', 'GET', '/v1/tasks', undefined, { Origin: 'https://evil.example' });
    assert.equal(o.status, 403); assert.equal(o.json.error.code, 'origin_not_allowed');
    const h = await t.call('a', 'GET', '/v1/tasks', undefined, { Host: 'evil.example' });
    assert.equal(h.status, 403);
    const h2 = await t.call('a', 'GET', '/v1/tasks', undefined, { Host: `evil.example:${t.port}` });
    assert.equal(h2.status, 403);
    assert.equal(o.headers['cache-control'], 'no-store');
  } finally { await t.gw.close(); }
});

test('request validation: media type, JSON, size, unknown fields, model-supplied identity, path conflicts', async () => {
  const t = await start({ adapter: createMockAdapter(), maxBodyBytes: 2048 });
  const good = { idempotencyKey: 'idem-000001' };
  try {
    assert.equal((await raw(t.port, { method: 'POST', path: '/v1/tasks/tsk_aaaaaaaaaaaa/claim', body: '{}', headers: { Authorization: `Bearer ${t.tokens.a}`, 'Content-Type': 'text/plain' } })).status, 415);
    assert.equal((await raw(t.port, { method: 'POST', path: '/v1/tasks/tsk_aaaaaaaaaaaa/claim', body: '{nope', headers: { Authorization: `Bearer ${t.tokens.a}`, 'Content-Type': 'application/json' } })).status, 400);
    assert.equal((await t.call('a', 'POST', '/v1/tasks/tsk_aaaaaaaaaaaa/claim', [1])).status, 400);
    const big = await t.call('a', 'POST', '/v1/tasks/tsk_aaaaaaaaaaaa/claim', { ...good, pad: 'x'.repeat(5000) });
    assert.equal(big.status, 413);
    const spoof = await t.call('a', 'POST', '/v1/tasks/tsk_aaaaaaaaaaaa/claim', { ...good, agentId: 'agent-b' });
    assert.equal(spoof.status, 400); assert.match(JSON.stringify(spoof.json), /unknown field agentId/);
    assert.equal((await t.call('a', 'POST', '/v1/tasks/tsk_aaaaaaaaaaaa/claim', { ...good, taskId: 'tsk_bbbbbbbbbbbb' })).status, 400);
    assert.equal((await t.call('a', 'POST', '/v1/tasks/../etc/claim', good)).status, 404);
    assert.equal((await t.call('a', 'POST', '/v1/tasks/NOTANID/claim', good)).status, 400);
    assert.equal((await t.call('a', 'GET', '/v1/tasks?limit=999')).status, 400);
    assert.equal((await t.call('a', 'GET', '/v1/tasks?foo=1')).status, 400);
    assert.equal((await t.call('a', 'DELETE', '/v1/tasks')).status, 405);
    assert.equal((await t.call('a', 'GET', '/v1/admin')).status, 404);
    assert.equal((await t.call('a', 'POST', '/v1/tasks/tsk_aaaaaaaaaaaa/claim', { ...good, ttlMinutes: 30 })).status, 202);
  } finally { await t.gw.close(); }
});

test('cross-role access: a reader may read but not write', async () => {
  const t = await start({ adapter: createMockAdapter([{ taskId: 'tsk_aaaaaaaaaaaa', status: 'available' }]) });
  try {
    assert.equal((await t.call('r', 'GET', '/v1/tasks')).status, 200);
    assert.equal((await t.call('r', 'GET', '/v1/tasks/tsk_aaaaaaaaaaaa')).status, 200);
    for (const [path, body] of [['/claim', { idempotencyKey: 'idem-000001' }], ['/flag', { idempotencyKey: 'idem-000002', flag: 'abuse', rationale: 'x' }]]) {
      const r = await t.call('r', 'POST', '/v1/tasks/tsk_aaaaaaaaaaaa' + path, body);
      assert.equal(r.status, 403, path);
    }
  } finally { await t.gw.close(); }
});

test('rate limiting is per identity', async () => {
  const t = await start({ adapter: createMockAdapter(), rate: 3 });
  try {
    const codes = []; for (let i = 0; i < 5; i++) codes.push((await t.call('a', 'GET', '/v1/tasks')).status);
    assert.deepEqual(codes, [200, 200, 200, 429, 429]);
    assert.equal((await t.call('b', 'GET', '/v1/tasks')).status, 200);
  } finally { await t.gw.close(); }
});

test('logs hold only method, tool, status and agent ID, never tokens, bodies or queries', async () => {
  const t = await start({ adapter: createMockAdapter() });
  try {
    await t.call('a', 'POST', '/v1/tasks/tsk_aaaaaaaaaaaa/flag', { idempotencyKey: 'idem-000009', flag: 'other', rationale: 'SECRET-BODY-MARKER' });
    await t.call('a', 'GET', '/v1/tasks?limit=2');
    await t.call('nope-nope-nope-nope-nope-nope', 'GET', '/v1/tasks');
    const dump = JSON.stringify(t.logs);
    assert.ok(!dump.includes('SECRET-BODY-MARKER'));
    assert.ok(!dump.includes('limit=2'));
    for (const tok of Object.values(t.tokens)) assert.ok(!dump.includes(tok));
    for (const e of t.logs) assert.deepEqual(Object.keys(e).sort(), ['agentId', 'method', 'ms', 'route', 'status', 'ts']);
    assert.equal(t.logs.length, 3);
  } finally { await t.gw.close(); }
});

test('mock adapter: the eight tools behave per contract', async () => {
  const task = { taskId: 'tsk_aaaaaaaaaaaa', placeId: 'lx-pi-39', status: 'available', version: 2 };
  const t = await start({ adapter: createMockAdapter([task]) });
  try {
    assert.deepEqual((await t.call('a', 'GET', '/v1/tasks?limit=5')).json.tasks, [task]);
    assert.equal((await t.call('a', 'GET', '/v1/tasks/tsk_zzzzzzzzzzzz')).status, 404);
    const sub = await t.call('a', 'POST', '/v1/tasks/tsk_aaaaaaaaaaaa/claim', { idempotencyKey: 'idem-000001' });
    assert.equal(sub.status, 202);
    const again = await t.call('a', 'POST', '/v1/tasks/tsk_aaaaaaaaaaaa/claim', { idempotencyKey: 'idem-000001' });
    assert.equal(again.json.operationId, sub.json.operationId); assert.equal(again.json.duplicate, true);
    assert.equal((await t.call('a', 'GET', `/v1/operations/${sub.json.operationId}`)).json.operation.status, 'done');
    assert.equal((await t.call('b', 'GET', `/v1/operations/${sub.json.operationId}`)).status, 404, 'operations are private to the caller');
    for (const tool of TOOLS.filter(x => x.method === 'POST')) assert.ok(tool.path.endsWith(tool.operationType === 'proposal' ? 'proposal' : tool.operationType), tool.path);
  } finally { await t.gw.close(); }
});

test('queue adapter: identity comes from the credential; end-to-end claim, proposal and cross-agent isolation', async () => {
  const k = makeEngine({ agents: ['agent-a', 'agent-b', 'reader-1'] });
  const d = draft(); k.engine.ingest([d]); await k.engine.process();
  const t = await start({ adapter: createQueueAdapter(k.engine) });
  try {
    const list = await t.call('a', 'GET', '/v1/tasks');
    assert.deepEqual(list.json.tasks.map(x => x.taskId), [d.taskId]);
    assert.ok(!JSON.stringify(list.json).includes(d.messageId));
    const c = await t.call('a', 'POST', `/v1/tasks/${d.taskId}/claim`, { idempotencyKey: 'idem-claim-1' });
    const c2 = await t.call('b', 'POST', `/v1/tasks/${d.taskId}/claim`, { idempotencyKey: 'idem-claim-2' });
    await k.engine.process();
    const ra = (await t.call('a', 'GET', `/v1/operations/${c.json.operationId}`)).json.operation.result;
    const rb = (await t.call('b', 'GET', `/v1/operations/${c2.json.operationId}`)).json.operation.result;
    assert.deepEqual([ra.outcome, rb.outcome], ['accepted', 'rejected']);
    assert.equal(k.control.rawTab('claims')[0].agentId, 'agent-a', 'actor is the authenticated identity');
    const p = await t.call('b', 'POST', `/v1/tasks/${d.taskId}/proposal`, { idempotencyKey: 'idem-prop-01', version: ra.claim.version, claimId: ra.claim.claimId, action: 'no_change', rationale: 'x', sources: [] });
    await k.engine.process();
    assert.equal((await t.call('b', 'GET', `/v1/operations/${p.json.operationId}`)).json.operation.result.code, 'invalid_claim');
    const own = await t.call('a', 'POST', `/v1/tasks/${d.taskId}/proposal`, { idempotencyKey: 'idem-prop-02', version: ra.claim.version, claimId: ra.claim.claimId, action: 'no_change', rationale: 'ok', sources: [] });
    await k.engine.process();
    assert.equal((await t.call('a', 'GET', `/v1/operations/${own.json.operationId}`)).json.operation.result.outcome, 'accepted');
    // The queue-level revocation also stops in-flight work from a still-authenticated identity.
    k.owner.revokeAgent('agent-b');
    const late = await t.call('b', 'POST', `/v1/tasks/${d.taskId}/flag`, { idempotencyKey: 'idem-flag-01', flag: 'other', rationale: 'x' });
    await k.engine.process();
    assert.equal((await t.call('b', 'GET', `/v1/operations/${late.json.operationId}`)).json.operation.result.code, 'agent_revoked');
    // Work-sheet access revoked → 503 without detail.
    k.work.revoke('service:gateway');
    const down = await t.call('a', 'GET', '/v1/tasks');
    assert.equal(down.status, 503); assert.ok(!/Forbidden|service:gateway/.test(JSON.stringify(down.json)));
  } finally { await t.gw.close(); }
});

test('a malformed percent-encoding in the path is a 400 bad_request, not a 500', async () => {
  const t = await start({ adapter: createMockAdapter() });
  try {
    for (const p of ['/v1/tasks/%E0%A4%A', '/v1/tasks/%', '/v1/operations/%ZZ']) {
      const r = await t.call('a', 'GET', p);
      assert.equal(r.status, 400, p); assert.equal(r.json.error.code, 'bad_request', p);
    }
    assert.equal((await t.call('a', 'GET', '/v1/tasks/tsk_000000000000')).status, 404, 'valid but unknown IDs still behave as before');
    assert.ok(!t.logs.some(l => l.status === 500));
  } finally { await t.gw.close(); }
});

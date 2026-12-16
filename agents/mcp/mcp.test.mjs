import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { IdentityStore, mintIdentity } from '../permissions/identities.mjs';
import { createService } from '../gateway/service.mjs';
import { createGateway } from '../gateway/server.mjs';
import { createQueueAdapter } from '../gateway/adapters/queue.mjs';
import { createMockAdapter } from '../gateway/adapters/mock.mjs';
import { makeEngine, draft } from '../queue/testkit.mjs';
import { createInProcessBackend, createRestBackend } from './backends.mjs';
import { handleMessage, serve, toolList } from './server.mjs';
import { openAiTools, runToolCall } from '../examples/rest-client.mjs';
import { TOOLS } from '../contracts/index.mjs';

const SERVER = fileURLToPath(new URL('./server.mjs', import.meta.url));
const rpc = (method, params, id = 1) => ({ jsonrpc: '2.0', id, method, params });

async function world() {
  const dir = mkdtempSync(join(tmpdir(), 'pp-mcp-'));
  const file = join(dir, 'identities.json');
  const token = mintIdentity(file, { agentId: 'agent-a' });
  const readerToken = mintIdentity(file, { agentId: 'reader-1', role: 'reader' });
  const tokenFile = join(dir, 'agent-a.token'); writeFileSync(tokenFile, token + '\n');
  const identities = new IdentityStore(file);
  const k = makeEngine({ agents: ['agent-a', 'reader-1'] });
  const d = draft(); k.engine.ingest([d]); await k.engine.process();
  const service = createService({ adapter: createQueueAdapter(k.engine) });
  const gw = createGateway({ service, identities });
  const { port } = await gw.listen();
  return { k, d, token, readerToken, tokenFile, identities, service, gw, port, url: `http://127.0.0.1:${port}` };
}

test('tools/list exposes exactly the 8 tools with the registry schemas', async () => {
  const res = await handleMessage(rpc('tools/list'), { backend: null });
  const names = res.result.tools.map(t => t.name);
  assert.deepEqual(names, TOOLS.map(t => t.name));
  assert.equal(names.length, 8);
  for (const t of res.result.tools) { assert.equal(t.inputSchema.additionalProperties, false); assert.match(t.description, /untrusted/); }
  assert.ok(!JSON.stringify(toolList()).includes('approve_'));
  assert.equal(openAiTools().length, 8);
});

test('protocol basics: initialize, ping, notifications, unknown method, invalid request', async () => {
  const b = { backend: null };
  const init = await handleMessage(rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } }), b);
  assert.equal(init.result.protocolVersion, '2025-06-18'); assert.ok(init.result.capabilities.tools);
  assert.equal((await handleMessage(rpc('initialize', { protocolVersion: '1999-01-01' }), b)).result.protocolVersion, '2025-06-18');
  assert.deepEqual((await handleMessage(rpc('ping'), b)).result, {});
  assert.equal(await handleMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }, b), null);
  assert.equal((await handleMessage(rpc('nope'), b)).error.code, -32601);
  assert.equal((await handleMessage({ id: 1, method: 'x' }, b)).error.code, -32600);
  assert.equal((await handleMessage([rpc('ping')], b)).error.code, -32600, 'no JSON-RPC batches');
  assert.equal((await handleMessage(rpc('tools/call', { name: 'approve_contribution', arguments: {} }), b)).error.code, -32602);
});

test('stdio framing: stdout only carries JSON-RPC, garbage and oversize lines are answered, not crashed on', async () => {
  const w = await world();
  try {
    const input = new PassThrough(), output = new PassThrough();
    const lines = []; output.on('data', c => lines.push(...c.toString().split('\n').filter(Boolean)));
    const done = serve({ input, output, backend: createInProcessBackend({ service: w.service, identity: w.identities.authenticate(w.token) }) });
    input.write('not json\n');
    input.write('x'.repeat(70000) + '\n');
    input.write(JSON.stringify(rpc('tools/call', { name: 'list_pending_contributions', arguments: {} }, 7)) + '\n');
    input.end();
    await done;
    const msgs = lines.map(l => JSON.parse(l));
    assert.ok(msgs.every(m => m.jsonrpc === '2.0'));
    assert.deepEqual(msgs.filter(m => m.error).map(m => m.error.code).sort(), [-32700, -32600].sort());
    const ok = msgs.find(m => m.id === 7);
    assert.equal(ok.result.isError, false);
    assert.equal(ok.result.structuredContent.tasks.length, 1);
  } finally { await w.gw.close(); }
});

test('equivalence: the same inputs give the same status and error codes over REST, MCP in-process and MCP over REST', async () => {
  const w = await world();
  try {
    const id = w.identities.authenticate(w.token);
    const rest = createRestBackend({ baseUrl: w.url, token: w.token, prevalidate: false }); // exercise the gateway's own validation
    const inproc = createInProcessBackend({ service: w.service, identity: id });
    const tid = w.d.taskId;
    const cases = [
      ['list_pending_contributions', {}],
      ['list_pending_contributions', { limit: 0 }],
      ['list_pending_contributions', { limit: 5, extra: 1 }],
      ['get_contribution', { taskId: tid }],
      ['get_contribution', { taskId: 'tsk_000000000000' }],
      ['get_contribution', { taskId: 'nope' }],
      ['get_operation', { operationId: 'op_0000000000000000' }],
      ['claim_contribution', { taskId: tid, idempotencyKey: 'short' }],
      ['claim_contribution', { taskId: tid, idempotencyKey: 'idem-eq-0001', agentId: 'agent-b' }],
      ['claim_contribution', { taskId: tid, idempotencyKey: 'idem-eq-0001', ttlMinutes: 1 }],
      ['flag_comment', { taskId: tid, idempotencyKey: 'idem-eq-0002', flag: 'approve', rationale: 'x' }],
      ['submit_for_review', { taskId: tid, version: 3, claimId: 'clm_000000000000', idempotencyKey: 'idem-eq-0003', revisedText: 'x'.repeat(501), rationale: 'r' }],
      ['draft_reply', { taskId: tid, version: 3, claimId: 'clm_000000000000', idempotencyKey: 'idem-eq-0004', draftText: 'ok\u0000' }],
      ['propose_place_update', { taskId: tid, version: 3, claimId: 'clm_000000000000', idempotencyKey: 'idem-eq-0005', action: 'no_change', rationale: 'r', sources: [{ url: 'http://insecure.example', checked: '2026-01-01' }] }],
    ];
    const shape = r => ({ status: r.status, code: r.body.error?.code, details: r.body.error?.details });
    for (const [name, args] of cases) {
      const [a, b, c] = await Promise.all([inproc.call(name, args), rest.call(name, args),
        (async () => { const m = await handleMessage(rpc('tools/call', { name, arguments: args }), { backend: rest }); return { status: m.result.isError ? 400 : 200, body: m.result.structuredContent }; })()]);
      assert.deepEqual(shape(b), shape(a), `${name} rest vs in-process`);
      if (a.status === 400) assert.deepEqual(shape(c), shape(a), `${name} mcp vs in-process`);
    }
    // Valid writes also behave identically (idempotent replay returns the same operation).
    const args = { taskId: tid, idempotencyKey: 'idem-eq-9999' };
    const r1 = await rest.call('claim_contribution', args), r2 = await inproc.call('claim_contribution', args);
    assert.equal(r1.status, 202); assert.equal(r2.body.operationId, r1.body.operationId);
    // Capability gap is identical too.
    const readerRest = createRestBackend({ baseUrl: w.url, token: w.readerToken });
    const readerIn = createInProcessBackend({ service: w.service, identity: w.identities.authenticate(w.readerToken) });
    assert.deepEqual(shape(await readerRest.call('claim_contribution', args)), shape(await readerIn.call('claim_contribution', args)));
    assert.equal((await readerRest.call('claim_contribution', args)).status, 403);
  } finally { await w.gw.close(); }
});

test('real subprocess over stdio: handshake, tool calls through the gateway, clean stdout, token never echoed', async () => {
  const w = await world();
  const child = spawn(process.execPath, [SERVER], { env: { PATH: process.env.PATH, PP_GATEWAY_URL: w.url, PP_AGENT_TOKEN_FILE: w.tokenFile }, stdio: ['pipe', 'pipe', 'pipe'] });
  let out = '', err = '';
  child.stdout.on('data', c => out += c); child.stderr.on('data', c => err += c);
  const send = m => child.stdin.write(JSON.stringify(m) + '\n');
  const until = async (n) => { for (let i = 0; i < 100 && out.split('\n').filter(Boolean).length < n; i++) await new Promise(r => setTimeout(r, 50)); };
  try {
    send(rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } }, 1));
    send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    send(rpc('tools/call', { name: 'claim_contribution', arguments: { taskId: w.d.taskId, idempotencyKey: 'idem-sub-0001' } }, 2));
    await until(2);
    await w.k.engine.process();
    const op = JSON.parse(out.split('\n').filter(Boolean)[1]).result.structuredContent.operationId;
    send(rpc('tools/call', { name: 'get_operation', arguments: { operationId: op } }, 3));
    send(rpc('tools/call', { name: 'claim_contribution', arguments: { taskId: w.d.taskId, idempotencyKey: 'idem-sub-0002', identity: 'agent-b' } }, 4));
    await until(4);
    const msgs = out.split('\n').filter(Boolean).map(l => JSON.parse(l));
    assert.ok(msgs.every(m => m.jsonrpc === '2.0'), 'stdout is protocol-only');
    assert.equal(msgs.find(m => m.id === 1).result.serverInfo.name, 'pequenos-passos-moderation');
    assert.equal(msgs.find(m => m.id === 3).result.structuredContent.operation.result.outcome, 'accepted');
    assert.equal(msgs.find(m => m.id === 4).result.isError, true);
    assert.ok(!out.includes(w.token) && !err.includes(w.token));
    assert.equal(w.k.control.rawTab('claims')[0].agentId, 'agent-a');
  } finally { child.stdin.end(); child.kill(); await w.gw.close(); }
});

test('server refuses to start without a token and the REST backend refuses non-loopback URLs', async () => {
  const r = await new Promise(resolve => { const c = spawn(process.execPath, [SERVER], { env: { PATH: process.env.PATH }, stdio: ['pipe', 'pipe', 'pipe'] }); let e = ''; c.stderr.on('data', d => e += d); c.on('close', code => resolve({ code, e })); });
  assert.equal(r.code, 2); assert.match(r.e, /PP_AGENT_TOKEN/);
  for (const u of ['https://example.org', 'http://192.168.0.5:4777', 'http://evil.example']) assert.throws(() => createRestBackend({ baseUrl: u, token: 't' }), /loopback|127\.0\.0\.1/);
});

test('local-model helper: tool-call arguments are parsed safely and never carry identity', async () => {
  const backend = createMockBackend();
  assert.match(await runToolCall(backend, 'list_pending_contributions', '{"limit":2}'), /"status":200/);
  assert.match(await runToolCall(backend, 'list_pending_contributions', '{oops'), /invalid_json/);
  assert.match(await runToolCall(backend, 'claim_contribution', { taskId: 'tsk_aaaaaaaaaaaa', idempotencyKey: 'idem-0000001', actor: 'x' }), /unknown field actor/);
  function createMockBackend() {
    const service = createService({ adapter: createMockAdapter() });
    return createInProcessBackend({ service, identity: { agentId: 'agent-a', role: 'moderator', capabilities: Object.values({ a: 'queue:read', b: 'task:claim' }) } });
  }
});

test('stdio: an oversize line is cut while it is being read, never buffered whole', async () => {
  const w = await world();
  try {
    const input = new PassThrough(), output = new PassThrough();
    const lines = []; output.on('data', c => lines.push(...c.toString().split('\n').filter(Boolean)));
    const done = serve({ input, output, backend: createInProcessBackend({ service: w.service, identity: w.identities.authenticate(w.token) }) });
    input.write('y'.repeat(70 * 1024));                 // no newline yet: the limit must already have fired
    await new Promise(r => setTimeout(r, 50));
    assert.deepEqual(lines.map(l => JSON.parse(l).error?.code), [-32600], 'answered before the line ended');
    input.write('y'.repeat(5 * 1024 * 1024));           // the rest of the same line is dropped, not accumulated
    input.write('\n' + JSON.stringify(rpc('ping', undefined, 9)) + '\n');
    input.end();
    await done;
    const msgs = lines.map(l => JSON.parse(l));
    assert.equal(msgs.filter(m => m.error).length, 1, 'one error for the one oversize line');
    assert.deepEqual(msgs.find(m => m.id === 9).result, {});
  } finally { await w.gw.close(); }
});

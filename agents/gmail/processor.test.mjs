import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from './test/mocks.mjs';
import { messages } from '../contracts/fixtures/messages.mjs';
import { makeEngine, key } from '../queue/testkit.mjs';
import { rowsToDrafts } from './bridge.mjs';
import { createSheetsAdapter } from '../gateway/adapters/sheets.mjs';

function setup() {
  const w = createWorld({ messages: [messages[0]] });
  w.owner.setup();
  w.ctx.setupOperations();
  w.ctx.registerAgent('agent-a');
  w.ctx.intakeRun();
  const request = async (url, opts) => {
    assert.equal(opts.redirect, 'error');
    assert.match(url, /^https:\/\/sheets.googleapis.com\/v4\/spreadsheets\/work-example\/values\/(tasks|operations)!A:J/);
    const sheet = w.state.work.getSheetByName(url.includes('tasks!') ? 'tasks' : 'operations');
    if (opts.method) {
      assert.match(url, /operations!A:J:append\?valueInputOption=RAW/);
      sheet.data.push(JSON.parse(opts.body).values[0]);
    }
    return { ok: true, json: () => ({ values: structuredClone(sheet.data) }) };
  };
  return { w, client: createSheetsAdapter({ sheetId: 'work-example', token: () => 'synthetic', request }) };
}

test('Apps Script and simulator agree on intake and claim, retries and actor privacy', async () => {
  const { w, client } = setup();
  const sim = makeEngine();
  sim.engine.ingest(rowsToDrafts(w.intake().body()));
  await sim.engine.process();
  w.ctx.processRun();
  const tasks = await client.listTasks({ limit: 10 });
  assert.deepEqual(tasks, sim.client.listTasks());
  const taskId = tasks[0].taskId;
  const req = { type: 'claim', taskId, idempotencyKey: key(), payload: {} };
  const [a,b] = await Promise.all([client.submit('agent-a', req), client.submit('agent-a', req)]);
  assert.equal(a.operationId, b.operationId);
  assert.equal(b.duplicate, true);
  await assert.rejects(client.submit('agent-a', { ...req, payload: { ttlMinutes: 10 } }), /idempotency_conflict/);
  const local = sim.client.submit('agent-a', req);
  await sim.engine.process();
  assert.equal(w.ctx.tick().processor.processed, 1);
  assert.equal(w.ctx.processRun().processed, 0);
  assert.equal(await client.getOperation('agent-b', a.operationId), null);
  const result = (await client.getOperation('agent-a', a.operationId)).result;
  assert.equal(result.claim.version, sim.client.getOperation('agent-a', local.operationId).result.claim.version);
  assert.equal((await client.getTask(taskId)).status, 'claimed');
});

test('pending requests respect control revocation and mismatched headers fail closed', async () => {
  const { w, client } = setup();
  w.ctx.processRun();
  const [{ taskId }] = await client.listTasks({ limit: 1 });
  await client.submit('agent-a', { type: 'claim', taskId, idempotencyKey: key(), payload: {} });
  w.ctx.revokeAgent('agent-a');
  w.ctx.processRun();
  assert.equal((await client.getTask(taskId)).status, 'available');
  w.state.work.getSheetByName('tasks').data[0][0] = 'wrong';
  await assert.rejects(client.getTask(taskId), /forbidden/);
});

test('processor defers after the shared deadline and preserves unrelated triggers', () => {
  const { w } = setup();
  const result = w.ctx.runProcessor_({ deadline: w.clock.t });
  assert.equal(result.skipped, 'budget');
  w.state.triggers.push({ getHandlerFunction: () => 'unrelated' });
  w.ctx.shutdown();
  assert.equal(w.state.triggers.length, 1);
  assert.equal(w.state.triggers[0].getHandlerFunction(), 'unrelated');
});

test('damaged private task data halts processing before replacing the work view', () => {
  const { w } = setup();
  w.ctx.processRun();
  const tasks = w.state.sheets.get('tasks').data;
  tasks[1][tasks[0].indexOf('observations')] = '{';
  assert.throws(() => w.ctx.processRun(), /corrupt cell/);
  assert.equal(w.state.work.getSheetByName('tasks').body().length, 1);
});

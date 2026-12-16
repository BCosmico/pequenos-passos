import { randomBytes } from 'node:crypto';
import tables from '../../contracts/tables.cjs';
import safety from '../../contracts/text-safety.cjs';

const codec = tables.createTables(safety);
const fail = code => { throw Object.assign(new Error(code), { code }); };

// A single gateway owns submissions. The service identity can access only the work file.
export function createSheetsAdapter({ sheetId, token, request = fetch }) {
  if (!/^[\w-]{10,}$/.test(sheetId ?? '') || typeof token !== 'function') fail('forbidden');
  const base = 'https://sheets.googleapis.com/v4/spreadsheets/' + sheetId + '/values/';
  async function send(path, row) {
    const credential = await token();
    if (!credential) fail('forbidden');
    const res = await request(base + path, {
      redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { Authorization: 'Bearer ' + credential, 'Content-Type': 'application/json' },
      ...(row && { method: 'POST', body: JSON.stringify({ values: [row] }) })
    });
    if (!res.ok) fail('forbidden');
    return res.json();
  }
  async function read(tab) {
    const [header, ...rows] = (await send(tab + '!A:J')).values ?? [];
    if (JSON.stringify(header) !== JSON.stringify(codec.header('work', tab))) fail('forbidden');
    return rows.filter(r => r.length).map(r => codec.decodeRow('work', tab, r));
  }
  async function append(actor, { type, taskId, idempotencyKey, payload }) {
    const ops = await read('operations');
    const prev = ops.find(o => o.actor === actor && o.idempotencyKey === idempotencyKey);
    if (prev) {
      if (prev.type !== type || prev.taskId !== taskId || JSON.stringify(prev.payload) !== JSON.stringify(payload)) fail('idempotency_conflict');
      return { operationId: prev.operationId, duplicate: true };
    }
    const operationId = 'op_' + randomBytes(8).toString('hex');
    const row = codec.encodeRow('work', 'operations', { operationId, actor, type, taskId, idempotencyKey, payload,
      submittedAtUtc: new Date().toISOString(), seq: ops.reduce((n, o) => Math.max(n, o.seq), 0) + 1, status: 'pending' });
    await send('operations!A:J:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', row);
    return { operationId, duplicate: false };
  }
  let tail = Promise.resolve();
  return {
    listTasks: async ({ limit }) => (await read('tasks')).filter(t => t.status === 'available').slice(0, limit),
    getTask: async id => (await read('tasks')).find(t => t.taskId === id) ?? null,
    async getOperation(actor, operationId) {
      const o = (await read('operations')).find(o => o.actor === actor && o.operationId === operationId);
      return o ? { operationId, type: o.type, taskId: o.taskId, status: o.status, ...(o.result && { result: o.result }) } : null;
    },
    submit(actor, req) {
      const next = tail.then(() => append(actor, req));
      tail = next.catch(() => {});
      return next;
    }
  };
}

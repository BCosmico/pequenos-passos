// In-memory adapter for contract tests. Operations complete immediately and echo acceptance.
import { randomBytes } from 'node:crypto';
export function createMockAdapter(tasks = []) {
  const ops = [];
  return {
    ops,
    async listTasks({ limit }) { return tasks.filter(t => t.status === 'available').slice(0, limit); },
    async getTask(id) { return tasks.find(t => t.taskId === id) ?? null; },
    async getOperation(actor, id) {
      const o = ops.find(x => x.operationId === id && x.actor === actor);
      return o ? { operationId: id, type: o.type, taskId: o.taskId, status: 'done', result: { outcome: 'accepted', mock: true } } : null;
    },
    async submit(actor, { type, taskId, idempotencyKey, payload }) {
      const dup = ops.find(o => o.actor === actor && o.idempotencyKey === idempotencyKey);
      if (dup) return { operationId: dup.operationId, duplicate: true };
      const o = { operationId: 'op_' + randomBytes(12).toString('hex').slice(0, 16), actor, type, taskId, idempotencyKey, payload };
      ops.push(o);
      return { operationId: o.operationId, duplicate: false };
    },
  };
}

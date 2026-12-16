// Transport-independent tool service. REST and MCP both call `call()`, so authorisation,
// validation and error mapping are identical by construction.
import { toolByName, validate, LIMITS } from '../contracts/index.mjs';
import { can } from '../permissions/policy.mjs';

const err = (status, code, message, extra = {}) => ({ status, body: { error: { code, message, ...extra } } });
const HTTP = { idempotency_conflict: 409, unknown_task: 404, forbidden: 503 };

export function createService({ adapter }) {
  return {
    /** @param identity result of IdentityStore.authenticate (from the credential, never from the model) */
    async call(identity, toolName, input) {
      const tool = toolByName(toolName);
      if (!tool) return err(404, 'unknown_tool', 'Unknown tool');
      if (!can(identity, toolName)) return err(403, 'forbidden', 'This identity lacks the required capability');
      if (input === null || typeof input !== 'object' || Array.isArray(input)) return err(400, 'invalid_input', 'Input must be an object');
      const problems = validate(tool.inputSchema, input);
      if (problems.length) return err(400, 'invalid_input', 'Input rejected by schema', { details: problems.slice(0, 5) });
      try {
        switch (toolName) {
          case 'list_pending_contributions':
            return { status: 200, body: { tasks: await adapter.listTasks({ limit: input.limit ?? 20 }) } };
          case 'get_contribution': {
            const task = await adapter.getTask(input.taskId);
            return task ? { status: 200, body: { task } } : err(404, 'not_found', 'No such task');
          }
          case 'get_operation': {
            const op = await adapter.getOperation(identity.agentId, input.operationId);
            return op ? { status: 200, body: { operation: op } } : err(404, 'not_found', 'No such operation');
          }
          default: {
            const { taskId, idempotencyKey, ...payload } = input;
            const r = await adapter.submit(identity.agentId, { type: tool.operationType, taskId, idempotencyKey, payload });
            return { status: 202, body: { operationId: r.operationId, status: 'pending', duplicate: !!r.duplicate } };
          }
        }
      } catch (e) {
        if (e?.code && HTTP[e.code]) return err(HTTP[e.code], e.code === 'forbidden' ? 'backend_unavailable' : e.code, e.code === 'forbidden' ? 'Queue access unavailable' : e.message);
        return err(500, 'internal_error', 'Internal error'); // no stack, no input echoed
      }
    },
    limits: LIMITS,
  };
}

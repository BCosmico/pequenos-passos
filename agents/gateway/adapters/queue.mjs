// Adapter over the C simulator's work spreadsheet. Only the work spreadsheet is reachable.
export function createQueueAdapter(engine, principal = 'service:gateway') {
  const client = engine.workClient(principal);
  return {
    listTasks: async ({ limit }) => client.listTasks(limit),
    getTask: async id => client.getTask(id),
    getOperation: async (actor, id) => client.getOperation(actor, id),
    submit: async (actor, req) => client.submit(actor, req),
  };
}

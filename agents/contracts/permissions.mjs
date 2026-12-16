// Capability model. Agents never receive any `owner:*` or system capability.
export const CAPABILITIES = Object.freeze({
  queueRead: 'queue:read',
  taskRead: 'task:read',
  taskClaim: 'task:claim',
  operationRead: 'operation:read',
  proposalCreate: 'proposal:create',
  flagCreate: 'flag:create',
  reviewSubmit: 'review:submit',
  draftCreate: 'draft:create',
});

export const ROLES = Object.freeze({
  // Read-only helper, e.g. a dashboard or a model that only triages.
  reader: ['queue:read', 'task:read', 'operation:read'],
  // Full moderation assistant. Still unable to approve, publish, send mail or read Gmail.
  moderator: Object.values(CAPABILITIES),
});

// Things no agent role may ever do. Used by tests and by the processor's allow-list.
export const FORBIDDEN_FOR_AGENTS = Object.freeze(
  ['approve', 'reject', 'close', 'publish', 'send_mail', 'read_gmail', 'edit_sources', 'read_control_sheet', 'authorise_text']);

export const capabilitiesFor = role => ROLES[role] ?? [];

// Task state machine. `actor` classes: system (Apps Script processor), agent (via an
// operation accepted by the processor), owner (control spreadsheet only).
export const STATES = ['new', 'private_review', 'available', 'claimed', 'proposed',
  'human_review', 'approved', 'rejected', 'closed'];

export const TRANSITIONS = Object.freeze({
  new:            { available: 'system', private_review: 'system', human_review: 'system' /* removal requests */ },
  private_review: { available: 'owner', rejected: 'owner', human_review: 'owner' },
  available:      { claimed: 'agent', human_review: 'agent' /* flag */ },
  claimed:        { proposed: 'agent', available: 'system' /* claim expiry */, human_review: 'agent' /* flag */ },
  proposed:       { human_review: ['owner', 'agent' /* flag */], available: 'owner' },
  human_review:   { approved: 'owner', rejected: 'owner', available: 'owner' },
  approved:       { closed: 'owner' },
  rejected:       { closed: 'owner' },
  closed:         {},
});

export const AGENT_VISIBLE = ['available', 'claimed', 'proposed'];

export function canTransition(from, to, actorClass) {
  const rule = TRANSITIONS[from]?.[to];
  return rule === actorClass || (Array.isArray(rule) && rule.includes(actorClass));
}

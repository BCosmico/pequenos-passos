// Local simulator of the "Apps Script" side of plan 001: the only writer of authoritative
// state (control spreadsheet), the processor of agent operations, and the owner console.
// Pure table logic, so it can be ported to Apps Script later.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createRequire } from 'node:module';
import { Spreadsheet, Forbidden } from './sheet.mjs';
import { validate, schemas, toolByName, TOOLS, LIMITS, AMENITY_VALUES, AGENT_VISIBLE, canTransition, textSafety as ts } from '../contracts/index.mjs';
import { sendsToHuman } from '../moderation/flags.mjs';
import { ownerDecide, newReviewRecord } from '../moderation/review.mjs';

const { createProcessor } = createRequire(import.meta.url)('../contracts/processor-core.cjs');

const APPS = 'appsscript', SERVICE = 'service:gateway', OWNER = 'owner';
export const OP_TOOL = Object.fromEntries(TOOLS.filter(t => t.operationType).map(t => [t.operationType, t.name]));

const rid = (prefix, n) => prefix + randomBytes(16).toString('hex').replace(/[^a-z0-9]/g, '').slice(0, n);
const sha = v => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const eq = (a, b) => { const x = createHash('sha256').update(String(a)).digest(), y = createHash('sha256').update(String(b)).digest(); return timingSafeEqual(x, y); };
const tick = () => new Promise(r => setImmediate(r));

export class QueueError extends Error {
  constructor(code, message) { super(message ?? code); this.code = code; }
}

export function createSpreadsheets({ dir = null } = {}) {
  const f = n => (dir ? `${dir}/${n}.json` : null);
  return {
    control: new Spreadsheet({ name: 'control', acl: [OWNER, APPS], file: f('control') }),
    work: new Spreadsheet({ name: 'work', acl: [APPS, SERVICE], file: f('work') }),
  };
}

export class QueueEngine {
  constructor({ control, work, ownerKey, clock = () => new Date(), placeIds, identityCheck = null, rid: ridFn = rid }) {
    if (!(placeIds instanceof Set) || placeIds.size === 0) throw new Error('placeIds (a non-empty Set from public/data/places.json) is required: the engine always re-validates place IDs');
    if (!ownerKey || ownerKey.length < 12) throw new Error('ownerKey (>= 12 chars, from the environment) is required');
    this.control = control; this.work = work; this._ownerKey = ownerKey; this.clock = clock; this.placeIds = placeIds;
    this.identityCheck = identityCheck;   // optional (agentId) => boolean, e.g. the identities file: lets a revocation there reach queued operations
    this.lockHeld = false;
    this.c = control.open(APPS);
    this.w = work.open(APPS);
    this.core = createProcessor({ validate, schemas, toolInput: name => toolByName(name).inputSchema, OP_TOOL, LIMITS, AMENITY_VALUES, AGENT_VISIBLE,
      canTransition, sendsToHuman, ts, error: (code, message) => new QueueError(code, message) });
    const self = this;
    this.env = { now: () => this.now(), nowMs: () => this.clock().getTime(), rid: ridFn, sha, placeIds,
      get identityCheck() { return self.identityCheck; } };   // read live: a test (or main.mjs) may set engine.identityCheck later
  }
  now() { return this.clock().toISOString(); }

  // ───────── intake, triage and processing: delegated to the shared core (agents/contracts/processor-core.cjs) ─────────
  // The same file is copied into the Apps Script bundle, so the simulator and production run identical rules.
  ingest(drafts) { return this.core.ingest(this.c, this.env, drafts); }
  /** new → available | private_review | human_review. Deterministic; no model involved. */
  triage() { return this.core.triage(this.c, this.env); }

  /** Process pending operations under a lock. Safe to call repeatedly and concurrently. */
  async process() {
    if (this.lockHeld) return { skipped: 'locked' };
    this.lockHeld = true;
    try {
      const s = { c: this.c, w: this.w };
      this.core.prepare(s, this.env);
      let processed = 0;
      for (const op of this.core.pendingOps(this.w)) {
        await tick();                                   // lets a concurrent process() call observe the lock
        if (this.core.processOne(s, this.env, op)) processed++;
      }
      this.core.refreshViews(s);
      return { processed };
    } finally { this.lockHeld = false; }
  }

  _audit(e) { this.core.audit(this.c, this.env, e); }
  _move(task, to, actorClass, operation) { this.core.move(this.c, this.env, task, to, actorClass, operation); }

  // ───────── owner console (control spreadsheet only) ─────────
  owner(key) {
    if (!eq(key, this._ownerKey)) throw new Forbidden('owner credential rejected');
    const self = this;
    const get = (id, ...statuses) => {
      const t = self.c.rows('tasks').find(x => x.taskId === id);
      if (!t) throw new QueueError('unknown_task');
      if (statuses.length && !statuses.includes(t.status)) throw new QueueError('invalid_state', `${t.status} is not ${statuses.join('|')}`);
      return t;
    };
    return {
      registerAgent(agentId) { if (!self.c.update('agents', { agentId }, { active: true })) self.c.append('agents', { agentId, active: true }); },
      revokeAgent(agentId) { self.c.update('agents', { agentId }, { active: false }); },
      pendingReview() { return self.c.rows('tasks').filter(t => ['private_review', 'human_review', 'proposed'].includes(t.status)); },
      proposals(taskId) { return self.c.rows('proposals').filter(p => p.taskId === taskId); },
      drafts(taskId) { return self.c.rows('drafts').filter(p => p.taskId === taskId); },
      release(taskId) { self_move(get(taskId, 'private_review'), 'available', 'release'); },
      /** The only path by which free text reaches agents. Strict: any detected risk blocks. */
      authoriseText(taskId, anonymisedText) {
        const t = get(taskId, 'available', 'claimed', 'private_review', 'proposed');
        const { text } = ts.sanitizeText(anonymisedText, LIMITS.commentChars);
        const risks = ts.detectRisks(text);
        if (!text || risks.length) throw new QueueError('text_not_clean', risks.join(',') || 'empty');
        self.c.update('tasks', { taskId }, { authorisedText: text });
        self._audit({ actor: OWNER, taskId, operation: 'authorise_text', outcome: 'ok', version: t.version });
      },
      startReview(taskId) { self_move(get(taskId, 'proposed'), 'human_review', 'start_review'); },
      approve(taskId, finalText) {
        const t = get(taskId, 'human_review');
        const proposal = self.c.rows('proposals').filter(p => p.taskId === taskId && p.kind === 'revised_comment').at(-1);
        const rec = ownerDecide(newReviewRecord({ taskId, placeId: t.placeId, proposedText: proposal?.revisedText ?? finalText ?? '', proposedBy: proposal?.actor ?? 'owner' }),
          { decision: 'approved', finalText: finalText ?? proposal?.revisedText, decidedAtUtc: self.now(), deciderRole: 'owner' });
        self.c.append('decisions', rec);
        self_move(t, 'approved', 'approve');
        return rec;
      },
      reject(taskId, reason = '') {
        const t = get(taskId, 'private_review', 'human_review');
        // A task with an open removal request must be resolved with resolveRemoval(); rejecting it would strand the request
        // (the task would leave human_review and the place would stay suspended for good).
        if (self.c.rows('removals').some(r => r.taskId === taskId && r.status === 'open')) throw new QueueError('removal_open', 'resolve the removal request first (resolveRemoval)');
        self.c.append('decisions', { taskId, placeId: t.placeId, decision: 'rejected', decidedAtUtc: self.now(), decidedBy: 'owner', reason: String(reason).slice(0, 200) });
        self_move(t, 'rejected', 'reject');
      },
      close(taskId) { self_move(get(taskId, 'approved', 'rejected'), 'closed', 'close'); },
      /** outcome "removed" (withdraw comment) or "kept". Re-enables export of the place once no request is open. */
      resolveRemoval(taskId, outcome) {
        const t = get(taskId, 'human_review');
        if (!['removed', 'kept'].includes(outcome)) throw new QueueError('invalid_outcome');
        const at = self.now();
        self.c.updateAll('removals', { taskId }, { status: 'resolved', outcome, resolvedAtUtc: at });   // every row for this request
        self.c.update('tasks', { taskId }, { exportSuspended: false });
        // Scope: a removal request names a PLACE (subject "Pedir remoção · <placeId>"), so "removed" withdraws every community
        // comment of that place: the owner's earlier approvals are marked withdrawn and never exported again.
        if (outcome === 'removed') self.c.updateAll('decisions', { placeId: t.placeId, decision: 'approved' }, { withdrawn: true, withdrawnAtUtc: at });
        self.c.append('decisions', { taskId, placeId: t.placeId, decision: `removal_${outcome}`, decidedAtUtc: self.now(), decidedBy: 'owner' });
        self_move(t, outcome === 'removed' ? 'approved' : 'rejected', 'resolve_removal');
      },
      openRemovals() { return self.c.rows('removals').filter(r => r.status === 'open'); },
      /** Owner-approved comments that may still be exported (withdrawn ones are excluded). */
      approvedRecords() { return self.c.rows('decisions').filter(d => d.decision === 'approved' && !d.withdrawn); },
      /** Every removals row, open or resolved: feed it to RemovalRegistry so exports honour past withdrawals. */
      removals() { return self.c.rows('removals'); },
      /** Places whose published comments the owner must drop from data/comments.json. */
      withdrawnPlaces() { return [...new Set(self.c.rows('removals').filter(r => r.status === 'resolved' && r.outcome === 'removed').map(r => r.placeId))].sort(); },
      audit() { return self.c.rows('audit'); },
      status() { return self.status(); },
    };
    function self_move(t, to, op) { self._move(t, to, 'owner', op); }
  }

  /** Operations dashboard data (what the owner sees in the control spreadsheet). */
  status() {
    const tasks = this.c.rows('tasks'), open = tasks.filter(t => !['approved', 'rejected', 'closed'].includes(t.status));
    const oldest = open.map(t => t.createdAtUtc).sort()[0] ?? null;
    return { pending: open.length, oldestUtc: oldest, oldestAgeHours: oldest ? Math.round((this.clock() - new Date(oldest)) / 36e5 * 10) / 10 : null,
      byStatus: Object.fromEntries(Object.entries(Object.groupBy(tasks, t => t.status)).map(([k, v]) => [k, v.length])) };
  }

  // ───────── client for the local gateway (work spreadsheet only) ─────────
  workClient(principal = SERVICE) {
    const w = this.work.open(principal);
    const fresh = () => this.work.open(principal);  // re-checks ACL on each call (revocation)
    return {
      listTasks: (limit = LIMITS.listMax) => fresh().rows('tasks').filter(t => t.status === 'available').slice(0, limit),
      getTask: id => fresh().rows('tasks').find(t => t.taskId === id) ?? null,
      getOperation: (actor, operationId) => {
        const op = fresh().rows('operations').find(o => o.operationId === operationId && o.actor === actor);
        return op ? { operationId, type: op.type, taskId: op.taskId, status: op.status, ...(op.result ? { result: op.result } : {}) } : null;
      },
      /** Identity (`actor`) is supplied by the gateway from authentication, never by the model. */
      submit: (actor, { type, taskId, idempotencyKey, payload }) => {
        const h = fresh();
        const rows = h.rows('operations');
        const existing = rows.find(o => o.actor === actor && o.idempotencyKey === idempotencyKey);
        if (existing) {
          if (sha(existing.payload) !== sha(payload) || existing.type !== type || existing.taskId !== taskId) throw new QueueError('idempotency_conflict');
          return { operationId: existing.operationId, duplicate: true };
        }
        const op = { operationId: rid('op_', 16), actor, type, taskId, idempotencyKey, payload, submittedAtUtc: this.now(),
          seq: rows.reduce((m, o) => Math.max(m, o.seq), 0) + 1, status: 'pending' };
        h.append('operations', op);
        return { operationId: op.operationId, duplicate: false };
      },
    };
  }
}

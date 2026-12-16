// Local simulator of the "Apps Script" side of plan 001: the only writer of authoritative
// state (control spreadsheet), the processor of agent operations, and the owner console.
// Pure table logic, so it can be ported to Apps Script later.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { Spreadsheet, Forbidden } from './sheet.mjs';
import { validate, schemas, toolByName, TOOLS, LIMITS, AMENITY_VALUES, AGENT_VISIBLE, canTransition, textSafety as ts } from '../contracts/index.mjs';
import { sendsToHuman } from '../moderation/flags.mjs';
import { ownerDecide, newReviewRecord } from '../moderation/review.mjs';

const APPS = 'appsscript', SERVICE = 'service:gateway', OWNER = 'owner';
const MAX_ACTIVE_CLAIMS = 3;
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
  constructor({ control, work, ownerKey, clock = () => new Date(), placeIds, identityCheck = null }) {
    if (!(placeIds instanceof Set) || placeIds.size === 0) throw new Error('placeIds (a non-empty Set from public/data/places.json) is required: the engine always re-validates place IDs');
    if (!ownerKey || ownerKey.length < 12) throw new Error('ownerKey (>= 12 chars, from the environment) is required');
    this.control = control; this.work = work; this._ownerKey = ownerKey; this.clock = clock; this.placeIds = placeIds;
    this.identityCheck = identityCheck;   // optional (agentId) => boolean, e.g. the identities file: lets a revocation there reach queued operations
    this.lockHeld = false;
    this.c = control.open(APPS);
    this.w = work.open(APPS);
  }
  now() { return this.clock().toISOString(); }

  // ───────── intake (Apps Script → control) ─────────
  ingest(drafts) {
    const known = new Set(this.c.rows('tasks').map(t => t.messageId));
    const out = { created: 0, duplicate: 0, invalid: 0 };
    for (const d of drafts) {
      if (validate(schemas.taskDraft, d).length) { out.invalid++; continue; }
      if (known.has(d.messageId)) { out.duplicate++; continue; }
      this.c.append('tasks', {
        taskId: d.taskId, messageId: d.messageId, threadId: d.threadId, placeId: d.placeId, type: d.type, priority: d.priority,
        lang: d.lang, observations: d.observations, authorisedText: null, status: d.status, reason: d.reason, version: 1, flags: d.flags,
        claim: null, exportSuspended: d.type === 'removal', createdAtUtc: d.receivedAtUtc,
      });
      this._audit({ actor: APPS, taskId: d.taskId, operation: 'ingest', outcome: d.status, version: 1 });
      known.add(d.messageId); out.created++;
    }
    return out;
  }

  /** new → available | private_review | human_review. Deterministic; no model involved. */
  triage() {
    let moved = 0;
    for (const t of this.c.rows('tasks').filter(x => x.status === 'new')) {
      let to = 'available';
      if (t.type === 'removal') to = 'human_review';
      else if (!this.placeIds.has(t.placeId)) to = 'private_review';
      this._move(t, to, 'system', 'triage');
      if (t.type === 'removal') this._openRemoval(t);
      moved++;
    }
    return moved;
  }

  // ───────── processor ─────────
  /** Process pending operations under a lock. Safe to call repeatedly and concurrently. */
  async process() {
    if (this.lockHeld) return { skipped: 'locked' };
    this.lockHeld = true;
    try {
      this._recoverUnapplied();
      this.triage();
      this._sweepExpired();
      let processed = 0;
      const ops = this.w.rows('operations').filter(o => o.status === 'pending').sort((a, b) => a.seq - b.seq);
      for (const op of ops) {
        await tick();
        const done = this.c.rows('results').find(r => r.opId === op.operationId);
        if (done) { this._copyResult(done); continue; }              // crash recovery: result exists, copy it
        const first = this.c.rows('results').find(r => r.actor === op.actor && r.idempotencyKey === op.idempotencyKey);
        let record;
        if (first && first.payloadHash === sha(op.payload)) {
          record = this._record(op, { ...first.result, duplicateOf: first.opId }, []);
        } else if (first) {
          record = this._record(op, this._reject('idempotency_conflict'), []);
        } else {
          const { result, patches } = this._apply(op);
          record = this._record(op, result, patches);
        }
        this.c.append('results', { ...record, applied: false });        // write-ahead record
        this._applyPatches(record);
        this.c.update('results', { opId: op.operationId }, { applied: true });
        this._copyResult(record);
        processed++;
      }
      this._refreshViews();
      return { processed };
    } finally { this.lockHeld = false; }
  }

  _record(op, result, patches) {
    return { opId: op.operationId, actor: op.actor, type: op.type, taskId: op.taskId, idempotencyKey: op.idempotencyKey,
      payloadHash: sha(op.payload), result, patches, processedAtUtc: this.now() };
  }
  _copyResult(rec) {
    this.w.update('operations', { operationId: rec.opId }, { status: 'done', result: rec.result });
  }
  /** A crash after the write-ahead record but before the patches: replay the (absolute, idempotent) patches. */
  _recoverUnapplied() {
    for (const rec of this.c.rows('results').filter(r => !r.applied)) {
      this._applyPatches(rec);
      this.c.update('results', { opId: rec.opId }, { applied: true });
      this.w.rows('operations').find(o => o.operationId === rec.opId && o.status === 'pending') && this._copyResult(rec);
    }
  }
  _applyPatches(rec) {
    for (const p of rec.patches) {
      if (p.set) this.c.update(p.tab, p.match, p.set);
      else if (p.append) {
        if (!this.c.rows(p.tab).some(r => r.opId === rec.opId && r.seqInOp === p.append.seqInOp)) this.c.append(p.tab, { opId: rec.opId, ...p.append });
      }
    }
  }

  _reject(code, message) { return { outcome: 'rejected', code, message: message ?? code }; }

  _apply(op) {
    const stamp = this.now();
    const agent = this.c.rows('agents').find(a => a.agentId === op.actor);
    if (!agent) return { result: this._reject('unknown_agent'), patches: [] };
    if (!agent.active || (this.identityCheck && !this.identityCheck(op.actor))) return { result: this._reject('agent_revoked'), patches: [] };
    const toolName = OP_TOOL[op.type];
    if (!toolName) return { result: this._reject('unknown_operation'), patches: [] };
    // Defence in depth: the operations table is writable by the service identity, so re-validate.
    const errs = validate(toolByName(toolName).inputSchema, { ...op.payload, taskId: op.taskId, idempotencyKey: op.idempotencyKey });
    if (errs.length) return { result: this._reject('invalid_payload', errs[0]), patches: [] };

    const task = this.c.rows('tasks').find(t => t.taskId === op.taskId);
    if (!task || !AGENT_VISIBLE.includes(task.status)) return { result: this._reject('unknown_task'), patches: [] };
    const audit = (outcome, version = task.version) => ({ append: { seqInOp: 0, ts: stamp, actor: op.actor, taskId: task.taskId, operation: op.type, outcome, version }, tab: 'audit' });
    const reject = (code, msg) => ({ result: this._reject(code, msg), patches: [audit(`rejected:${code}`)] });
    const setTask = set => ({ tab: 'tasks', match: { taskId: task.taskId }, set });

    if (op.type === 'claim') {
      if (task.status === 'claimed') return reject('already_claimed');
      if (task.status !== 'available') return reject('not_available');
      const active = this.c.rows('claims').filter(c => c.agentId === op.actor && c.state === 'active');
      if (active.length >= MAX_ACTIVE_CLAIMS) return reject('too_many_claims');
      const ttl = op.payload.ttlMinutes ?? LIMITS.claimDefaultMinutes;
      const claim = { claimId: rid('clm_', 12), taskId: task.taskId, agentId: op.actor,
        expiresAt: new Date(this.clock().getTime() + ttl * 60000).toISOString(), version: task.version + 1 };
      return { result: { outcome: 'accepted', claim, version: claim.version }, patches: [
        setTask({ status: 'claimed', version: claim.version, claim: { agentId: claim.agentId, claimId: claim.claimId, expiresAt: claim.expiresAt } }),
        { tab: 'claims', append: { seqInOp: 0, ...claim, state: 'active' } }, audit('claimed', claim.version)] };
    }

    if (op.type === 'flag') {
      const f = op.payload.flag;
      const human = sendsToHuman(f);
      const version = task.version + 1;
      const priority = f === 'removal_request' ? 0 : Math.min(task.priority, 1);
      const patches = [setTask({ version, priority, flags: [...new Set([...task.flags, f])],
        ...(human ? { status: 'human_review', claim: null } : {}), ...(f === 'removal_request' ? { exportSuspended: true } : {}) })];
      if (human && task.claim) patches.push({ tab: 'claims', match: { claimId: task.claim.claimId }, set: { state: 'released' } });
      if (f === 'removal_request') patches.push({ tab: 'removals', append: { seqInOp: 0, placeId: task.placeId, taskId: task.taskId, openedAtUtc: stamp, status: 'open' } });
      patches.push(audit(`flagged:${f}`, version));
      if (human) { if (!canTransition(task.status, 'human_review', 'agent')) return reject('invalid_transition'); }
      return { result: { outcome: 'accepted', version, status: human ? 'human_review' : task.status }, patches };
    }

    // proposal | review | draft: need a live claim held by the caller on the current version.
    const claim = this.c.rows('claims').find(c => c.claimId === op.payload.claimId);
    if (!claim || claim.agentId !== op.actor || claim.taskId !== task.taskId) return reject('invalid_claim');
    if (claim.state === 'expired' || (claim.state === 'active' && claim.expiresAt <= stamp)) return reject('claim_expired');
    if (claim.state !== 'active') return reject('claim_used');
    if (task.status !== 'claimed') return reject('not_claimed');
    if (op.payload.version !== task.version) return reject('stale_version', `current version is ${task.version}`);

    if (op.type === 'draft') {
      return { result: { outcome: 'accepted', version: task.version }, patches: [
        { tab: 'drafts', append: { seqInOp: 0, taskId: task.taskId, actor: op.actor, ts: stamp, text: ts.sanitizeText(op.payload.draftText, LIMITS.draftChars).text, sent: false } },
        audit('draft_saved')] };
    }
    let body;
    if (op.type === 'proposal') {
      const { action, field, value, sources } = op.payload;
      if (action === 'update_field') {
        if (!field || !AMENITY_VALUES[field]?.includes(value)) return reject('invalid_proposal', 'field/value not allowed');
      } else if (field || value) return reject('invalid_proposal', 'field/value only with update_field');
      if (action !== 'no_change' && !sources.length) return reject('evidence_required');
      body = { kind: 'place_update', action, field: field ?? null, value: value ?? null, sources, rationale: ts.sanitizeText(op.payload.rationale, LIMITS.rationaleChars).text };
    } else {
      if (task.authorisedText === null) return reject('text_not_authorised', 'owner has not approved text for agents');
      const revised = ts.sanitizeText(op.payload.revisedText, LIMITS.commentChars);
      const risks = ts.detectRisks(revised.text);
      if (!revised.text || risks.length) return reject('unsafe_text', risks.join(','));
      body = { kind: 'revised_comment', revisedText: revised.text, rationale: ts.sanitizeText(op.payload.rationale, LIMITS.commentChars).text };
    }
    const version = task.version + 1;
    return { result: { outcome: 'accepted', version, status: 'proposed' }, patches: [
      setTask({ status: 'proposed', version }),
      { tab: 'claims', match: { claimId: claim.claimId }, set: { state: 'released' } },
      { tab: 'proposals', append: { seqInOp: 0, taskId: task.taskId, actor: op.actor, ts: stamp, taskVersion: version, ...body } },
      audit('proposed', version)] };
  }

  _sweepExpired() {
    const stamp = this.now();
    for (const t of this.c.rows('tasks').filter(x => x.status === 'claimed' && x.claim && x.claim.expiresAt <= stamp)) {
      this.c.update('claims', { claimId: t.claim.claimId }, { state: 'expired' });
      const version = t.version + 1;
      this.c.update('tasks', { taskId: t.taskId }, { status: 'available', claim: null, version });
      this._audit({ actor: APPS, taskId: t.taskId, operation: 'claim_expiry', outcome: 'returned_to_queue', version });
    }
  }

  _refreshViews() {
    const rows = this.c.rows('tasks').filter(t => AGENT_VISIBLE.includes(t.status)).sort((a, b) => a.priority - b.priority || a.createdAtUtc.localeCompare(b.createdAtUtc))
      .map(t => ({ taskId: t.taskId, placeId: t.placeId, type: t.type, priority: t.priority, observations: t.observations, text: t.authorisedText ?? null,
        status: t.status, version: t.version, ...(t.claim ? { claim: { agentId: t.claim.agentId, expiresAt: t.claim.expiresAt } } : {}) }));
    this.w.replaceAll('tasks', rows);
  }

  _audit(e) { this.c.append('audit', { ts: this.now(), ...e }); }
  _move(task, to, actorClass, operation) {
    if (!canTransition(task.status, to, actorClass)) throw new QueueError('invalid_transition', `${task.status} → ${to} by ${actorClass}`);
    const version = task.version + 1;
    this.c.update('tasks', { taskId: task.taskId }, { status: to, version });
    this._audit({ actor: actorClass === 'owner' ? OWNER : APPS, taskId: task.taskId, operation, outcome: to, version });
    task.status = to; task.version = version;
  }
  _openRemoval(task) {
    if (!this.c.rows('removals').some(r => r.taskId === task.taskId))
      this.c.append('removals', { placeId: task.placeId, taskId: task.taskId, openedAtUtc: this.now(), status: 'open' });
  }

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

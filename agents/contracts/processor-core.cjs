/* Operations processor core. Single source of truth for how agent operations are validated and applied.
 * - Used by the Node simulator (agents/queue/engine.mjs) AND copied verbatim into the Apps Script bundle by
 *   agents/gmail/build.mjs, so the two cannot drift. Plain ES2019: no imports, no Node APIs, no ?. or ??.
 * - Everything environment-specific is injected:
 *     deps  (per process)  validate, schemas, toolInput(name), OP_TOOL, LIMITS, AMENITY_VALUES, AGENT_VISIBLE,
 *                          canTransition, sendsToHuman, ts (text-safety), error(code, message)
 *     env   (per run)      now() ISO string, nowMs(), rid(prefix, n), sha(value), placeIds {has(id)}, identityCheck(agentId)|null
 *     s     stores         { c, w }: control and work "tables" with rows/append/update/updateAll/replaceAll.
 * - The processor never approves, rejects, closes or publishes: those states and the `decisions` table belong to the
 *   owner. Patches that would touch them are refused here (see guardPatches) in addition to the transition table.
 */
(function (root) {
  'use strict';

  var APPS = 'appsscript';
  var MAX_ACTIVE_CLAIMS = 3;
  var OWNER_ONLY_STATES = { approved: 1, rejected: 1, closed: 1 };
  var OWNER_ONLY_TABS = { decisions: 1 };
  var INTAKE_COLS = ['messageId', 'taskId', 'threadId', 'receivedAtUtc', 'receivedLisbon', 'placeId', 'type', 'priority', 'status', 'reason',
    'observations', 'flags', 'lang', 'gmailLink', 'ingestedAtUtc'];

  function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  function isoOf(v) { return v && typeof v.toISOString === 'function' ? v.toISOString() : v; }

  function createProcessor(deps) {
    var ts = deps.ts, validate = deps.validate, LIMITS = deps.LIMITS;

    function fail(code, message) {
      if (deps.error) return deps.error(code, message);
      var e = new Error(message || code); e.code = code; return e;
    }
    function reject(code, message) { return { outcome: 'rejected', code: code, message: message || code }; }

    // ───────── intake → control (what the owner's script does with Intake rows) ─────────
    function ingest(c, env, drafts) {
      var known = Object.create(null);
      c.rows('tasks').forEach(function (t) { known[t.messageId] = true; });
      var out = { created: 0, duplicate: 0, invalid: 0 };
      for (var i = 0; i < drafts.length; i++) {
        var d = drafts[i];
        if (validate(deps.schemas.taskDraft, d).length) { out.invalid++; continue; }
        if (known[d.messageId] === true) { out.duplicate++; continue; }
        c.append('tasks', {
          taskId: d.taskId, messageId: d.messageId, threadId: d.threadId, placeId: d.placeId, type: d.type, priority: d.priority,
          lang: d.lang, observations: d.observations, authorisedText: null, status: d.status, reason: d.reason, version: 1, flags: d.flags,
          claim: null, exportSuspended: d.type === 'removal', createdAtUtc: d.receivedAtUtc
        });
        audit(c, env, { actor: APPS, taskId: d.taskId, operation: 'ingest', outcome: d.status, version: 1 });
        known[d.messageId] = true; out.created++;
      }
      return out;
    }

    /** Intake sheet rows (arrays, in INTAKE_COLS order) → task drafts. Rows that cannot be parsed are skipped, never fatal. */
    function rowsToDrafts(values) {
      var drafts = [];
      for (var i = 0; i < values.length; i++) {
        try {
          var r = {};
          for (var k = 0; k < INTAKE_COLS.length; k++) {
            var cell = values[i][k];
            r[INTAKE_COLS[k]] = typeof cell === 'string' ? ts.unneutraliseCell(cell) : isoOf(cell);
          }
          if (r.status !== 'new' && r.status !== 'private_review') continue;
          drafts.push({ messageId: String(r.messageId), taskId: r.taskId, threadId: String(r.threadId), receivedAtUtc: r.receivedAtUtc, placeId: String(r.placeId),
            type: r.type, priority: Number(r.priority), status: r.status, reason: r.reason, observations: JSON.parse(r.observations), flags: JSON.parse(r.flags), lang: r.lang });
        } catch (e) { /* unparsable row: ignored here, stays visible in Intake for the owner */ }
      }
      return drafts;
    }

    /**
     * Mirrors task statuses into the Intake tab's status column (matched by message ID), so the owner dashboard counts only open items.
     * `intakeSheet` needs getLastRow/getRange (Sheet or FakeSheet); `taskRows` are control `tasks` rows.
     */
    function syncIntakeStatuses(intakeSheet, taskRows) {
      var last = intakeSheet.getLastRow();
      if (last < 2) return 0;
      var statusCol = INTAKE_COLS.indexOf('status') + 1;
      var ids = intakeSheet.getRange(2, 1, last - 1, 1).getValues();
      var current = intakeSheet.getRange(2, statusCol, last - 1, 1).getValues();
      var byMessage = Object.create(null);
      taskRows.forEach(function (t) { byMessage[t.messageId] = t.status; });
      var changed = 0, next = [];
      for (var i = 0; i < current.length; i++) {
        var s = byMessage[String(ids[i][0])];
        if (s && s !== current[i][0]) { changed++; next.push([s]); } else next.push([current[i][0]]);
      }
      if (changed) intakeSheet.getRange(2, statusCol, next.length, 1).setValues(next);
      return changed;
    }

    // ───────── helpers ─────────
    function audit(c, env, e) {
      var row = { ts: env.now() };
      for (var k in e) row[k] = e[k];
      c.append('audit', row);
    }
    function move(c, env, task, to, actorClass, operation) {
      if (!deps.canTransition(task.status, to, actorClass)) throw fail('invalid_transition', task.status + ' → ' + to + ' by ' + actorClass);
      var version = task.version + 1;
      c.update('tasks', { taskId: task.taskId }, { status: to, version: version });
      audit(c, env, { actor: actorClass === 'owner' ? 'owner' : APPS, taskId: task.taskId, operation: operation, outcome: to, version: version });
      task.status = to; task.version = version;
    }
    function openRemoval(c, env, task) {
      if (!c.rows('removals').some(function (r) { return r.taskId === task.taskId; }))
        c.append('removals', { placeId: task.placeId, taskId: task.taskId, openedAtUtc: env.now(), status: 'open' });
    }

    /** new → available | private_review | human_review. Deterministic; no model involved. */
    function triage(c, env) {
      var moved = 0, tasks = c.rows('tasks').filter(function (x) { return x.status === 'new'; });
      for (var i = 0; i < tasks.length; i++) {
        var t = tasks[i], to = 'available';
        if (t.type === 'removal') to = 'human_review';
        else if (!env.placeIds.has(t.placeId)) to = 'private_review';
        move(c, env, t, to, 'system', 'triage');
        if (t.type === 'removal') openRemoval(c, env, t);
        moved++;
      }
      return moved;
    }

    function sweepExpired(c, env) {
      var stamp = env.now();
      var tasks = c.rows('tasks').filter(function (x) { return x.status === 'claimed' && x.claim && x.claim.expiresAt <= stamp; });
      for (var i = 0; i < tasks.length; i++) {
        var t = tasks[i];
        c.update('claims', { claimId: t.claim.claimId }, { state: 'expired' });
        var version = t.version + 1;
        c.update('tasks', { taskId: t.taskId }, { status: 'available', claim: null, version: version });
        audit(c, env, { actor: APPS, taskId: t.taskId, operation: 'claim_expiry', outcome: 'returned_to_queue', version: version });
      }
    }

    function refreshViews(s) {
      var rows = s.c.rows('tasks').filter(function (t) { return deps.AGENT_VISIBLE.indexOf(t.status) >= 0; })
        .sort(function (a, b) { return (a.priority - b.priority) || (a.createdAtUtc < b.createdAtUtc ? -1 : a.createdAtUtc > b.createdAtUtc ? 1 : 0); })
        .map(function (t) {
          var v = { taskId: t.taskId, placeId: t.placeId, type: t.type, priority: t.priority, observations: t.observations,
            text: t.authorisedText == null ? null : t.authorisedText, status: t.status, version: t.version };
          if (t.claim) v.claim = { agentId: t.claim.agentId, expiresAt: t.claim.expiresAt };
          return v;
        });
      s.w.replaceAll('tasks', rows);
    }

    // ───────── patches ─────────
    /** Returns the patches that are allowed. The processor may never write owner-only tables or states. */
    function guardPatches(patches) {
      return patches.filter(function (p) {
        if (OWNER_ONLY_TABS[p.tab]) return false;
        if (p.set && p.tab === 'tasks' && p.set.status && OWNER_ONLY_STATES[p.set.status]) return false;
        return true;
      });
    }
    function applyPatches(c, rec) {
      var ps = rec.patches || [];
      for (var i = 0; i < ps.length; i++) {
        var p = ps[i];
        if (OWNER_ONLY_TABS[p.tab] || (p.set && p.tab === 'tasks' && p.set.status && OWNER_ONLY_STATES[p.set.status])) continue;   // replay of a tampered record
        if (p.set) c.update(p.tab, p.match, p.set);
        else if (p.append) {
          var seq = p.append.seqInOp;
          if (!c.rows(p.tab).some(function (r) { return r.opId === rec.opId && r.seqInOp === seq; })) {
            var row = { opId: rec.opId }; for (var k in p.append) row[k] = p.append[k];
            c.append(p.tab, row);
          }
        }
      }
    }
    function copyResult(w, rec) { w.update('operations', { operationId: rec.opId }, { status: 'done', result: rec.result }); }
    function makeRecord(env, op, result, patches) {
      return { opId: op.operationId, actor: op.actor, type: op.type, taskId: op.taskId, idempotencyKey: op.idempotencyKey,
        payloadHash: env.sha(op.payload), result: result, patches: patches, processedAtUtc: env.now() };
    }

    /** A crash after the write-ahead record but before the patches: replay the (absolute, idempotent) patches. */
    function recoverUnapplied(s) {
      var recs = s.c.rows('results').filter(function (r) { return r.applied !== true; });
      for (var i = 0; i < recs.length; i++) {
        var rec = recs[i];
        applyPatches(s.c, rec);
        s.c.update('results', { opId: rec.opId }, { applied: true });
        if (s.w.rows('operations').some(function (o) { return o.operationId === rec.opId && o.status === 'pending'; })) copyResult(s.w, rec);
      }
    }

    /** Housekeeping before operations are applied. */
    function prepare(s, env) { recoverUnapplied(s); triage(s.c, env); sweepExpired(s.c, env); }

    /** Pending operations in submission order (seq, then table order). */
    function pendingOps(w) {
      return w.rows('operations').map(function (o, i) { return { o: o, i: i }; }).filter(function (x) { return x.o.status === 'pending'; })
        .sort(function (a, b) { return (a.o.seq - b.o.seq) || (a.i - b.i); }).map(function (x) { return x.o; });
    }

    /** Validate and apply ONE pending operation. Returns true if it was processed, false if its result already existed (crash recovery). */
    function processOne(s, env, op) {
      var done = s.c.rows('results').filter(function (r) { return r.opId === op.operationId; })[0];
      if (done) { copyResult(s.w, done); return false; }
      var first = s.c.rows('results').filter(function (r) { return r.actor === op.actor && r.idempotencyKey === op.idempotencyKey; })[0];
      var record;
      if (first && first.payloadHash === env.sha(op.payload)) {
        var dup = {}; for (var k in first.result) dup[k] = first.result[k]; dup.duplicateOf = first.opId;
        record = makeRecord(env, op, dup, []);
      } else if (first) {
        record = makeRecord(env, op, reject('idempotency_conflict'), []);
      } else {
        var r = apply(s, env, op);
        var allowed = guardPatches(r.patches);
        record = allowed.length === r.patches.length ? makeRecord(env, op, r.result, r.patches)
          : makeRecord(env, op, reject('forbidden_patch'), []);
      }
      var written = {}; for (var f in record) written[f] = record[f]; written.applied = false;
      s.c.append('results', written);                 // write-ahead record
      applyPatches(s.c, record);
      s.c.update('results', { opId: op.operationId }, { applied: true });
      copyResult(s.w, record);
      return true;
    }

    function operationErrors(op) {
      var shaped = {};
      for (var k in op) if (op[k] !== undefined && op[k] !== null) shaped[k] = op[k];
      return validate(deps.schemas.operation, shaped);
    }

    function apply(s, env, op) {
      var c = s.c, stamp = env.now();
      var agent = c.rows('agents').filter(function (a) { return a.agentId === op.actor; })[0];
      // Early rejections still leave a private audit entry (no task data, only the operation's own identifiers).
      var early = function (code, message) {
        return { result: reject(code, message), patches: [{ tab: 'audit', append: { seqInOp: 0, ts: stamp, actor: String(op.actor).slice(0, 32), taskId: String(op.taskId).slice(0, 20),
          operation: String(op.type).slice(0, 32), outcome: ('rejected:' + code).slice(0, 48), version: 0 } }] };
      };
      if (!agent) return early('unknown_agent');
      if (!agent.active || (env.identityCheck && !env.identityCheck(op.actor))) return early('agent_revoked');
      var toolName = deps.OP_TOOL[op.type];
      if (!toolName) return early('unknown_operation');
      var shape = operationErrors(op);
      if (shape.length) return early('invalid_operation', shape[0]);
      // Defence in depth: the operations table is writable by the service identity, so re-validate.
      var input = {}; for (var pk in op.payload) input[pk] = op.payload[pk];
      input.taskId = op.taskId; input.idempotencyKey = op.idempotencyKey;
      var errs = validate(deps.toolInput(toolName), input);
      if (errs.length) return early('invalid_payload', errs[0]);

      var task = c.rows('tasks').filter(function (t) { return t.taskId === op.taskId; })[0];
      if (!task || deps.AGENT_VISIBLE.indexOf(task.status) < 0) return early('unknown_task');
      var auditP = function (outcome, version) {
        return { tab: 'audit', append: { seqInOp: 0, ts: stamp, actor: op.actor, taskId: task.taskId, operation: op.type, outcome: outcome, version: version === undefined ? task.version : version } };
      };
      var rej = function (code, msg) { return { result: reject(code, msg), patches: [auditP('rejected:' + code)] }; };
      var setTask = function (set) { return { tab: 'tasks', match: { taskId: task.taskId }, set: set }; };
      var payload = op.payload;

      if (op.type === 'claim') {
        if (task.status === 'claimed') return rej('already_claimed');
        if (task.status !== 'available') return rej('not_available');
        var active = c.rows('claims').filter(function (x) { return x.agentId === op.actor && x.state === 'active'; });
        if (active.length >= MAX_ACTIVE_CLAIMS) return rej('too_many_claims');
        var ttl = payload.ttlMinutes === undefined ? LIMITS.claimDefaultMinutes : payload.ttlMinutes;
        var claim = { claimId: env.rid('clm_', 12), taskId: task.taskId, agentId: op.actor,
          expiresAt: new Date(env.nowMs() + ttl * 60000).toISOString(), version: task.version + 1 };
        return { result: { outcome: 'accepted', claim: claim, version: claim.version }, patches: [
          setTask({ status: 'claimed', version: claim.version, claim: { agentId: claim.agentId, claimId: claim.claimId, expiresAt: claim.expiresAt } }),
          { tab: 'claims', append: { seqInOp: 0, claimId: claim.claimId, taskId: claim.taskId, agentId: claim.agentId, expiresAt: claim.expiresAt, version: claim.version, state: 'active' } },
          auditP('claimed', claim.version)] };
      }

      if (op.type === 'flag') {
        var f = payload.flag, human = deps.sendsToHuman(f), version = task.version + 1;
        var priority = f === 'removal_request' ? 0 : Math.min(task.priority, 1);
        var flags = task.flags.slice(); if (flags.indexOf(f) < 0) flags.push(f);
        var set = { version: version, priority: priority, flags: flags };
        if (human) { set.status = 'human_review'; set.claim = null; }
        if (f === 'removal_request') set.exportSuspended = true;
        var patches = [setTask(set)];
        if (human && task.claim) patches.push({ tab: 'claims', match: { claimId: task.claim.claimId }, set: { state: 'released' } });
        if (f === 'removal_request') patches.push({ tab: 'removals', append: { seqInOp: 0, placeId: task.placeId, taskId: task.taskId, openedAtUtc: stamp, status: 'open' } });
        patches.push(auditP('flagged:' + f, version));
        if (human && !deps.canTransition(task.status, 'human_review', 'agent')) return rej('invalid_transition');
        return { result: { outcome: 'accepted', version: version, status: human ? 'human_review' : task.status }, patches: patches };
      }

      // proposal | review | draft: need a live claim held by the caller on the current version.
      var held = c.rows('claims').filter(function (x) { return x.claimId === payload.claimId; })[0];
      if (!held || held.agentId !== op.actor || held.taskId !== task.taskId) return rej('invalid_claim');
      if (held.state === 'expired' || (held.state === 'active' && held.expiresAt <= stamp)) return rej('claim_expired');
      if (held.state !== 'active') return rej('claim_used');
      if (task.status !== 'claimed') return rej('not_claimed');
      if (payload.version !== task.version) return rej('stale_version', 'current version is ' + task.version);

      if (op.type === 'draft') {
        return { result: { outcome: 'accepted', version: task.version }, patches: [
          { tab: 'drafts', append: { seqInOp: 0, taskId: task.taskId, actor: op.actor, ts: stamp, text: ts.sanitizeText(payload.draftText, LIMITS.draftChars).text, sent: false } },
          auditP('draft_saved')] };
      }
      var body;
      if (op.type === 'proposal') {
        var action = payload.action, field = payload.field, value = payload.value, sources = payload.sources;
        if (action === 'update_field') {
          if (!field || !(deps.AMENITY_VALUES[field] && deps.AMENITY_VALUES[field].indexOf(value) >= 0)) return rej('invalid_proposal', 'field/value not allowed');
        } else if (field || value) return rej('invalid_proposal', 'field/value only with update_field');
        if (action !== 'no_change' && !sources.length) return rej('evidence_required');
        body = { kind: 'place_update', action: action, field: field === undefined ? null : field, value: value === undefined ? null : value, sources: sources,
          rationale: ts.sanitizeText(payload.rationale, LIMITS.rationaleChars).text };
      } else {
        if (task.authorisedText == null) return rej('text_not_authorised', 'owner has not approved text for agents');
        var revised = ts.sanitizeText(payload.revisedText, LIMITS.commentChars);
        var risks = ts.detectRisks(revised.text);
        if (!revised.text || risks.length) return rej('unsafe_text', risks.join(','));
        body = { kind: 'revised_comment', revisedText: revised.text, rationale: ts.sanitizeText(payload.rationale, LIMITS.commentChars).text };
      }
      var nextVersion = task.version + 1;
      var prop = { seqInOp: 0, taskId: task.taskId, actor: op.actor, ts: stamp, taskVersion: nextVersion };
      for (var bk in body) prop[bk] = body[bk];
      return { result: { outcome: 'accepted', version: nextVersion, status: 'proposed' }, patches: [
        setTask({ status: 'proposed', version: nextVersion }),
        { tab: 'claims', match: { claimId: held.claimId }, set: { state: 'released' } },
        { tab: 'proposals', append: prop },
        auditP('proposed', nextVersion)] };
    }

    /** One synchronous pass: housekeeping, then every pending operation (stops early when `shouldStop()` is true). */
    function run(s, env, opts) {
      var o = opts || {}, processed = 0, skipped = 0, left = 0;
      prepare(s, env);
      var ops = pendingOps(s.w);
      for (var i = 0; i < ops.length; i++) {
        if (o.shouldStop && o.shouldStop(i)) { left = ops.length - i; break; }
        if (processOne(s, env, ops[i])) processed++; else skipped++;
      }
      refreshViews(s);
      return { processed: processed, recovered: skipped, remaining: left };
    }

    return { ingest: ingest, triage: triage, move: move, audit: audit, openRemoval: openRemoval, sweepExpired: sweepExpired, refreshViews: refreshViews,
      prepare: prepare, pendingOps: pendingOps, processOne: processOne, run: run, rowsToDrafts: rowsToDrafts, syncIntakeStatuses: syncIntakeStatuses,
      guardPatches: guardPatches, MAX_ACTIVE_CLAIMS: MAX_ACTIVE_CLAIMS };
  }

  var api = { createProcessor: createProcessor, INTAKE_COLS: INTAKE_COLS, OWNER_ONLY_STATES: OWNER_ONLY_STATES, OWNER_ONLY_TABS: OWNER_ONLY_TABS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else for (var k in api) root[k] = api[k];
})(typeof globalThis !== 'undefined' ? globalThis : this);

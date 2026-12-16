/**
 * Pequenos Passos · operations processor (plan 001).
 *
 * Runs under the OWNER'S account, in the same project as the Gmail intake, from the same time trigger (tick()).
 * It is the ONLY writer of the authoritative state in the private CONTROL spreadsheet. Agents never reach that file: the local
 * gateway can only append rows to the `operations` tab of the separate WORK spreadsheet, and this script reads them from there.
 *
 *   intake rows → tasks → triage → pending operations validated and applied → outcome written back to the operation row
 *   → agent view (WORK.tasks) refreshed → Intake.status mirrored → Status dashboard updated.
 *
 * The rules are NOT written here: they come from ProcessorCore.gs / Contracts.gs / Tables.gs, generated from agents/contracts by
 * agents/gmail/build.mjs, which is the same code the Node simulator runs (a parity test compares them).
 *
 * This script can never approve, reject, close or publish: those states and the `decisions` tab belong to the owner, who edits the
 * control spreadsheet by hand; the core refuses any patch that would write them. No network access (no UrlFetchApp), no Gmail here.
 *
 * Script properties: CONTROL_SHEET_ID, WORK_SHEET_ID (must differ). Owner functions (run from the editor): setupOperations,
 * registerAgent, revokeAgent, authoriseText, shutdown.
 */

var PO = {
  TIME_BUDGET_MS: 4 * 60 * 1000,      // Apps Script stops executions at 6 min; leave room to write status
  MAX_OPS_PER_RUN: 200,
  LOCK_WAIT_MS: 30 * 1000,
  AGENT_ID: /^[a-z0-9][a-z0-9-]{1,31}$/
};

var tablesCache_ = null;
/** Lazy on purpose: Apps Script does not guarantee the order in which project files are evaluated, so no top-level code may use another file. */
function tables_() {
  if (!tablesCache_) tablesCache_ = createTables({ neutraliseCell: neutraliseCell, unneutraliseCell: unneutraliseCell });
  return tablesCache_;
}

// ───────── entry points ─────────

/** The single time-driven trigger target: intake first, then the processor. A failure in one never prevents the other from running. */
function tick() {
  var out = {}, firstError = null, deadline = Date.now() + 5 * 60 * 1000;
  try { out.intake = runIntake_({ scheduled: true }); } catch (e) { firstError = firstError || e; }
  try { out.processor = runProcessor_({ scheduled: true, deadline: deadline }); } catch (e) { firstError = firstError || e; }
  if (firstError) throw firstError;
  return out;
}

/** Manual run of the processor only. */
function processRun() { return runProcessor_({ scheduled: false }); }

/** Owner, once, after setup(): creates the processor tabs in both spreadsheets and enables processing. Needs WORK_SHEET_ID. */
function setupOperations() {
  var control = openControl_(), work = openWork_();
  ensureTables_(control, 'control', tables_());
  ensureTables_(work, 'work', tables_());
  PropertiesService.getScriptProperties().setProperty('PROCESS_ENABLED', 'true');
  PropertiesService.getScriptProperties().setProperty('ENABLED', 'true');
  ensureTrigger_();
  return 'processor ready: tabs checked, 1 trigger (tick) every ' + PP.INTERVAL_MINUTES + ' minutes';
}

/** Owner: allow an agent identity (the same ID the gateway authenticates). Revocation: revokeAgent. */
function registerAgent(agentId) { return setAgentActive_(agentId, true); }
function revokeAgent(agentId) { return setAgentActive_(agentId, false); }

/**
 * Owner: make a task's text visible to agents, after YOU have anonymised it. Same strict rule as the simulator:
 * HTML is stripped, then any detected risk (contact details, child information, injection patterns...) blocks it.
 */
function authoriseText(taskId, anonymisedText) {
  return withLock_(function (control) {
    var c = new SheetStore_(control, 'control', tables_());
    var t = c.rows('tasks').filter(function (x) { return x.taskId === taskId; })[0];
    if (!t) throw new Error('unknown task');
    if (['available', 'claimed', 'private_review', 'proposed'].indexOf(t.status) < 0) throw new Error('task is in state ' + t.status);
    var clean = sanitizeText(anonymisedText, PPC.LIMITS.commentChars).text;
    var risks = detectRisks(clean);
    if (!clean || risks.length) throw new Error('text_not_clean: ' + (risks.join(',') || 'empty'));
    c.update('tasks', { taskId: taskId }, { authorisedText: clean });
    c.append('audit', { ts: new Date().toISOString(), actor: 'owner', taskId: taskId, operation: 'authorise_text', outcome: 'ok', version: t.version });
    SpreadsheetApp.flush();
    return 'ok';
  });
}

// ───────── processor run ─────────

function runProcessor_(opts) {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('ENABLED') !== 'true' || props.getProperty('PROCESS_ENABLED') !== 'true') return { skipped: 'disabled' };
  var lock = LockService.getScriptLock();
  var started = Date.now();
  var deadline = Math.min(started + PO.TIME_BUDGET_MS, opts.deadline || Infinity);
  if (started >= deadline) return { skipped: 'budget' };
  // Another run holds the lock: touch nothing (even a status write could interleave with its writes).
  if (!lock.tryLock(PO.LOCK_WAIT_MS)) return { skipped: 'locked' };
  var control = null, intake = null;
  try {
    control = openControl_();
    var work = openWork_();
    var cstore = new SheetStore_(control, 'control', tables_()), wstore = new SheetStore_(work, 'work', tables_());
    var places = loadPlaces_(control);
    var core = createProcessor(processorDeps_());
    var env = {
      now: function () { return new Date().toISOString(); },
      nowMs: function () { return Date.now(); },
      rid: function (prefix, n) { return prefix + Utilities.getUuid().replace(/-/g, '').slice(0, n); },
      sha: sha_,
      placeIds: { has: function (id) { return places[String(id)] === true; } },
      identityCheck: null            // revocation = agents.active in the control sheet (kept by the owner)
    };
    var s = { c: cstore, w: wstore };

    // 1. Intake rows that have no task yet become tasks (the same ingest the simulator uses).
    intake = control.getSheetByName(PP.TAB_INTAKE);
    var ingested = { created: 0, duplicate: 0, invalid: 0 };
    if (intake && intake.getLastRow() > 1) {
      var values = intake.getRange(2, 1, intake.getLastRow() - 1, PP.COLS.length).getValues();
      ingested = core.ingest(cstore, env, core.rowsToDrafts(values));
    }
    // 2. Forged or hand-mangled operation rows must not block the queue.
    var corrupt = wstore.closeCorrupt('operations', { outcome: 'rejected', code: 'corrupt_row', message: 'corrupt_row' });
    // 3. Housekeeping + pending operations, within the time budget. Anything left stays `pending` for the next run.
    var res = core.run(s, env, { shouldStop: function (i) { return i >= PO.MAX_OPS_PER_RUN || Date.now() >= deadline; } });
    // 4. Mirror task statuses into Intake.status so the dashboard counts only open items.
    core.syncIntakeStatuses(intake && intake.getLastRow() > 1 ? new NeutralisingSheet_(intake) : { getLastRow: function () { return 0; } }, cstore.rows('tasks'));
    SpreadsheetApp.flush();
    var complete = res.remaining === 0;
    writeStatus_({ processorLastRunUtc: new Date(started).toISOString(), processorLastResult: complete ? 'ok' : 'partial',
      processedInLastRun: String(res.processed), operationsLeftInLastRun: String(res.remaining), invalidIntakeRows: String(ingested.invalid), closedCorruptOperations: String(corrupt),
      processorLastSuccessUtc: complete ? new Date(started).toISOString() : undefined, processorError: '' }, intake);
    return { processed: res.processed, recovered: res.recovered, remaining: res.remaining, ingested: ingested.created, corrupt: corrupt };
  } catch (e) {
    // Only the error class and a short message; never operation payloads.
    try { writeStatus_({ processorLastRunUtc: new Date(started).toISOString(), processorLastResult: 'error', processorError: String(e && e.name || 'Error') + ': ' + String(e && e.message || '').slice(0, 120) }, null); } catch (ignore) { /* best effort */ }
    throw e;
  } finally {
    lock.releaseLock();
  }
}

function processorDeps_() {
  return { validate: PPC.validate, schemas: PPC.SCHEMAS, toolInput: function (name) { return PPC.TOOL_INPUTS[name]; }, OP_TOOL: PPC.OP_TOOL, LIMITS: PPC.LIMITS,
    AMENITY_VALUES: PPC.AMENITY_VALUES, AGENT_VISIBLE: PPC.AGENT_VISIBLE, canTransition: PPC.canTransition, sendsToHuman: PPC.sendsToHuman,
    ts: { sanitizeText: sanitizeText, detectRisks: detectRisks, neutraliseCell: neutraliseCell, unneutraliseCell: unneutraliseCell } };
}

/** SHA-256 hex of JSON.stringify(value): identical to the simulator's hash (computeDigest returns SIGNED bytes). */
function sha_(value) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify(value), Utilities.Charset.UTF_8), hex = '';
  for (var i = 0; i < bytes.length; i++) { var b = bytes[i] < 0 ? bytes[i] + 256 : bytes[i]; hex += (b < 16 ? '0' : '') + b.toString(16); }
  return hex;
}

/** Wraps a sheet so that every cell written through setValues is formula-neutralised (used for the Intake.status mirror). */
function NeutralisingSheet_(sheet) { this.sheet = sheet; }
NeutralisingSheet_.prototype.getLastRow = function () { return this.sheet.getLastRow(); };
NeutralisingSheet_.prototype.getRange = function (r, c, nr, nc) {
  var range = this.sheet.getRange(r, c, nr, nc);
  return { getValues: function () { return range.getValues(); },
    setValues: function (vals) { range.setValues(vals.map(function (row) { return row.map(neutraliseCell); })); } };
};

// ───────── helpers ─────────

function openWork_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('WORK_SHEET_ID');
  if (!id) throw new Error('Set the WORK_SHEET_ID script property');
  if (id === props.getProperty('CONTROL_SHEET_ID')) throw new Error('WORK_SHEET_ID must be a different spreadsheet from CONTROL_SHEET_ID');
  return SpreadsheetApp.openById(id);
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(PO.LOCK_WAIT_MS)) throw new Error('busy: another run holds the lock; try again');
  try { return fn(openControl_()); } finally { lock.releaseLock(); }
}

function setAgentActive_(agentId, active) {
  if (!PO.AGENT_ID.test(String(agentId))) throw new Error('invalid agent id');
  return withLock_(function (control) {
    var c = new SheetStore_(control, 'control', tables_());
    if (!c.update('agents', { agentId: agentId }, { active: active })) c.append('agents', { agentId: agentId, active: active });
    SpreadsheetApp.flush();
    return (active ? 'registered ' : 'revoked ') + agentId;
  });
}

/** Exactly one trigger, whatever ran before (also replaces an older intakeRun trigger). */
function ensureTrigger_() {
  removeTriggers_();
  ScriptApp.newTrigger('tick').timeBased().everyMinutes(PP.INTERVAL_MINUTES).create();
}

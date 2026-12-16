/**
 * Pequenos Passos · read-only Gmail intake (plan 001, package B).
 *
 * Runs under the OWNER'S dedicated account. Reads mail through the advanced Gmail service with the
 * gmail.readonly scope only. It never replies, forwards, labels, trashes or deletes, never opens
 * attachments, never follows links, and never stores sender details or message bodies:
 * the control spreadsheet gets a message ID, an opaque task ID, dates, structured observations
 * and reason codes. The original stays in Gmail; the owner follows the link to read it.
 *
 * Needs TextSafety.gs (generated from agents/contracts/text-safety.cjs by agents/gmail/build.mjs).
 *
 * Setup (owner, see agents/ACTIVATION.md):
 *   1. Project Settings → Script properties: CONTROL_SHEET_ID = <id of the PRIVATE control spreadsheet>.
 *   2. Paste the place IDs (node agents/gmail/place-ids.mjs) into the "Places" tab, column A.
 *   3. Run setup() once. It creates tabs and exactly one 15-minute trigger (tick: intake, then the operations processor).
 *   3b. For the processor: set WORK_SHEET_ID and run setupOperations() (see Operations.gs and agents/ACTIVATION.md).
 *   4. Rollback: run shutdown().
 */

var PP = {
  INTERVAL_MINUTES: 15,
  OVERLAP_MS: 2 * 60 * 60 * 1000,          // re-read the last 2 h on every run
  INITIAL_LOOKBACK_DAYS: 30,
  PAGE_SIZE: 100,
  MAX_LIST: 2000,
  MAX_NEW_PER_RUN: 200,
  CHUNK: 20,
  TIME_BUDGET_MS: 4 * 60 * 1000,           // Apps Script stops executions at 6 min
  LOCK_WAIT_MS: 30 * 1000,
  GET_ATTEMPTS: 3,
  GIVE_UP_AFTER_FAILED_RUNS: 5,
  MAX_BODY_CHARS: 20000,
  MAX_RECOVERY_DAYS: 31,
  TAB_INTAKE: 'Intake', TAB_PLACES: 'Places', TAB_STATUS: 'Status',
  QUERY_SUBJECTS: 'subject:(Contribuição OR Contribution OR "Pedir remoção" OR "Request removal") -from:me',
  COLS: ['messageId', 'taskId', 'threadId', 'receivedAtUtc', 'receivedLisbon', 'placeId', 'type', 'priority', 'status', 'reason',
         'observations', 'flags', 'lang', 'gmailLink', 'ingestedAtUtc']
};

// ───────── entry points ─────────

/** Run once by the owner. Idempotent: always leaves exactly one trigger. */
function setup() {
  var ss = openControl_();
  ensureTab_(ss, PP.TAB_INTAKE, PP.COLS);
  ensureTab_(ss, PP.TAB_PLACES, ['placeId']);
  ensureTab_(ss, PP.TAB_STATUS, ['key', 'value']);
  ensureTrigger_();   // one trigger, tick(): intake first, then the operations processor (Operations.gs) when it has been set up
  PropertiesService.getScriptProperties().setProperty('ENABLED', 'true');
  return 'ready: 1 trigger every ' + PP.INTERVAL_MINUTES + ' minutes';
}

/** Rollback / kill switch: deletes the intake and processor triggers and disables manual runs too. */
function shutdown() {
  removeTriggers_();
  PropertiesService.getScriptProperties().setProperty('ENABLED', 'false');
  PropertiesService.getScriptProperties().setProperty('PROCESS_ENABLED', 'false');
  return 'stopped';
}

/** Intake only (manual runs and the intake half of tick()). The scheduled trigger is tick() in Operations.gs. */
function intakeRun() {
  return runIntake_({ scheduled: true });
}

/** Manual recovery of an older interval, e.g. recoverRange('2026-05-01T00:00:00Z', '2026-05-03T00:00:00Z'). */
function recoverRange(fromIso, toIso) {
  var from = Date.parse(fromIso), to = Date.parse(toIso);
  if (!(from > 0) || !(to > from)) throw new Error('recoverRange: invalid interval');
  if (to - from > PP.MAX_RECOVERY_DAYS * 86400000) throw new Error('recoverRange: at most ' + PP.MAX_RECOVERY_DAYS + ' days at a time');
  return runIntake_({ scheduled: false, fromMs: from, toMs: to });
}

// ───────── core ─────────

function runIntake_(opts) {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('ENABLED') !== 'true') return { skipped: 'disabled' };
  var lock = LockService.getScriptLock();
  var started = Date.now();
  // Another run holds the lock: do not touch the sheets at all (even a status write could interleave with its writes).
  if (!lock.tryLock(PP.LOCK_WAIT_MS)) return { skipped: 'locked' };
  try {
    var ss = openControl_();
    var sheet = ss.getSheetByName(PP.TAB_INTAKE);
    if (!sheet) throw new Error('Run setup() first');
    var places = loadPlaces_(ss);
    var known = loadKnownIds_(sheet);
    var watermark = Number(props.getProperty('WATERMARK_MS')) || 0;
    var q = PP.QUERY_SUBJECTS;
    if (opts.scheduled) {
      var afterMs = (watermark ? watermark : started - PP.INITIAL_LOOKBACK_DAYS * 86400000) - PP.OVERLAP_MS;
      q += ' after:' + Math.floor(afterMs / 1000);
    } else {
      q += ' after:' + Math.floor(opts.fromMs / 1000) + ' before:' + Math.ceil(opts.toMs / 1000);
    }

    var complete = true, ids = [], pageToken = null;
    do {
      var page = Gmail.Users.Messages.list('me', { q: q, maxResults: PP.PAGE_SIZE, pageToken: pageToken || undefined });
      var msgs = (page && page.messages) || [];
      for (var i = 0; i < msgs.length; i++) ids.push(msgs[i].id);
      pageToken = page && page.nextPageToken;
      if (Date.now() - started > PP.TIME_BUDGET_MS && pageToken) { complete = false; break; }
    } while (pageToken && ids.length < PP.MAX_LIST);
    if (pageToken) complete = false;

    // Dedupe by Gmail MESSAGE id (never by thread): two messages in one thread are two tasks.
    var fresh = [], seen = dict_();
    for (var j = 0; j < ids.length; j++) { if (!known[ids[j]] && !seen[ids[j]]) { seen[ids[j]] = true; fresh.push(ids[j]); } }
    if (fresh.length > PP.MAX_NEW_PER_RUN) { fresh = fresh.slice(0, PP.MAX_NEW_PER_RUN); complete = false; }

    var fails = dict_(JSON.parse(props.getProperty('FAILS') || '{}'));
    var rows = [], written = 0, failed = 0, ingestedAt = iso_(Date.now());
    var flush = function () {
      if (!rows.length) return;
      sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, PP.COLS.length).setValues(rows);   // one write per chunk
      for (var r = 0; r < rows.length; r++) known[rows[r][0]] = true;
      written += rows.length; rows = [];
      SpreadsheetApp.flush();
    };
    for (var n = 0; n < fresh.length; n++) {
      if (Date.now() - started > PP.TIME_BUDGET_MS) { complete = false; break; }
      var row = null;
      var msg = fetchMessage_(fresh[n]);
      if (msg) { row = buildRow_(msg, places, ingestedAt); delete fails[fresh[n]]; }
      else {
        fails[fresh[n]] = (fails[fresh[n]] || 0) + 1;
        if (fails[fresh[n]] >= PP.GIVE_UP_AFTER_FAILED_RUNS) { row = unreadableRow_(fresh[n], ingestedAt); delete fails[fresh[n]]; }
        else { failed++; complete = false; }
      }
      if (row) { rows.push(row); if (rows.length >= PP.CHUNK) flush(); }
    }
    flush();
    props.setProperty('FAILS', JSON.stringify(fails));   // null-prototype dictionaries stringify like plain objects

    // Progress is saved only after every write above succeeded and nothing was left over.
    if (opts.scheduled && complete) props.setProperty('WATERMARK_MS', String(started));
    var result = { written: written, listed: ids.length, failed: failed, complete: complete };
    writeStatus_({ lastRunUtc: iso_(started), lastResult: complete ? 'ok' : 'incomplete', newInLastRun: String(written),
      lastSuccessUtc: complete && opts.scheduled ? iso_(started) : undefined, lastError: failed ? failed + ' message(s) unreadable, will retry' : '' }, sheet);
    return result;
  } catch (e) {
    // Record only the error class and a short message from Google; never message content.
    try { writeStatus_({ lastRunUtc: iso_(started), lastResult: 'error', lastError: String(e && e.name || 'Error') + ': ' + String(e && e.message || '').slice(0, 120) }, null); } catch (ignore) { /* status is best effort */ }
    throw e;
  } finally {
    lock.releaseLock();
  }
}

function fetchMessage_(id) {
  for (var attempt = 1; attempt <= PP.GET_ATTEMPTS; attempt++) {
    try { return Gmail.Users.Messages.get('me', id, { format: 'full' }); }
    catch (e) { if (attempt < PP.GET_ATTEMPTS) Utilities.sleep(500 * Math.pow(2, attempt - 1)); }
  }
  return null;
}

// ───────── parsing (all text treated as untrusted data) ─────────

var KEYWORDS_ = [
  [/^(?:contribui[cç][aã]o)$/i, 'contribution', 'pt'], [/^contribution$/i, 'contribution', 'en'],
  [/^pedir remo[cç][aã]o$/i, 'removal', 'pt'], [/^request removal$/i, 'removal', 'en']
];
function stripReply_(s) { return String(s || '').normalize('NFC').trim().replace(/^(?:(?:re|fwd?|enc|res)\s*:\s*)+/i, ''); }

function parseSubject_(subject) {
  var m = /^(.{3,20}?)\s*·\s*([A-Za-z0-9._-]{1,64})$/.exec(stripReply_(subject));
  if (!m) return null;
  for (var i = 0; i < KEYWORDS_.length; i++) if (KEYWORDS_[i][0].test(m[1])) return { type: KEYWORDS_[i][1], lang: KEYWORDS_[i][2], placeId: m[2] };
  return null;
}
/** Subject has a known keyword and a "·" but the ID part is not a single clean token. */
function parseLooseSubject_(subject) {
  var m = /^(.{3,20}?)\s*·\s*(.+)$/.exec(stripReply_(subject));
  if (!m) return null;
  for (var i = 0; i < KEYWORDS_.length; i++) if (KEYWORDS_[i][0].test(m[1]))
    return { type: KEYWORDS_[i][1], lang: KEYWORDS_[i][2], tokens: m[2].trim().split(/[\s,;]+/).filter(Boolean).length };
  return null;
}

var OBS_LABELS_ = [
  [/^(estacionamento|parking)$/i, 'parking'], [/^(sombra|shade)$/i, 'shade'],
  [/^(entrada com carrinho|stroller entrance)$/i, 'stroller'], [/^(caf[eé] ou quiosque|caf[eé] or kiosk)$/i, 'cafe']
];
function parseObservations_(text) {
  var out = { parking: 'unknown', shade: 'unknown', stroller: 'unknown', cafe: 'unknown' };
  var lines = text.split('\n');
  for (var i = 0; i < lines.length; i++) {
    var m = /^\s*(.{3,30}?)\s*·\s*(sim|n[aã]o|yes|no)\s*$/i.exec(lines[i]);
    if (!m) continue;
    for (var k = 0; k < OBS_LABELS_.length; k++) if (OBS_LABELS_[k][0].test(m[1])) out[OBS_LABELS_[k][1]] = /^(sim|yes)$/i.test(m[2]) ? 'yes' : 'no';
  }
  return out;
}

function header_(msg, name) {
  var hs = (msg.payload && msg.payload.headers) || [];
  for (var i = 0; i < hs.length; i++) if (String(hs[i].name).toLowerCase() === name) return String(hs[i].value || '');
  return '';
}

/** Walk MIME parts; returns {text, html, attachments}. Never reads attachment content. */
function extractBody_(payload) {
  var res = { text: '', html: '', attachments: 0 };
  (function walk(part, depth) {
    if (!part || depth > 8) return;
    var hasFile = !!(part.filename && String(part.filename).length) || !!(part.body && part.body.attachmentId);
    if (hasFile) { res.attachments++; return; }
    var type = String(part.mimeType || '').toLowerCase();
    if (part.parts && part.parts.length) { for (var i = 0; i < part.parts.length; i++) walk(part.parts[i], depth + 1); return; }
    if (part.body && part.body.data && (type === 'text/plain' || type === 'text/html')) {
      var s = decode_(part.body.data);
      if (type === 'text/plain' && !res.text) res.text = s; else if (type === 'text/html' && !res.html) res.html = s;
    }
  })(payload, 0);
  return res;
}
function decode_(b64) {
  try { return Utilities.newBlob(Utilities.base64DecodeWebSafe(b64)).getDataAsString('UTF-8'); } catch (e) { return ''; }
}

var PERSONAL_ = { contact_email: 1, contact_url: 1, contact_phone: 1, contact_handle: 1, address: 1, identifier: 1, child_info: 1 };

function buildRow_(msg, places, ingestedAt) {
  var receivedMs = Number(msg.internalDate) || 0;
  var subject = header_(msg, 'subject');
  var parsed = parseSubject_(subject);
  var status = 'new', reason = 'ok', type = 'contribution', lang = 'pt', placeId = '';
  if (parsed) {
    type = parsed.type; lang = parsed.lang; placeId = parsed.placeId;
    if (!places[placeId]) { status = 'private_review'; reason = 'unknown_place'; }
  } else {
    var loose = parseLooseSubject_(subject);
    if (loose) { type = loose.type; lang = loose.lang; status = 'private_review'; reason = loose.tokens > 1 ? 'ambiguous_subject' : 'unknown_place'; }
    else { status = 'ignored'; reason = 'subject_unrecognised'; }
  }
  var obs = { parking: 'unknown', shade: 'unknown', stroller: 'unknown', cafe: 'unknown' }, flags = [], priority = 2;
  if (status !== 'ignored') {
    var body = extractBody_(msg.payload);
    var raw = body.text || body.html;
    var flagSet = {};
    if (raw.length > PP.MAX_BODY_CHARS) { flagSet.long_text = 1; raw = raw.slice(0, PP.MAX_BODY_CHARS); }
    var clean = sanitizeText(raw, PP.MAX_BODY_CHARS).text;
    var risks = detectRisks(raw);
    for (var i = 0; i < risks.length; i++) flagSet[risks[i]] = 1;
    if (body.attachments) flagSet.attachment = 1;
    if (type === 'removal') flagSet.removal_request = 1;
    else obs = parseObservations_(clean);
    flags = Object.keys(flagSet).sort();
    priority = type === 'removal' ? 0 : (flags.some(function (f) { return PERSONAL_[f] || f === 'injection'; }) ? 1 : 2);
    if (flags.length > 12) flags = flags.slice(0, 12);
  }
  var d = new Date(receivedMs);
  var lisbon = Utilities.formatDate(d, 'Europe/Lisbon', 'yyyy-MM-dd HH:mm');
  var row = [msg.id, 'tsk_' + Utilities.getUuid().replace(/-/g, '').slice(0, 12), msg.threadId, d.toISOString(), lisbon, placeId, type, priority,
    status, reason, JSON.stringify(obs), JSON.stringify(flags), lang, 'https://mail.google.com/mail/#all/' + msg.id, ingestedAt];
  return row.map(neutraliseCell);
}

function unreadableRow_(id, ingestedAt) {
  return [id, 'tsk_' + Utilities.getUuid().replace(/-/g, '').slice(0, 12), id, ingestedAt, '', '', 'contribution', 1, 'private_review', 'unreadable',
    JSON.stringify({ parking: 'unknown', shade: 'unknown', stroller: 'unknown', cafe: 'unknown' }), '[]', 'pt',
    'https://mail.google.com/mail/#all/' + id, ingestedAt].map(neutraliseCell);
}

// ───────── spreadsheet helpers ─────────

function openControl_() {
  var id = PropertiesService.getScriptProperties().getProperty('CONTROL_SHEET_ID');
  if (!id) throw new Error('Set the CONTROL_SHEET_ID script property');
  return SpreadsheetApp.openById(id);
}
function ensureTab_(ss, name, header) {
  var s = ss.getSheetByName(name) || ss.insertSheet(name);
  if (s.getLastRow() === 0) {
    s.getRange(1, 1, 1, header.length).setValues([header]);
    formatText_(s, header.length);   // Store.gs: plain-text cells, so IDs and timestamps are not converted into numbers or dates
  }
  return s;
}
function loadPlaces_(ss) {
  var s = ss.getSheetByName(PP.TAB_PLACES), out = dict_();
  if (!s || s.getLastRow() < 2) throw new Error('The Places tab is empty; refusing to classify every message as unknown');
  var v = s.getRange(2, 1, s.getLastRow() - 1, 1).getValues();
  for (var i = 0; i < v.length; i++) if (v[i][0]) out[String(v[i][0])] = true;
  return out;
}
function loadKnownIds_(sheet) {
  var out = dict_(), last = sheet.getLastRow();
  if (last < 2) return out;
  var v = sheet.getRange(2, 1, last - 1, 1).getValues();
  for (var i = 0; i < v.length; i++) if (v[i][0]) out[String(v[i][0])] = true;
  return out;
}
function writeStatus_(kv, intakeSheet) {
  var ss = openControl_();
  var s = ensureTab_(ss, PP.TAB_STATUS, ['key', 'value']);
  var cur = dict_();
  if (s.getLastRow() > 1) { var v = s.getRange(2, 1, s.getLastRow() - 1, 2).getValues(); for (var i = 0; i < v.length; i++) cur[v[i][0]] = v[i][1]; }
  for (var k in kv) if (kv[k] !== undefined) cur[k] = kv[k];
  if (intakeSheet && intakeSheet.getLastRow() > 1) {
    var rows = intakeSheet.getRange(2, 4, intakeSheet.getLastRow() - 1, 6).getValues();   // D..I → received … status
    var pending = 0, oldest = null;
    for (var r = 0; r < rows.length; r++) {
      var st = rows[r][5];
      if (CLOSED_STATUSES_[st] !== 1) { pending++; if (!oldest || rows[r][0] < oldest) oldest = rows[r][0]; }
    }
    cur.pendingIntake = String(pending);
    cur.oldestPendingUtc = oldest || '';
    cur.oldestPendingAgeHours = oldest ? String(Math.round((Date.now() - Date.parse(oldest)) / 360000) / 10) : '';
  }
  var out = [];
  for (var key in cur) out.push([key, neutraliseCell(String(cur[key]))]);
  if (s.getLastRow() > 1) s.getRange(2, 1, s.getLastRow() - 1, 2).clearContent();
  if (out.length) s.getRange(2, 1, out.length, 2).setValues(out);
}
/** Dictionary without a prototype: keys such as 'constructor', 'toString' or '__proto__' are ordinary, absent keys. */
function dict_(from) {
  var d = Object.create(null);
  if (from) for (var k in from) if (Object.prototype.hasOwnProperty.call(from, k)) d[k] = from[k];
  return d;
}
// Intake.status mirrors the queue state (see agents/gmail/bridge.mjs syncIntakeStatuses). Pending = anything not finished.
var CLOSED_STATUSES_ = { ignored: 1, approved: 1, rejected: 1, closed: 1, '': 1 };
function iso_(ms) { return new Date(ms).toISOString(); }

function removeTriggers_() {
  var ts = ScriptApp.getProjectTriggers();
  for (var i = 0; i < ts.length; i++) {
    if (['tick', 'intakeRun'].indexOf(ts[i].getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(ts[i]);
  }
}

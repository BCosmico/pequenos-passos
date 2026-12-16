// Mocked Google services for running the real Apps Script source locally in a vm sandbox.
// Nothing here touches the network. Forbidden services throw on any use.
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const dist = name => readFileSync(fileURLToPath(new URL(`../dist/${name}`, import.meta.url)), 'utf8');
const b64url = s => Buffer.from(s, 'utf8').toString('base64url');

const SUBJECT_WORDS = ['contribuição', 'contribution', 'pedir remoção', 'request removal'];
const norm = s => String(s).normalize('NFC').toLowerCase();

function toGmail(m) {
  const parts = [{ mimeType: 'text/plain', filename: '', body: { data: b64url(m.body ?? ''), size: (m.body ?? '').length } }];
  if (m.htmlBody) parts.push({ mimeType: 'text/html', filename: '', body: { data: b64url(m.htmlBody) } });
  for (const a of m.attachments ?? []) parts.push({ mimeType: a.mimeType, filename: a.filename, body: { attachmentId: 'ATT' + a.filename, size: a.size } });
  return { id: m.id, threadId: m.threadId, internalDate: String(m.internalDate), labelIds: ['INBOX'],
    payload: { mimeType: 'multipart/mixed', headers: [{ name: 'Subject', value: m.subject }, { name: 'From', value: m.from }], parts } };
}

export class FakeSheet {
  constructor(name) { this.name = name; this.data = []; this.writes = 0; this.failWriteAt = null; this.cleared = 0; }
  getName() { return this.name; }
  getLastRow() { let n = this.data.length; while (n > 0 && this.data[n - 1].every(c => c === '' || c === undefined)) n--; return n; }
  getRange(r, c, nr = 1, nc = 1) {
    const s = this;
    return {
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => s.data[r - 1 + i]?.[c - 1 + j] ?? '')),
      setValues(vals) {
        s.writes++;
        if (s.failWriteAt !== null && s.writes === s.failWriteAt) { s.failWriteAt = null; throw new Error('Service Spreadsheets failed (simulated)'); }
        vals.forEach((row, i) => row.forEach((v, j) => { (s.data[r - 1 + i] ??= [])[c - 1 + j] = v; }));
      },
      clearContent() { s.cleared++; for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) if (s.data[r - 1 + i]) s.data[r - 1 + i][c - 1 + j] = ''; },
    };
  }
  /** All cells below the header, as arrays (tests). */
  body() { return this.data.slice(1).filter(r => r && r.some(c => c !== '' && c !== undefined)); }
}

export function createWorld({ messages = [], places = ['lx-pi-39', 'lx-pi-16', 'lx-pi-96'], now = Date.parse('2026-05-10T12:00:00Z'), controlId = 'CONTROL-SHEET-ID-PLACEHOLDER', pageSize } = {}) {
  const clock = { t: now };
  const state = { messages: [...messages], failGet: new Map(), calls: { list: 0, get: 0, getIds: [], sleeps: [], triggersCreated: 0 }, lockHeldByOther: false,
    logs: [], props: {}, triggers: [], sheets: new Map() };
  const forbidden = name => new Proxy({}, { get() { throw new Error(`${name} must never be used by the intake`); } });

  const Gmail = { Users: { Messages: {
    list(userId, params) {
      state.calls.list++;
      if (userId !== 'me') throw new Error('only the mailbox owner');
      const q = params.q ?? '';
      const after = /after:(\d+)/.exec(q)?.[1], before = /before:(\d+)/.exec(q)?.[1];
      let list = state.messages.filter(m => SUBJECT_WORDS.some(w => norm(m.subject).includes(w)) &&
        (after === undefined || m.internalDate / 1000 >= Number(after)) && (before === undefined || m.internalDate / 1000 <= Number(before)))
        .sort((a, b) => b.internalDate - a.internalDate);
      const size = Math.min(params.maxResults ?? 100, pageSize ?? 100);
      const start = params.pageToken ? Number(params.pageToken.slice(1)) : 0;
      const slice = list.slice(start, start + size);
      return { messages: slice.map(m => ({ id: m.id, threadId: m.threadId })), ...(start + size < list.length ? { nextPageToken: 'p' + (start + size) } : {}) };
    },
    get(userId, id, params) {
      state.calls.get++; state.calls.getIds.push(id);
      if (params?.format !== 'full') throw new Error('unexpected format');
      const left = state.failGet.get(id);
      if (left === 'always' || left > 0) { if (left !== 'always') state.failGet.set(id, left - 1); throw new Error('Service unavailable (simulated)'); }
      const m = state.messages.find(x => x.id === id);
      if (!m) throw new Error('Requested entity was not found.');
      clock.t += state.getCostMs ?? 0;
      return toGmail(m);
    },
  } } };

  const ssFactory = id => {
    if (id !== controlId) throw new Error('No access to spreadsheet');
    return { getSheetByName: n => state.sheets.get(n) ?? null, insertSheet: n => { const s = new FakeSheet(n); state.sheets.set(n, s); return s; } };
  };
  const props = { getProperty: k => state.props[k] ?? null, setProperty: (k, v) => { state.props[k] = String(v); }, deleteProperty: k => { delete state.props[k]; } };
  const MockDate = class extends Date { constructor(...a) { a.length ? super(...a) : super(clock.t); } static now() { return clock.t; } };
  const fmt = (d, tz, pattern) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(d).map(x => [x.type, x.value]));
    return pattern.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute);
  };
  const sandbox = {
    Gmail, Date: MockDate, JSON, Math, Object, String, Number, Array, Error, RegExp, Intl, parseInt, parseFloat, isNaN,
    GmailApp: forbidden('GmailApp'), MailApp: forbidden('MailApp'), UrlFetchApp: forbidden('UrlFetchApp'), DriveApp: forbidden('DriveApp'),
    SpreadsheetApp: { openById: ssFactory, flush() {} },
    PropertiesService: { getScriptProperties: () => props },
    LockService: { getScriptLock: () => { let mine = false; return { tryLock: () => { if (state.lockHeldByOther || state.lockHeld) return false; state.lockHeld = mine = true; return true; }, releaseLock: () => { if (mine) { state.lockHeld = false; mine = false; } } }; } },
    ScriptApp: {
      newTrigger: fn => ({ timeBased: () => ({ everyMinutes: n => ({ create: () => { state.calls.triggersCreated++; const t = { fn, n, getHandlerFunction: () => fn }; state.triggers.push(t); return t; } }) }) }),
      getProjectTriggers: () => [...state.triggers], deleteTrigger: t => { state.triggers = state.triggers.filter(x => x !== t); },
    },
    Utilities: {
      getUuid: () => randomUUID(), sleep: ms => { state.calls.sleeps.push(ms); clock.t += ms; },
      formatDate: fmt, base64DecodeWebSafe: s => [...Buffer.from(s, 'base64url')], newBlob: bytes => ({ getDataAsString: () => Buffer.from(bytes).toString('utf8') }),
    },
    console: { log: (...a) => state.logs.push(a.join(' ')), info: (...a) => state.logs.push(a.join(' ')), warn: (...a) => state.logs.push(a.join(' ')), error: (...a) => state.logs.push(a.join(' ')) },
    Logger: { log: (...a) => state.logs.push(a.join(' ')) },
  };
  vm.createContext(sandbox);
  vm.runInContext(dist('TextSafety.gs'), sandbox, { filename: 'TextSafety.gs' });
  vm.runInContext(dist('Code.gs'), sandbox, { filename: 'Code.gs' });
  // Owner pre-steps: script property + Places tab (done manually in the real setup).
  state.props.CONTROL_SHEET_ID = controlId;
  const owner = {
    setup() { const r = sandbox.setup(); const p = state.sheets.get('Places'); p.getRange(2, 1, places.length, 1).setValues(places.map(x => [x])); return r; },
  };
  return { ctx: sandbox, state, clock, owner, intake: () => state.sheets.get('Intake'), status: () => Object.fromEntries((state.sheets.get('Status')?.body() ?? []).map(r => [r[0], r[1]])) };
}

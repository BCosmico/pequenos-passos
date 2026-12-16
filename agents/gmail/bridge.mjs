// Converts rows of the control sheet's Intake tab into task drafts for the queue processor.
// In production Apps Script does this inside Google; locally it connects package B to package C.
import { textSafety as ts } from '../contracts/index.mjs';

export const INTAKE_COLS = ['messageId', 'taskId', 'threadId', 'receivedAtUtc', 'receivedLisbon', 'placeId', 'type', 'priority', 'status', 'reason',
  'observations', 'flags', 'lang', 'gmailLink', 'ingestedAtUtc'];

export function rowsToDrafts(values) {
  return values.map(row => Object.fromEntries(INTAKE_COLS.map((c, i) => [c, typeof row[i] === 'string' ? ts.unneutraliseCell(row[i]) : row[i]])))
    .filter(r => r.status === 'new' || r.status === 'private_review')
    .map(r => ({ messageId: r.messageId, taskId: r.taskId, threadId: r.threadId, receivedAtUtc: r.receivedAtUtc, placeId: r.placeId, type: r.type,
      priority: Number(r.priority), status: r.status, reason: r.reason, observations: JSON.parse(r.observations), flags: JSON.parse(r.flags), lang: r.lang }));
}

/**
 * Mirrors the queue's task status into the Intake tab's `status` column, matched by message ID.
 * Without it the owner dashboard (Status tab: pendingIntake, oldestPending*) would count every row ever indexed.
 * In production the Apps Script processor does this after each run; here it connects package C back to package B.
 * Rows without a task (e.g. 'ignored') are left alone. Works on anything with getLastRow/getRange (Sheet or FakeSheet).
 */
export function syncIntakeStatuses(intakeSheet, engine) {
  const last = intakeSheet.getLastRow();
  if (last < 2) return 0;
  const statusCol = INTAKE_COLS.indexOf('status') + 1;
  const ids = intakeSheet.getRange(2, 1, last - 1, 1).getValues();
  const current = intakeSheet.getRange(2, statusCol, last - 1, 1).getValues();
  const byMessage = new Map(engine.c.rows('tasks').map(t => [t.messageId, t.status]));
  let changed = 0;
  const next = current.map(([old], i) => {
    const s = byMessage.get(String(ids[i][0]));
    if (s && s !== old) { changed++; return [s]; }
    return [old];
  });
  if (changed) intakeSheet.getRange(2, statusCol, next.length, 1).setValues(next);
  return changed;
}

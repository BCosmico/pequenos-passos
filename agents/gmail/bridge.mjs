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

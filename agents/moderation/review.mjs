// Human review gate. Only an owner decision can make text exportable; agent proposals
// never carry approval. A record is the minimum the exporter needs.
import { textSafety as ts, LIMITS } from '../contracts/index.mjs';

export function newReviewRecord({ taskId, placeId, proposedText, proposedBy }) {
  return { taskId, placeId, proposedBy, proposedText: String(proposedText ?? ''), decision: 'pending' };
}

/** Owner decision. `finalText` is what the owner actually approves (may differ from the proposal). */
export function ownerDecide(record, { decision, finalText, decidedAtUtc, deciderRole }) {
  if (deciderRole !== 'owner') throw new Error('forbidden: only the owner may decide');
  if (!['approved', 'rejected'].includes(decision)) throw new Error('decision must be approved or rejected');
  const next = { ...record, decision, decidedAtUtc, decidedBy: 'owner' };
  if (decision === 'approved') {
    const text = ts.sanitizeText(finalText ?? record.proposedText, LIMITS.commentChars + 1).text;
    next.finalText = text;
  }
  return next;
}

/** Why a record cannot be exported, or null. Strict: any detected risk blocks. */
export function exportBlocker(record) {
  if (record.decision !== 'approved' || record.decidedBy !== 'owner') return 'not_owner_approved';
  const text = record.finalText;
  if (typeof text !== 'string' || !text.trim()) return 'empty_text';
  if (text.length > LIMITS.commentChars) return 'too_long';
  if (/[<>]/.test(text) || ts.sanitizeText(text).text !== text.trim()) return 'markup';
  const risks = ts.detectRisks(text);
  if (risks.length) return `risk:${risks.join(',')}`;
  return null;
}

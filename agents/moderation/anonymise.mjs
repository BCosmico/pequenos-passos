// Anonymisation CANDIDATES. Regex redaction is best-effort: the result is always
// `pending_owner_approval`, and the owner must verify it before any agent sees free text.
import { textSafety as ts, LIMITS } from '../contracts/index.mjs';

export function proposeAnonymised(raw) {
  const clean = ts.sanitizeText(raw, LIMITS.graceMessageChars);
  const { text, counts } = ts.redact(clean.text);
  const candidate = text.slice(0, LIMITS.commentChars);
  return {
    candidate,
    truncated: text.length > LIMITS.commentChars,
    htmlRemoved: clean.html,
    redactions: counts,
    residualRisks: ts.detectRisks(candidate),
    status: 'pending_owner_approval', // never "safe"
  };
}

/** The only way text becomes visible to agents: an explicit owner approval record. */
export function approveAnonymised(candidate, { owner, approvedAtUtc, editedText }) {
  if (owner !== 'owner') throw new Error('only the owner can approve text');
  if (!/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(approvedAtUtc)) throw new Error('approvedAtUtc must be UTC ISO');
  const text = ts.sanitizeText(editedText ?? candidate.candidate, LIMITS.commentChars).text;
  const risks = ts.detectRisks(text);
  if (!text || risks.length) throw new Error(`text still has risks: ${risks.join(',') || 'empty'}`);
  return { text, approvedBy: 'owner', approvedAtUtc };
}

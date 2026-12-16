import { textSafety as ts } from '../contracts/index.mjs';

export const FLAGS = ['removal_request', 'closure_report', 'personal_data', 'abuse', 'spam', 'injection', 'other'];
export const HUMAN_FLAGS = ['removal_request', 'personal_data', 'abuse', 'injection'];   // also generated into the Apps Script bundle
const SENDS_TO_HUMAN = new Set(HUMAN_FLAGS);
export const sendsToHuman = flag => SENDS_TO_HUMAN.has(flag);

const SUBJECTS = [
  [/^(?:contribui[cç][aã]o)$/i, 'contribution', 'pt'], [/^contribution$/i, 'contribution', 'en'],
  [/^pedir remo[cç][aã]o$/i, 'removal', 'pt'], [/^request removal$/i, 'removal', 'en'],
];
/** Parse the exact subjects the site generates. Returns null for anything else. */
export function parseSubject(subject) {
  const s = String(subject ?? '').normalize('NFC').trim().replace(/^(?:(?:re|fwd?|enc|res)\s*:\s*)+/i, '');
  const m = /^(.{3,20}?)\s*·\s*([A-Za-z0-9._-]{1,64})$/.exec(s);
  if (!m) return null;
  for (const [re, type, lang] of SUBJECTS) if (re.test(m[1])) return { type, lang, placeId: m[2] };
  return null;
}

/** Deterministic triage: flags and priority (0 = urgent). */
export function classify({ type, text = '' }) {
  const risks = ts.detectRisks(text);
  const flags = [];
  if (type === 'removal') flags.push('removal_request');
  if (risks.some(r => r.startsWith('contact_') || ['address', 'identifier', 'child_info'].includes(r))) flags.push('personal_data');
  if (risks.includes('injection')) flags.push('injection');
  const priority = type === 'removal' ? 0 : flags.length ? 1 : 2;
  return { flags, risks, priority };
}

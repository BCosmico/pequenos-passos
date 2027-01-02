// Is this event for children or families, and for which ages? See plan 017, "Relevance" and "Ages".
// classify(raw) -> null (not published) | { ages: string[], ageNote?: { source: 'text', text: string } }
import { bandsFor } from '../../src/ages.mjs';
import { normalise } from './lib.mjs';

// Adult or senior titles are dropped even when the event has child evidence.
const ADULT_TITLE = /\bm\s*\/?\s*(16|18)\b|\badultos?\b|\bseniores?\b|\bsenior\b/i;
// Category words that name children, families or babies (matched on normalised text).
const CATEGORY = /\b(criancas?|infantil|infantis|familias?|bebes?|kids)\b/;
// Title phrases that name the audience (matched on normalised text).
const TITLE_EVIDENCE = /\b(bebes?|criancas?|infantil|em familia|de familias|para familias|pais e filhos)\b/;

// Explicit age wording, in the order it is tried. `text` is the wording as written in the source.
const AGE_PATTERNS = [
  // "dos 6 meses aos 3 anos"
  { re: /dos?\s+(\d{1,2})\s+(meses|anos)\s+aos?\s+(\d{1,2})\s+anos/i, band: (m) => (m[2].toLowerCase() === 'meses'
    ? { min: +m[1], max: +m[3] * 12, unit: 'months' } : { min: +m[1], max: +m[3], unit: 'years' }), range: true },
  // "dos 3 aos 6 anos", "3 a 6 anos", "3-6 anos"
  { re: /(?:dos?\s+)?(\d{1,2})\s*(?:a|aos|-|–)\s*(\d{1,2})\s*anos/i, band: (m) => ({ min: +m[1], max: +m[2], unit: 'years' }), range: true },
  // "6-36 meses"
  { re: /(\d{1,2})\s*(?:a|aos|-|–)\s*(\d{1,3})\s*meses/i, band: (m) => ({ min: +m[1], max: +m[2], unit: 'months' }), range: true },
  // "a partir dos 3 anos", "M/3", "maiores de 3"
  { re: /a partir dos?\s+(\d{1,2})\s+anos/i, band: (m) => ({ min: +m[1], unit: 'years' }) },
  { re: /\bM\/(\d{1,2})\b/, band: (m) => ({ min: +m[1], unit: 'years' }) },
  { re: /maiores de\s+(\d{1,2})/i, band: (m) => ({ min: +m[1], unit: 'years' }) },
  // "até aos 3 anos"
  { re: /at[ée]\s+(?:aos?\s+)?(\d{1,2})\s+anos/i, band: (m) => ({ min: 0, max: +m[1], unit: 'years' }), range: true },
  // "+6 anos"
  { re: /\+\s?(\d{1,2})\s+anos/i, band: (m) => ({ min: +m[1], unit: 'years' }) },
  // "para bebés" = 0 to 12 months
  { re: /\bpara\s+beb[eé]s\b/i, band: () => ({ min: 0, max: 12, unit: 'months' }) },
];

// Only a range (both ends, or up to a maximum) counts as title evidence; minimum-only wording needs other evidence.
function ageFrom(text, rangeOnly = false) {
  for (const { re, band, range } of AGE_PATTERNS) {
    if (rangeOnly && !range) continue;
    const m = String(text ?? '').match(re);
    if (!m) continue;
    const b = band(m);
    // "50 a 69 anos" or "25 a 30 anos" is not a children's range, so it is no evidence.
    if (rangeOnly && b.unit === 'years' && b.max > 18) continue;
    return { ages: bandsFor(b), text: m[0].trim() };
  }
  return null;
}

export function classify({ title, categories = [], familySection, ageText } = {}) {
  const name = String(title ?? '');
  const norm = normalise(name);
  if (ADULT_TITLE.test(name) || ADULT_TITLE.test(norm)) return null;

  const categoryEvidence = categories.some((c) => CATEGORY.test(normalise(c)));
  const titleEvidence = TITLE_EVIDENCE.test(norm) || ageFrom(name, true) !== null;
  if (familySection !== true && !categoryEvidence && !titleEvidence) return null;

  // Ages: the title first, then the source's age text. Nothing explicit means unknown.
  const own = String(ageText ?? '').trim();
  const babies = /^beb[eé]s$/i.test(own) ? { ages: bandsFor({ min: 0, max: 12, unit: 'months' }), text: own } : null;
  const found = ageFrom(name) ?? babies ?? (own ? ageFrom(own) : null);
  if (!found || !found.ages.length) return { ages: [] };
  return { ages: found.ages, ageNote: { source: 'text', text: found.text } };
}

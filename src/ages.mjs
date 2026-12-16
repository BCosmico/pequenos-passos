// Age bands, lenient overlap rule (owner decision, plan 005).
// A place or event appears under an age chip if its documented age range overlaps that chip at all.
// Unknown ages (no min and no max) never match. Months are the internal unit; intervals are half-open [lo, hi).
export const BANDS = { baby: [0, 12], toddler: [12, 36], preschool: [36, 72], school: [72, 144] };

const toMonths = (n, unit) => (unit === 'months' ? n : n * 12);

// { min?, max?, unit: 'years' | 'months' } -> band keys the range overlaps.
// Missing min = 0, missing max = open. Both missing = unknown = [].
export function bandsFor({ min, max, unit = 'years' } = {}) {
  if (min == null && max == null) return [];
  const lo = min == null ? 0 : toMonths(min, unit);
  const hi = max == null ? Infinity : toMonths(max, unit);
  if (!(hi > lo)) return [];
  return Object.entries(BANDS).filter(([, [a, b]]) => lo < b && hi > a).map(([k]) => k);
}

// Cascais playground dataset: faixas_etarias_ate_tres_anos (zone 0-3) and faixas_etarias_ate_doze_anos (zone 3-12).
export const CASCAIS_ZONES = { upto3: { min: 0, max: 3, unit: 'years' }, upto12: { min: 3, max: 12, unit: 'years' } };

export function cascaisAges(p) {
  const zones = [];
  if (p.faixas_etarias_ate_tres_anos === 'Sim') zones.push('upto3');
  if (p.faixas_etarias_ate_doze_anos === 'Sim') zones.push('upto12');
  const ages = [...new Set(zones.flatMap((z) => bandsFor(CASCAIS_ZONES[z])))];
  return { ages, ageNote: zones.length ? { source: 'cascais', zones } : undefined };
}

// Proposed age-band semantics (plan 005). Pure functions; months are the internal unit.
// Bands are half-open intervals in months, matching the chips: baby 0-1, toddler 1-3, preschool 3-6, school 6-12.
export const BANDS = { baby: [0, 12], toddler: [12, 36], preschool: [36, 72], school: [72, 144] };

const months = a => a.unit === 'months' ? a.value : a.value * 12;
const step = a => a.unit === 'months' ? 1 : 12; // size of the last counted unit

// Returns {lo, hi}: lo inclusive, hi exclusive (months), or null when a bound is not documented.
export function span(e) {
  const lo = e.min == null ? null : e.inclusive?.min === false ? months(e.min) + 1 : months(e.min);
  // Max: inclusive "até aos 12 anos" is ambiguous in Portuguese, so only an explicit true counts the whole last unit.
  const hi = e.max == null ? null : e.inclusive?.max === true ? months(e.max) + step(e.max) : months(e.max);
  return { lo, hi };
}

// A band qualifies only if the documented range covers the whole band.
export function bandsCovered(e) {
  const { lo, hi } = span(e);
  if (lo == null || hi == null) return [];
  return Object.entries(BANDS).filter(([, [a, b]]) => lo <= a && hi >= b).map(([k]) => k);
}

// Bands the range touches without covering (diagnostic: they stay unknown).
export function bandsPartial(e) {
  const { lo, hi } = span(e);
  if (lo == null && hi == null) return [];
  const covered = new Set(bandsCovered(e));
  return Object.entries(BANDS).filter(([k, [a, b]]) => !covered.has(k) && (lo ?? -Infinity) < b && (hi ?? Infinity) > a).map(([k]) => k);
}

// Resolve all evidence entries for ONE scope (one play area or equipment).
// Only primary sources (municipal, parish, operator) can qualify; secondary sources are leads.
// Two primary entries with different ranges conflict: nothing qualifies.
export function resolve(entries) {
  const primary = entries.filter(e => e.source?.type === 'primary' && e.source.verified !== false);
  if (!primary.length) return { status: entries.length ? 'not_eligible' : 'none', bands: [] };
  const key = e => JSON.stringify([e.min, e.max, e.inclusive]);
  if (new Set(primary.map(key)).size > 1) return { status: 'conflict', bands: [] };
  const bands = bandsCovered(primary[0]);
  return { status: bands.length ? 'usable' : 'partial_or_label', bands };
}

// Standalone rules for indoor venue candidates (plan 004). Not wired into production.
// Pure functions: no network, no clock (callers pass `today` as YYYY-MM-DD, Europe/Lisbon).

export const STATUSES = ['shortlist', 'listing_only', 'hold', 'no_offer_found'];
export const CATEGORIES = ['indoor_play_centre', 'shopping_centre_play', 'museum_science', 'theatre_performance', 'workshop_class'];
export const BUCKETS = { baby: [0, 1], toddler: [1, 3], preschool: [3, 6], school: [6, 12] };

const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + 'T00:00:00Z').toISOString().startsWith(s);

/** Returns a list of human-readable problems; empty means the record is internally valid. */
export function validateCandidate(c, today) {
  const p = [];
  const need = (cond, msg) => { if (!cond) p.push(msg); };
  need(/^indoor:[a-z0-9-]+$/.test(c.id ?? ''), 'id must match indoor:<slug>');
  need(STATUSES.includes(c.status), 'unknown status');
  need(CATEGORIES.includes(c.category), 'unknown category');
  need(['indoor', 'outdoor', 'mixed', 'unknown'].includes(c.setting), 'bad setting');
  need(isDate(c.reviewed), 'reviewed must be a date');
  need(c.coordinates === null || (typeof c.coordinates?.lat === 'number' && typeof c.coordinates?.lon === 'number' && c.coordinates.source), 'coordinates must be null or carry a source');
  for (const s of c.sources ?? []) {
    need(/^https:\/\//.test(s.url ?? ''), `source url must be https: ${s.url}`);
    need(isDate(s.fetched) && s.fetched <= today, `source fetched date invalid: ${s.url}`);
    need(s.kind === 'official', `only official sources are evidence: ${s.url}`);
  }
  const officialClaims = (c.sources ?? []).filter((s) => s.claims?.length);
  if (c.status === 'shortlist' || c.status === 'listing_only') {
    need(officialClaims.length > 0, 'publishable record needs an official source with claims');
    need((c.offers ?? []).length > 0, 'publishable record needs at least one offer');
    need(c.reuse?.status, 'reuse status required');
  }
  if (c.status === 'hold' || c.status === 'no_offer_found') need(c.holdReason, 'hold needs a reason');
  for (const o of c.offers ?? []) {
    need(['permanent', 'recurring', 'dated'].includes(o.type), `${o.id}: bad type`);
    need(String(o.id).startsWith(c.id + '#'), `${o.id}: offer id must extend venue id`);
    if (o.type === 'dated') need((o.dates ?? []).length && o.dates.every(isDate), `${o.id}: dated offer needs dates`);
    if (o.setting === 'indoor' || o.setting === 'outdoor') need(o.settingQuote, `${o.id}: ${o.setting} needs an operator quote`);
    if (o.ages) need(o.ages.quote && ['operator', 'official'].includes(o.ages.statedBy) && typeof o.ages.min === 'number', `${o.id}: ages need numeric min, quote and statedBy`);
    need(['stated', 'unknown'].includes(o.price?.status), `${o.id}: price status`);
    if (o.price?.status === 'stated') need(o.price.text, `${o.id}: stated price needs text`);
  }
  const settings = new Set((c.offers ?? []).map((o) => o.setting));
  if (c.setting === 'indoor') need((c.offers ?? []).length && [...settings].every((s) => s === 'indoor'), 'venue indoor requires every offer indoor with a quote');
  if (c.setting === 'mixed') need(settings.has('indoor') && (settings.size > 1), 'mixed needs an indoor offer and a non-indoor offer');
  if (c.setting === 'unknown') need(!settings.has('indoor'), 'venue unknown but an offer is indoor: use mixed');
  return p;
}

/** Offers still relevant on `today`. A dated offer ends after its last date. */
export function activeOffers(c, today) {
  return (c.offers ?? []).filter((o) => o.type !== 'dated' || o.dates.some((d) => d >= today));
}

/** Indoor filter: offers with an explicit indoor statement. Venue setting is never used. */
export function indoorOffers(venues, today) {
  return venues.filter((v) => v.status === 'shortlist' || v.status === 'listing_only')
    .flatMap((v) => activeOffers(v, today).filter((o) => o.setting === 'indoor').map((o) => ({ venue: v.id, offer: o.id })));
}

/** A bucket matches only when the stated range covers the whole bucket. Unknown never matches. */
export function bucketMatches(ages, bucket) {
  if (!ages) return false;
  const [lo, hi] = BUCKETS[bucket];
  return ages.min <= lo && (ages.max === null || ages.max >= hi);
}
export function ageFilter(offers, selected) {
  const shown = [], hidden = [];
  for (const x of offers) (selected.every((b) => bucketMatches(x.ages, b)) ? shown : hidden).push(x);
  return { shown, hidden };
}

/** An event never inherits the venue's or an offer's setting. */
export function eventSetting(event) {
  return event.settingQuote && ['indoor', 'outdoor'].includes(event.setting) ? event.setting : 'unknown';
}

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const STOP = new Set(['museu', 'lisboa', 'cascais', 'parque', 'jardim', 'fundacao', 'nacional', 'centro', 'teatro', 'infantil', 'park', 'hello', 'agua', 'rua', 'avenida']);
/** Possible catalogue overlaps by distinctive name tokens or identical normalised address. For review, not auto-merge. */
export function overlapCandidates(v, places) {
  const tokens = norm(v.name).split(/[^a-z0-9]+/).filter((t) => t.length >= 5 && !STOP.has(t));
  const addr = norm(v.address).replace(/[^a-z0-9]+/g, ' ').trim();
  const out = [];
  for (const pl of places) {
    const hay = norm(pl.name + ' ' + (pl.address ?? ''));
    const byToken = tokens.filter((t) => hay.includes(t));
    const byAddr = addr && norm(pl.address).replace(/[^a-z0-9]+/g, ' ').trim() === addr;
    if (byToken.length || byAddr) out.push({ id: pl.id, via: byAddr ? 'address' : byToken.join(',') });
  }
  return out;
}

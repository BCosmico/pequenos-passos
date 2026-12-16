// Standalone normaliser for a hypothetical Cascais family events feed (plan 006).
// NOT wired into scripts/import.mjs. Input shape is a synthetic, source-neutral raw record:
//   { uid, title, url, venue, audience: string[], status?: 'cancelled'|'postponed'|'confirmed',
//     price?, occurrences?: [{ start: ISO instant or local 'YYYY-MM-DD', status? }], start?, end? }
// Output mirrors public/data/events.json so the existing app could read it unchanged.
import { selectEvents } from '../../scripts/audit.mjs';

export const SOURCE_ID = 'cascaisCal';
export const ID_PREFIX = 'cs-ev-';
const FAMILY = new Set(['familias', 'familia', 'criancas', 'infantil', 'bebes', 'bebe']);
const BABY = new Set(['bebes', 'bebe']);

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const lisbon = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' });

/** A calendar day in Europe/Lisbon. Date-only strings are taken as already local. */
export function lisbonDay(value) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new Error(`invalid date: ${value}`);
  return lisbon.format(d);
}

/** Only an explicit family/children/baby audience qualifies. Everything else is dropped. */
export function familyAudience(labels = []) {
  const keys = labels.map(fold);
  return { family: keys.some((k) => FAMILY.has(k)), baby: keys.some((k) => BABY.has(k)) };
}

/** Refuse to run for a source whose reuse has not been confirmed in sources.json. */
export function assertReusable(source) {
  if (!source?.reuse || source.reuse.automatedAllowed !== true) {
    throw new Error(`source ${source?.id} is not cleared for automated reuse`);
  }
}

/**
 * Normalise one raw record. Returns { event } or { skipped: reason } or { cancelled: {id,...} }.
 * - dates come from actual occurrences only; a start/end range is never expanded.
 * - cancelled occurrences are dropped; a cancelled event is reported separately so saved links can say so.
 */
export function normaliseRecord(raw, source = { credit: 'Cascais (unconfirmed)' }) {
  if (!raw?.uid || !raw.title?.trim() || !/^https:\/\//.test(raw.url ?? '')) return { skipped: 'invalid' };
  const aud = familyAudience(raw.audience);
  if (!aud.family) return { skipped: 'not-family' };
  const id = ID_PREFIX + raw.uid;
  if (raw.status === 'cancelled') return { cancelled: { id, title: raw.title.trim(), url: raw.url } };
  const live = (raw.occurrences ?? []).filter((o) => o.status !== 'cancelled' && o.status !== 'postponed');
  const dates = [...new Set(live.map((o) => lisbonDay(o.start)))].sort();
  const allCancelled = (raw.occurrences ?? []).length > 0 && !dates.length;
  if (allCancelled) return { cancelled: { id, title: raw.title.trim(), url: raw.url } };
  const hasOccurrences = dates.length > 0;
  const start = hasOccurrences ? dates[0] : raw.start ? lisbonDay(raw.start) : null;
  const end = hasOccurrences ? dates[dates.length - 1] : raw.end ? lisbonDay(raw.end) : start;
  if (!start) return { skipped: 'no-date' };
  return { event: {
    id,
    title: raw.title.trim(),
    url: raw.url,
    venue: raw.venue?.trim() || null,
    dates: hasOccurrences ? dates : [],
    start, end,
    price: raw.price ?? null,
    audience: raw.audience.map(fold),
    ages: aud.baby ? ['baby'] : [],
    setting: 'unknown', // never inherited from the venue
    municipality: 'Cascais',
    occurrencesKnown: hasOccurrences,
    credit: source.credit,
  } };
}

/** Merge a whole feed: dedupe by uid (union of occurrences), return events, cancelled and skipped counts. */
export function normaliseFeed(rawList, source) {
  const byUid = new Map();
  for (const r of rawList) {
    const prev = byUid.get(r?.uid);
    if (!prev) { byUid.set(r?.uid, { ...r, occurrences: [...(r.occurrences ?? [])] }); continue; }
    prev.occurrences.push(...(r.occurrences ?? []));
    if (r.status === 'cancelled') prev.status = 'cancelled'; // a cancellation anywhere wins
  }
  const events = [], cancelled = [], skipped = {};
  for (const r of byUid.values()) {
    const out = normaliseRecord(r, source);
    if (out.event) events.push(out.event);
    else if (out.cancelled) cancelled.push(out.cancelled);
    else skipped[out.skipped] = (skipped[out.skipped] ?? 0) + 1;
  }
  return { events, cancelled, skipped };
}

const norm = (s) => fold(s).replace(/[^a-z0-9]+/g, ' ').trim();
/**
 * Compare Cascais events with Agenda LX events. Different municipalities, so a real duplicate is rare.
 * - duplicate: same normalised title, an overlapping date, and the same normalised venue (both non-empty).
 * - uncertain: same title and overlapping date, venue differs or unknown. Both kept; listed for review.
 */
export function crossMatch(lisbonEvents, cascaisEvents) {
  const duplicates = [], uncertain = [];
  for (const c of cascaisEvents) {
    for (const l of lisbonEvents) {
      if (norm(c.title) !== norm(l.title)) continue;
      const cd = new Set(c.dates.length ? c.dates : [c.start]);
      if (!(l.dates.length ? l.dates : [l.start]).some((d) => cd.has(d))) continue;
      const sameVenue = c.venue && l.venue && norm(c.venue) === norm(l.venue);
      (sameVenue ? duplicates : uncertain).push({ cascais: c.id, lisbon: l.id });
    }
  }
  return { duplicates, uncertain };
}

/**
 * Combine independent sources. Each is judged on its own with the production selectEvents rule
 * (all pages ok and at least 50% of the previous volume, otherwise keep its previous events).
 * `drop` removes confirmed duplicates from the Cascais side only.
 */
export function combine({ lisbon, cascais }) {
  const l = selectEvents(lisbon.events, lisbon.previous, lisbon.pagesOk, lisbon.pagesFailed);
  const c = selectEvents(cascais.events, cascais.previous, cascais.pagesOk, cascais.pagesFailed);
  const { duplicates, uncertain } = crossMatch(l.events, c.events);
  const dropIds = new Set(duplicates.map((d) => d.cascais));
  return {
    events: [...l.events, ...c.events.filter((e) => !dropIds.has(e.id))],
    health: { lisbon: { ok: l.ok }, cascais: { ok: c.ok } },
    duplicates, uncertain,
  };
}

/** Elapsed sessions are hidden. Matches the app: a range-only event is judged by its start. */
export function upcoming(events, today) {
  return events.filter((e) => (e.dates.length ? e.dates : [e.start]).some((d) => d >= today));
}

/** Weekend filter uses real occurrences only. Never infer a session between start and end. */
export function onDates(event, wanted) {
  return (event.dates.length ? event.dates : [event.start]).some((d) => wanted.includes(d));
}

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

// ---------------------------------------------------------------------------------------------
// Source adapters (research v2, 2026-12-16). Each turns one source record into the source-neutral
// raw shape above. They never invent an audience or a setting. Fixtures are synthetic.
// ---------------------------------------------------------------------------------------------

const stripHtml = (s) => String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const toHttps = (url, host) => {
  try { const u = new URL(url); if (u.hostname === host && u.protocol === 'http:') u.protocol = 'https:'; return u.href; } catch { return null; }
};

export const GEPAC_SOURCE = { id: 'gepacEvents', credit: 'GEPAC, Portal da Cultura (CC BY)' };
export const GEPAC_HOST = 'culturaportugal.gov.pt';

/**
 * GEPAC "Eventos do Portal da Cultura" (national, CC BY on dados.gov.pt). Fields: Name, Who (comma list),
 * Location (municipality), Where (HTML venue), StartDate/EndDate (naive local timestamps whose time part
 * is a template artefact, so only the DATE is used), Permanent, Url. No id, no cancellation field.
 * Returns a raw record, or { skip: reason } for permanent, undated, out-of-area or school-only items.
 */
export function adaptGepac(item, { municipalities = ['Cascais'] } = {}) {
  if (!municipalities.includes(item?.Location)) return { skip: 'out-of-area' };
  if (item.Permanent) return { skip: 'permanent' };
  if (!item.StartDate) return { skip: 'no-date' };
  const url = toHttps(item.Url, GEPAC_HOST);
  const slug = String(item.Url ?? '').split('/').filter(Boolean).slice(-2).join('-'); // e.g. gepac-2026-getting-ready
  const audience = String(item.Who ?? '').split(',').map(fold).filter(Boolean);
  if (audience.includes('comunidade escolar') && !audience.includes('familia')) return { skip: 'school-only' };
  return {
    uid: `gepac-${slug}`,
    title: stripHtml(item.Name),
    url,
    venue: stripHtml(item.Where) || null,
    audience,
    price: stripHtml(item.Price) || null,
    start: item.StartDate.slice(0, 10),
    end: (item.EndDate ?? item.StartDate).slice(0, 10),
  };
}

export const JSONLD_SOURCE = { id: 'tgvJsonLd', credit: 'Teatro Gil Vicente' };

/**
 * schema.org Event JSON-LD (Teatro Gil Vicente publishes TheaterEvent nodes on /programacao).
 * Audience only from an explicit schema.org field (audience.audienceType or typicalAgeRange);
 * a description that merely sounds child-friendly does not count, so most nodes are skipped.
 * eventStatus EventCancelled/EventPostponed is honoured. startDate is a real instant; the Lisbon day is used.
 */
export function adaptJsonLdEvent(node) {
  if (!node || !/Event$/.test(String(node['@type']))) return { skip: 'not-event' };
  if (!node.startDate || !node.url) return { skip: 'invalid' };
  const status = /Cancelled$/.test(node.eventStatus ?? '') ? 'cancelled' : /Postponed$/.test(node.eventStatus ?? '') ? 'postponed' : 'confirmed';
  const labels = [];
  const aud = node.audience?.audienceType ?? node.audience?.name;
  if (aud) labels.push(...String(aud).split(','));
  const range = String(node.typicalAgeRange ?? '');
  if (/^\d+-\d+$/.test(range) && Number(range.split('-')[1]) <= 12) labels.push('criancas');
  return {
    uid: `jsonld-${String(node.url).replace(/^https?:\/\/[^/]+\//, '').replace(/[^a-z0-9]+/gi, '-')}`,
    title: String(node.name ?? ''),
    url: node.url,
    venue: node.location?.name ?? null,
    audience: labels,
    status: status === 'cancelled' ? 'cancelled' : 'confirmed',
    occurrences: [{ start: node.startDate, status }],
  };
}

/** Run an adapter over a list and normalise; adapter skips are counted with the normaliser's. */
export function importFrom(adapter, items, source, opts) {
  const raws = [], adapterSkips = {};
  for (const it of items) {
    const r = adapter(it, opts);
    if (r.skip) adapterSkips[r.skip] = (adapterSkips[r.skip] ?? 0) + 1; else raws.push(r);
  }
  const out = normaliseFeed(raws, source);
  return { ...out, skipped: { ...adapterSkips, ...out.skipped } };
}

/**
 * Combine Agenda LX with any number of independent Cascais-side sources. Every source is judged alone by the
 * production selectEvents rule (all pages ok and at least 50% of the previous volume, otherwise keep previous).
 * Confirmed duplicates are dropped from the non-Lisbon side, then between non-Lisbon sources (first listed wins).
 */
export function combineMany({ lisbon, others }) {
  const l = selectEvents(lisbon.events, lisbon.previous, lisbon.pagesOk, lisbon.pagesFailed);
  const health = { lisbon: { ok: l.ok } };
  const duplicates = [], uncertain = [];
  const events = [...l.events];
  for (const [name, s] of Object.entries(others)) {
    const sel = selectEvents(s.events, s.previous, s.pagesOk, s.pagesFailed);
    health[name] = { ok: sel.ok };
    const against = [...l.events, ...events.filter((e) => !l.events.includes(e))];
    const x = crossMatch(against, sel.events);
    duplicates.push(...x.duplicates); uncertain.push(...x.uncertain);
    const drop = new Set(x.duplicates.map((d) => d.cascais));
    events.push(...sel.events.filter((e) => !drop.has(e.id)));
  }
  return { events, health, duplicates, uncertain };
}

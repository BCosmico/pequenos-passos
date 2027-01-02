// Event orchestrator (plan 017): reads every enabled source on its own, keeps that source's previous events
// when it fails, then removes duplicates and limits the horizon. No file access here.
import { lisbonDate } from '../catalogue.mjs';
import { classify as classifyKids } from './kids.mjs';
import { addDays, createFetcher, isDay, normalise } from './lib.mjs';

export const HORIZON_DAYS = 90;
const SHORT_HORIZON_DAYS = 60;
export const MAX_BYTES = 500_000;

// Rows published before v0.10.0 carry no source; they all came from Agenda LX.
export const sourceOf = (row) => row.source ?? (String(row.id).startsWith('lx-ev-') ? 'lx' : null);

// Municipality name (and optionally district) -> entry of data/areas.json, or null.
export function areaFinder(areas) {
  const byName = new Map();
  for (const a of areas) {
    const key = normalise(a.name.replace(/\s*\(.*\)$/, ''));
    byName.set(key, [...(byName.get(key) ?? []), a]);
  }
  return (name, district) => {
    const exact = areas.find((a) => a.name === name);
    if (exact) return exact;
    const matches = byName.get(normalise(name)) ?? [];
    const inDistrict = district ? matches.filter((a) => normalise(a.district) === normalise(district)) : matches;
    return inDistrict.length === 1 ? inDistrict[0] : null;
  };
}

// The newer of the last release's rows and the committed rows, by that source's fetchedAt.
function newest(key, previous, committed) {
  const pick = (data) => ({
    rows: (data?.events ?? []).filter((e) => sourceOf(e) === key),
    fetchedAt: data?.coverage?.sources?.events?.bySource?.[key]?.fetchedAt ?? null,
  });
  const a = pick(previous), b = pick(committed);
  if ((b.fetchedAt ?? '') > (a.fetchedAt ?? '')) return b;
  return a.fetchedAt || a.rows.length ? a : b;
}

// Published shape, with only the days from today to the horizon. Null when no day is left.
function publish({ id, source, title, url, venue, area, dates, price, ages, ageNote, today, until }) {
  const days = [...new Set(dates.filter((d) => isDay(d) && d >= today && d <= until))].sort();
  if (!days.length) return null;
  return {
    id, source: source.key, title, url, venue: venue ?? null,
    municipality: area.name, district: area.district,
    dates: days, start: days[0], end: days.at(-1), price: price ?? null,
    ages, ...(ageNote && { ageNote }), setting: 'unknown', credit: source.credit,
  };
}

function checkRaw(raw) {
  if (!raw?.sourceId || !raw.title || !/^https?:\/\//i.test(raw.url) || !Array.isArray(raw.dates) || !raw.dates.every(isDay)) {
    throw new Error(`unexpected record: ${JSON.stringify(raw).slice(0, 200)}`);
  }
}

// One source's records -> published rows. Repeated IDs (one record per day) are merged.
function convert(raws, { source, find, classify, today, until }) {
  const byId = new Map();
  let notForKids = 0, unknownArea = 0;
  for (const raw of raws) {
    checkRaw(raw);
    const id = `${source.key}-ev-${raw.sourceId}`;
    const seen = byId.get(id);
    if (seen) { seen.dates.push(...raw.dates); continue; }
    const kids = classify(raw);
    if (!kids) { notForKids++; continue; }
    const area = find(raw.municipality, raw.district);
    if (!area) { unknownArea++; continue; }
    byId.set(id, { ...raw, id, source, area, dates: [...raw.dates], ages: kids.ages, ageNote: kids.ageNote });
  }
  return { rows: [...byId.values()].map((r) => publish({ ...r, today, until })).filter(Boolean), notForKids, unknownArea };
}

// Same title and municipality with a day in common: the lowest priority number stays.
// Within one source the venue must match too, so two libraries' story hours both stay.
export function dedupe(rows, priority) {
  const kept = [], index = new Map();
  for (const row of [...rows].sort((a, b) => priority[a.source] - priority[b.source])) {
    const key = `${normalise(row.title)}|${row.municipality}`;
    const others = index.get(key) ?? [];
    const days = new Set(row.dates);
    if (others.some((o) => (o.source !== row.source || o.venue === row.venue) && o.dates.some((d) => days.has(d)))) continue;
    others.push(row);
    index.set(key, others);
    kept.push(row);
  }
  return kept.sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
}

const within = (rows, until) => rows.map((e) => {
  const dates = e.dates.filter((d) => d <= until);
  return dates.length ? { ...e, dates, start: dates[0], end: dates.at(-1) } : null;
}).filter(Boolean);

export async function runEvents({
  register, areas, previous, committed, now = new Date(), fetch, sleep, loaders = {}, classify = classifyKids,
}) {
  const today = lisbonDate(now);
  const until = addDays(today, HORIZON_DAYS);
  const checkedAt = new Date(now).toISOString();
  const enabled = register.filter((s) => s.enabled === true && s.commercialUse !== 'no');
  const fetcher = createFetcher({ ...(fetch && { fetch }), ...(sleep && { sleep }) });
  const find = areaFinder(areas);
  const results = [];

  for (const source of enabled) {
    const prior = newest(source.key, previous, committed);
    // Previous rows still to come, under today's rules (area list, horizon, credit).
    const before = prior.rows.map((e) => {
      const area = find(e.municipality, e.district);
      return area && publish({ ...e, source, area, dates: e.dates?.length ? e.dates : [e.start], ages: e.ages ?? [], today, until });
    }).filter(Boolean);
    try {
      const adapter = source.adapter ?? source.key;
      const load = loaders[adapter] ?? (await import(`./sources/${adapter}.mjs`)).default;
      const raws = await load({ fetchText: fetcher({ counted: source.key !== 'lx' }), today, source });
      const { rows, notForKids, unknownArea } = convert(raws, { source, find, classify, today, until });
      if (before.length && rows.length < before.length * 0.5) throw new Error(`record count fell ${before.length} -> ${rows.length}`);
      results.push({ source, rows, entry: { ok: true, records: raws.length, eligible: rows.length, notForKids, unknownArea, fetchedAt: checkedAt, checkedAt } });
    } catch (e) {
      results.push({ source, rows: before, entry: { ok: false, error: e.message, keptPrevious: before.length, fetchedAt: prior.fetchedAt, checkedAt } });
    }
  }

  const priority = Object.fromEntries(enabled.map((s) => [s.key, s.priority]));
  let events = dedupe(results.flatMap((r) => r.rows), priority);
  let horizonDays = HORIZON_DAYS;
  if (Buffer.byteLength(JSON.stringify(events)) > MAX_BYTES) {
    horizonDays = SHORT_HORIZON_DAYS;
    events = within(events, addDays(today, horizonDays));
  }
  const bySource = Object.fromEntries(results.map(({ source, entry }) => [source.key, { ...entry, published: events.filter((e) => e.source === source.key).length }]));
  return { events, bySource, enabled: enabled.map((s) => s.key), horizonDays };
}

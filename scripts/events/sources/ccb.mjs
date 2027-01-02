// CCB, category "Famílias", from its public events API (plan 018). One record per occurrence: the same
// event page (slug) is merged into one event with several days by the orchestrator.
import { addDays, decodeEntities, isDay, plainText } from '../lib.mjs';

export function parsePage(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('unexpected response (not JSON)'); }
  if (!Array.isArray(data?.events)) throw new Error('unexpected response (no events list)');
  const records = data.events.map((e) => {
    const slug = String(e.url ?? '').match(/\/evento\/([^/]+)\//)?.[1];
    const first = String(e.start_date ?? '').slice(0, 10), last = String(e.end_date ?? '').slice(0, 10);
    if (!slug || !isDay(first) || !isDay(last) || !e.title) throw new Error(`unreadable event: ${e.url}`);
    const dates = [first];
    for (let d = addDays(first, 1); d <= last && dates.length < 100; d = addDays(d, 1)) dates.push(d);
    return {
      sourceId: slug,
      title: plainText(e.title),
      url: e.url,
      venue: decodeEntities(e.venue?.venue ?? '') || null,
      municipality: 'Lisboa',
      district: 'Lisboa',
      dates,
      price: plainText(e.cost) || null,
      categories: (e.categories ?? []).map((c) => decodeEntities(c.name)),
      familySection: true,
      ageText: null,
    };
  });
  return { records, pages: Number(data.total_pages) || 1 };
}

export default async function load({ fetchText, today, source }) {
  const out = [];
  let pages = 1;
  for (let page = 1; page <= pages && page <= 5; page++) {
    const result = parsePage(await fetchText(`${source.urls[0]}&start_date=${today}&page=${page}`));
    out.push(...result.records);
    pages = result.pages;
  }
  if (!out.length) throw new Error('no family events returned');
  return out;
}

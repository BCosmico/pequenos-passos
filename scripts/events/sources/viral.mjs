// Viral Agenda: the kids listing of each district, first page only (plan 017). Facts and link only.
import { addDays, decodeEntities, lisbonDay, plainText } from '../lib.mjs';

// The 18 mainland districts plus Açores and Madeira, as used in the site's URLs.
export const DISTRICTS = [
  'aveiro', 'beja', 'braga', 'braganca', 'castelo-branco', 'coimbra', 'evora', 'faro', 'guarda', 'leiria', 'lisboa',
  'portalegre', 'porto', 'santarem', 'setubal', 'viana-do-castelo', 'vila-real', 'viseu', 'acores', 'madeira',
];
const ORIGIN = 'https://www.viralagenda.com';
const MAX_SPAN_DAYS = 100; // beyond the published horizon

const titleCase = (s) => s.replace(/\b\p{L}/gu, (c) => c.toUpperCase());

// Every day from start to end (inclusive). One already running counts from today, so the cap never hides it.
function daysBetween(start, end, today) {
  let last = end && end > start ? end : start;
  const first = today && start < today && last >= today ? today : start;
  if (last > addDays(first, MAX_SPAN_DAYS)) last = addDays(first, MAX_SPAN_DAYS);
  const days = [];
  for (let d = first; d <= last; d = addDays(d, 1)) days.push(d);
  return days;
}

// One district page -> Raw[]. Throws when the page is not the kids listing.
export function parseDistrict(html, district, today) {
  if (!/data-category="kids"/.test(html)) throw new Error(`${district}: not the kids listing (structure changed)`);
  const items = [];
  for (const chunk of String(html).split(/(?=<li\b)/)) {
    const open = chunk.match(/^<li\b[^>]*>/);
    if (!open || !/\bviral-item\b/.test(open[0])) continue;
    if (/viral-item-ads/.test(open[0])) continue; // advertising slot in the list, not an event
    const attr = (name) => open[0].match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];
    const url = attr('data-url');
    const start = attr('data-date-start');
    const id = attr('data-id') ?? url?.match(/\/events\/(\d+)\//)?.[1];
    if (!url || !id || !start || Number.isNaN(Date.parse(start))) throw new Error(`${district}: item without id, link or start date`);
    const title = plainText(chunk.match(/<div class="viral-event-title[^"]*">([\s\S]*?)<\/div>/)?.[1]);
    if (!title) throw new Error(`${district}: item without title`);
    // The municipality is the node link /pt/<district>/<municipality>; an item without one cannot be placed.
    const nodes = [...chunk.matchAll(/<a class="node-name"[^>]*href="\/pt\/[^"/]+\/([^"/?#]+)"[^>]*>([\s\S]*?)<\/a>/g)];
    if (!nodes.length) continue;
    const name = nodes.map((n) => plainText(n[2])).find(Boolean) || titleCase(decodeEntities(nodes[0][1]).replace(/-/g, ' '));
    const venue = plainText(chunk.match(/<a class="viral-event-place"[^>]*>([\s\S]*?)<\/a>/)?.[1]) || null;
    const category = plainText(chunk.match(/viral-event-box-cat[\s\S]*?<a [^>]*>([\s\S]*?)<\/a>/)?.[1]);
    const end = attr('data-date-end');
    const startDay = lisbonDay(start);
    items.push({
      sourceId: id,
      title,
      url: new URL(url, ORIGIN).href,
      venue,
      municipality: name,
      district,
      dates: daysBetween(startDay, end && !Number.isNaN(Date.parse(end)) ? lisbonDay(end) : null, today),
      price: null,
      categories: category ? [category] : [],
      familySection: true,
      ageText: null,
    });
  }
  return items;
}

export default async function load({ fetchText, today, source }) {
  const base = source.urls[0].replace(/\/+$/, '');
  const byId = new Map();
  for (const district of DISTRICTS) {
    const html = await fetchText(`${base}/${district}/kids`);
    for (const raw of parseDistrict(html, district, today)) {
      const seen = byId.get(raw.sourceId);
      if (seen) seen.dates = [...new Set([...seen.dates, ...raw.dates])];
      else byId.set(raw.sourceId, raw);
    }
  }
  if (!byId.size) throw new Error('no kids events in any district');
  return [...byId.values()];
}

// Museu do Oriente, "Crianças e Famílias" page (plan 018). Cards give a day and month without a year and have
// no page of their own, so each links to the listing.
import { plainText } from '../lib.mjs';
import { inferDate } from './porto.mjs';

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export function parsePage(html, today, url) {
  const out = [];
  for (const chunk of String(html).split(/(?=<div data-id=")/)) {
    const id = chunk.match(/^<div data-id="([\w-]+)"/)?.[1];
    if (!id || !chunk.includes('class="event-date"')) continue;
    const text = (name) => plainText(chunk.match(new RegExp(`class="${name}">([\\s\\S]*?)</div>`))?.[1]).replace(/‎/g, '').trim();
    const type = text('event-type');
    if (!/fam[ií]lias|crian[cç]as|beb[eé]s/i.test(type)) continue;
    const when = text('event-date').match(/(\d{1,2})\s+([a-zç]+)$/i);
    const month = when ? MONTHS.indexOf(when[2].toLowerCase()) + 1 : 0;
    const date = month ? inferDate(Number(when[1]), month, today) : null;
    const title = text('event-title');
    if (!date || !title) throw new Error(`unreadable card: ${id}`);
    out.push({
      sourceId: id,
      title,
      url,
      venue: 'Museu do Oriente',
      municipality: 'Lisboa',
      district: 'Lisboa',
      dates: [date],
      price: null,
      categories: [type],
      familySection: true,
      ageText: null,
    });
  }
  return out;
}

export default async function load({ fetchText, today, source }) {
  const out = parsePage(await fetchText(source.urls[0]), today, source.urls[0]);
  if (!out.length) throw new Error('no family activities found on the page');
  return out;
}

// Serralves activity cards (plan 018): title, place, "DD MMM YYYY | HH:MM". Only titles that name families or
// children pass the relevance rules. Activities held outside Serralves (other towns) are skipped.
import { decodeEntities, isDay } from '../lib.mjs';

const ORIGIN = 'https://www.serralves.pt/';
const MONTHS = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 };
const AT_SERRALVES = /serralves|^(museu$|museu de |parque|casa do cinema|ala |biblioteca|audit[óo]rio|treetop|capela|sala do servi)/i;

export function parsePage(html) {
  const out = [];
  let cards = 0;
  for (const chunk of String(html).split(/(?=data-bl-name="Flex Item")/)) {
    const href = chunk.match(/href="(atividades-serralves\/([^"\/]+)\/?)"/);
    if (!href) continue;
    cards++;
    const tokens = [...chunk.matchAll(/>([^<>]+)</g)].map((m) => decodeEntities(m[1]).replace(/\s+/g, ' ').trim()).filter(Boolean);
    const at = tokens.findIndex((t) => /^\d{1,2} [a-zç]{3} \d{4}\b/i.test(t));
    if (at < 2) continue; // no date in the card: it cannot be placed in time
    const [, d, mon, y] = tokens[at].match(/^(\d{1,2}) ([a-zç]{3}) (\d{4})/i);
    const date = `${y}-${String(MONTHS[mon.toLowerCase()]).padStart(2, '0')}-${d.padStart(2, '0')}`;
    if (!isDay(date)) throw new Error(`unreadable date: ${href[1]}`);
    const venue = tokens[at - 1];
    if (!AT_SERRALVES.test(venue)) continue;
    out.push({
      sourceId: href[2],
      title: tokens[at - 2],
      url: new URL(href[1], ORIGIN).href,
      venue,
      municipality: 'Porto',
      district: 'Porto',
      dates: [date],
      price: null,
      categories: [],
      familySection: false,
      ageText: null,
    });
  }
  if (!cards) throw new Error('no activity cards (structure changed)');
  return out;
}

export default async function load({ fetchText, source }) {
  const out = parsePage(await fetchText(source.urls[0]));
  if (!out.length) throw new Error('no dated activities at Serralves');
  return out;
}

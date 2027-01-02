// Agenda Porto, families section (plan 017). Cards link to /evento/DDMM-slug/ on the site root; the venue links to /local/...
import { addDays, decodeEntities, isDay, plainText } from '../lib.mjs';

const ORIGIN = 'https://www.agenda-porto.pt/';
const MONTHS = { Jan: 1, Fev: 2, Mar: 3, Abr: 4, Mai: 5, Jun: 6, Jul: 7, Ago: 8, Set: 9, Out: 10, Nov: 11, Dez: 12 };

// DD/MM -> the YYYY-MM-DD closest to today (the year is not in the link).
export function inferDate(day, month, today) {
  const y = Number(today.slice(0, 4));
  const candidates = [y - 1, y, y + 1].map((year) => `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`)
    .filter((d) => isDay(d) && new Date(Date.parse(`${d}T12:00:00Z`)).getUTCDate() === day);
  if (!candidates.length) return null;
  const distance = (d) => Math.abs(Date.parse(`${d}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`));
  return candidates.sort((a, b) => distance(a) - distance(b))[0];
}

// Page -> Raw[]. Cards are the blocks that hold an /evento/ link. Throws when none can be read.
export function parsePage(html, today) {
  const out = [];
  for (const chunk of String(html).split(/(?=data-bl-name="Flex Item")/)) {
    const link = chunk.match(/href="(evento\/[^"]+)"/);
    if (!link) continue;
    const href = decodeEntities(link[1]);
    const slug = href.match(/^evento\/([^/]+)\/?$/)?.[1];
    if (!slug) throw new Error(`unexpected event link: ${href}`);
    // Texts in order: venue, day, month, title, then the rest (price and tags are matched by pattern below).
    const tokens = [...chunk.matchAll(/>([^<>]+)</g)].map((m) => decodeEntities(m[1]).replace(/\s+/g, ' ').trim()).filter(Boolean);
    // The date block after the venue: "10 Jan", or a range "10 Jan 24 Jan 2027". The title follows it.
    const monthAt = tokens.findIndex((t, k) => Object.hasOwn(MONTHS, t) && /^\d{1,2}$/.test(tokens[k - 1] ?? ''));
    if (monthAt < 0) continue; // no date in the card: it cannot be placed in time
    let next = monthAt + 1;
    let last = null;
    if (/^\d{1,2}$/.test(tokens[next]) && Object.hasOwn(MONTHS, tokens[next + 1])) {
      last = [Number(tokens[next]), MONTHS[tokens[next + 1]]];
      next += 2;
    }
    if (/^20\d\d$/.test(tokens[next] ?? '')) next++;
    const date = inferDate(Number(tokens[monthAt - 1]), MONTHS[tokens[monthAt]], today);
    const end = last && inferDate(last[0], last[1], today);
    if (!date || (last && !end)) throw new Error(`unreadable date: ${href}`);
    const dates = [date];
    for (let d = addDays(date, 1); end && d <= end && dates.length <= 100; d = addDays(d, 1)) dates.push(d);
    const title = tokens[next];
    if (!title) throw new Error(`card without title: ${href}`);
    const venue = plainText(chunk.match(/href="(local\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/)?.[2]) || null;
    const price = tokens.find((t) => /gratuit|grátis|€/i.test(t)) ?? null;
    const categories = tokens.filter((t) => /fam[ií]lias?|crian[cç]as?|beb[eé]s?|infantil/i.test(t));
    out.push({
      sourceId: slug,
      title,
      url: new URL(href, ORIGIN).href,
      venue,
      municipality: 'Porto',
      district: 'Porto',
      dates,
      price,
      categories,
      familySection: true,
      ageText: null,
    });
  }
  return out;
}

export default async function load({ fetchText, today, source }) {
  const html = await fetchText(source.urls[0]);
  if (!/fam[ií]lias/i.test(html)) throw new Error('not the families section (structure changed)');
  const out = parsePage(html, today);
  if (!out.length) throw new Error('no family events found on the page');
  return out;
}

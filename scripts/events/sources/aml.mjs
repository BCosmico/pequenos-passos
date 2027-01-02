// Área Metropolitana de Lisboa agenda: children's events ("infantil"), this month and the next three (plan 017).
import { decodeEntities, isDay, plainText } from '../lib.mjs';

// Month page -> Raw[]. Throws when the page is not the agenda listing.
export function parseMonth(html, year, month) {
  if (!/class="[^"]*agenda-lista/.test(html)) throw new Error(`${year}-${month}: not the agenda listing (structure changed)`);
  if (!/class="[^"]*post-list/.test(html)) return []; // a month with no events
  const out = [];
  for (const chunk of String(html).split(/(?=<div class="col-md-4[^"]*agenda-item)/).slice(1)) {
    const day = chunk.match(/dia (\d{2}) \|/)?.[1];
    const link = chunk.match(/<h3 class="post-title">\s*<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    const municipality = plainText(chunk.match(/<a [^>]*class="data-mun[^"]*"[^>]*>([\s\S]*?)<\/a>/)?.[1]);
    if (!day || !link || !municipality) throw new Error(`${year}-${month}: card without day, title or municipality`);
    const date = `${year}-${String(month).padStart(2, '0')}-${day}`;
    if (!isDay(date)) throw new Error(`${year}-${month}: bad day ${day}`);
    const url = new URL(decodeEntities(link[1]), 'https://www.aml.pt/').href;
    const title = plainText(link[2]);
    if (!title) throw new Error(`${year}-${month}: card without title`);
    out.push({
      sourceId: new URL(url).pathname.split('/').filter(Boolean).pop(),
      title,
      url,
      venue: null,
      municipality,
      dates: [date],
      price: null,
      categories: [...chunk.matchAll(/<a [^>]*class="post-cat[^"]*"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => plainText(m[1])).filter(Boolean),
      familySection: true,
      ageText: null,
    });
  }
  return out;
}

export default async function load({ fetchText, today, source }) {
  const [y, m] = today.split('-').map(Number);
  const out = [];
  let months = 0;
  for (let i = 0; i <= 3; i++) {
    const d = new Date(Date.UTC(y, m - 1 + i, 1));
    const year = d.getUTCFullYear(), month = d.getUTCMonth() + 1;
    const html = await fetchText(`${source.urls[0]}?ano=${year}&mes=${String(month).padStart(2, '0')}&eventos[]=infantil`);
    months++;
    out.push(...parseMonth(html, year, month));
  }
  if (!out.length) throw new Error(`no children's events in ${months} months`);
  return out;
}

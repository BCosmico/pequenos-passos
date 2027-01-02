// Casa da Música agenda filtered by its own children's and family filters (plan 018). Non-commercial use only:
// ad-enabled builds drop these events. One record per session; the orchestrator merges the days of a page.
import { isDay, plainText } from '../lib.mjs';

export function parsePage(html, ageText = null) {
  const out = [];
  for (const chunk of String(html).split(/(?=<div itemscope itemtype="https:\/\/schema\.org\/Event")/).filter((c) => c.startsWith('<div itemscope'))) {
    const link = chunk.match(/<a href="(https:\/\/casadamusica\.com\/event\/([^"/?]+)\/)[^"]*"[^>]*itemprop="name">([\s\S]*?)<\/a>/);
    const date = chunk.match(/<time[^>]*datetime="(\d{4}-\d{2}-\d{2})/)?.[1];
    if (!link || !date || !isDay(date)) throw new Error('unreadable event card (structure changed)');
    out.push({
      sourceId: link[2],
      title: plainText(link[3]),
      url: link[1],
      venue: 'Casa da Música',
      municipality: 'Porto',
      district: 'Porto',
      dates: [date],
      price: plainText(chunk.match(/whitespace-nowrap">([^<]*(?:&euro;|€|Gratuit)[^<]*)</)?.[1]) || null,
      categories: [],
      familySection: true,
      ageText,
    });
  }
  return out;
}

export default async function load({ fetchText, source }) {
  const out = [];
  for (const { url, ageText = null } of source.urls) {
    const html = await fetchText(url);
    const rows = parsePage(html, ageText);
    if (!rows.length && !html.includes('Não foram encontrados eventos')) throw new Error('not the agenda page (structure changed)');
    out.push(...rows);
  }
  if (!out.length) throw new Error('no family events returned');
  return out;
}

// Council agendas published as RSS by Wiremaze (plan 017). One register entry per council; pubDate is the event date.
import { decodeEntities, lisbonDay, plainText } from '../lib.mjs';

const tags = (block, name) => [...block.matchAll(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'gi'))].map((m) => plainText(m[1]));

// RSS text -> Raw[]. An RSS channel with no items gives []; anything that is not RSS throws.
export function parseFeed(xml, source) {
  if (!/<rss[\s>]/i.test(xml) || !/<channel[\s>]/i.test(xml)) throw new Error(`${source.key}: not an RSS feed`);
  const items = [...xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)].map((m) => m[1]);
  const out = [];
  for (const item of items) {
    const title = tags(item, 'title')[0];
    const link = tags(item, 'link')[0];
    const guid = tags(item, 'guid')[0];
    const pub = tags(item, 'pubDate')[0];
    if (!title || !link || !pub) throw new Error(`${source.key}: item without title, link or pubDate`);
    if (!/^https?:\/\//i.test(link)) throw new Error(`${source.key}: item link is not a web address`);
    const when = Date.parse(pub);
    if (Number.isNaN(when)) throw new Error(`${source.key}: unreadable pubDate "${pub}"`);
    out.push({
      sourceId: guid || link,
      title,
      url: decodeEntities(link),
      venue: null,
      municipality: source.municipality,
      dates: [lisbonDay(when)],
      price: null,
      categories: tags(item, 'category').filter(Boolean),
      familySection: false,
      ageText: null,
    });
  }
  return out;
}

export default async function load({ fetchText, source }) {
  const xml = await fetchText(source.urls[0]);
  return parseFeed(xml, source);
}

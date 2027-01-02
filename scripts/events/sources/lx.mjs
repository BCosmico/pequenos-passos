// Agenda Cultural de Lisboa: its family, children and baby audiences, read to the last page.
import { plainText } from '../lib.mjs';

const AUDIENCE = ['criancas', 'familias', 'bebes'];

export default async function load({ fetchText, source }) {
  const out = [];
  let items = 0;
  for (let page = 1; page <= 60; page++) {
    const rows = JSON.parse(await fetchText(`${source.urls[0]}&page=${page}`));
    if (!Array.isArray(rows)) throw new Error('unexpected response: not a list');
    if (!rows.length) {
      if (!items || !out.length) throw new Error(`no family events found in ${items} entries`);
      return out;
    }
    for (const x of rows) {
      items++;
      const title = plainText(x.title?.rendered);
      if (!x.id || !title || !x.link) throw new Error('unexpected response: entry without id, title or link');
      const audience = Object.keys(x.target_audience ?? {});
      if (!audience.some((a) => AUDIENCE.includes(a))) continue;
      const venue = Object.values(x.venue ?? {})[0]?.name;
      const price = x.price_cat ? Object.values(x.price_cat)[0]?.name : null;
      out.push({
        sourceId: String(x.id), title, url: x.link,
        venue: venue ? plainText(venue) : null, municipality: 'Lisboa',
        dates: x.occurences?.length ? x.occurences : [x.StartDate].filter(Boolean),
        price: price ? plainText(price) : null,
        categories: audience, familySection: true,
        // The agenda's own "bebés" audience is explicit wording for the baby band.
        ageText: audience.includes('bebes') ? 'Para bebés' : null,
      });
    }
  }
  throw new Error('more than 60 pages');
}

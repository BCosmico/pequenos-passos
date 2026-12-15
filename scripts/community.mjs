import { readFileSync } from 'node:fs';

const read = path => JSON.parse(readFileSync(path, 'utf8'));
const valid = new Map([
  ['parking', ['free', 'paid', 'available', 'none']],
  ['shade', ['abundant', 'partial', 'available', 'none']],
  ['stroller', ['easy', 'difficult', 'accessible', 'no']],
  ['cafe', ['onsite', 'nearby', 'view', 'none']],
]);
const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value);

// Static, reviewed additions only. Never fetch submissions in a visitor's browser.
export function prepareCommunity(places, facts, approved) {
  const ids = new Set(places.map(p => p.id));
  const amenities = {}, comments = {};
  for (const [id, fields] of Object.entries(facts)) {
    if (!ids.has(id)) continue;
    amenities[id] = {};
    for (const [field, { value, url, checked, evidence }] of Object.entries(fields)) {
      if (!valid.get(field)?.includes(value) || !isDate(checked) ||
          typeof evidence !== 'string' || !evidence.trim() || new URL(url).protocol !== 'https:') {
        throw new Error(`Invalid evidence for ${id} / ${field}`);
      }
      amenities[id][field] = { value, url, checked };
    }
  }
  for (const [id, entries] of Object.entries(approved)) {
    if (!ids.has(id)) continue;
    comments[id] = entries.map(({ date, text }) => {
      if (!isDate(date) || typeof text !== 'string' || !text.trim() || text.length > 500) {
        throw new Error(`Invalid approved comment for ${id}`);
      }
      return { date, text: text.trim() };
    }).sort((a,b) => b.date.localeCompare(a.date));
  }
  return { amenities, comments };
}

export default prepareCommunity(read('public/data/places.json'), read('data/amenities.json'), read('data/comments.json'));

import { readFileSync } from 'node:fs';
import { idAliases } from '../src/aliases.mjs';
import { siteConfig } from './site-config.mjs';

const read = path => JSON.parse(readFileSync(path, 'utf8'));
const valid = new Map([
  ['parking', ['free', 'paid', 'available', 'none']],
  ['shade', ['abundant', 'partial', 'available', 'none']],
  ['stroller', ['easy', 'difficult', 'accessible', 'no']],
  ['cafe', ['onsite', 'nearby', 'view', 'none']],
]);
// Optional route-status code for a pushchair fact (plan 003). It only labels the card; the filter
// still uses `value`. Codes match LABELS in index.astro.
const routeCodes = ['entrance_only', 'entrance_only_sand'];
const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value);

// Facts from these places are cleared for use beside ads (workstreams/ads-readiness/audit.md). An allow-list, so
// that an unknown source is never published with ads on. Host and path must both match. With ads off, all are kept.
export const CLEARED_FACT_SOURCES = [
  // Lisbon layer "Jardins - Parques Urbanos", CC0.
  { host: 'services.arcgis.com', path: '/1dSrzEWVQn5kHHyK/arcgis/rest/services/POIArLivre/FeatureServer/0' },
];
const cleared = (url) => {
  const { host, pathname } = new URL(url);
  return CLEARED_FACT_SOURCES.some((s) => host === s.host && (pathname === s.path || pathname.startsWith(`${s.path}/`)));
};

// Static, reviewed additions only. Never fetch submissions in a visitor's browser.
export function prepareCommunity(places, facts, approved, aliases = idAliases, { adsOn = false } = {}) {
  const ids = new Set(places.map(p => p.id));
  const canonical = id => Object.hasOwn(aliases, id) ? aliases[id] : id; // merged duplicates (plan 002)
  const amenities = {}, comments = {};
  for (const [oldId, fields] of Object.entries(facts)) {
    const id = canonical(oldId);
    if (!ids.has(id)) continue;
    amenities[id] ??= {};
    for (const [field, { value, url, checked, evidence, route, scope, published }] of Object.entries(fields)) {
      if (!valid.get(field)?.includes(value) || !isDate(checked) ||
          typeof evidence !== 'string' || !evidence.trim() || new URL(url).protocol !== 'https:' ||
          (route !== undefined && (field !== 'stroller' || !routeCodes.includes(route) || typeof scope !== 'string' || !isDate(published)))) {
        throw new Error(`Invalid evidence for ${oldId} / ${field}`);
      }
      if (adsOn && !cleared(url)) continue; // checked after validation, so bad records still fail
      if (oldId !== id && amenities[id][field]) continue; // the canonical record wins
      amenities[id][field] = { value, url, checked, ...(route && { route }) };
    }
  }
  for (const id of Object.keys(amenities)) if (!Object.keys(amenities[id]).length) delete amenities[id];
  for (const [oldId, list] of Object.entries(approved)) {
    const id = canonical(oldId);
    if (!ids.has(id)) continue;
    const entries = [...(comments[id] ?? []), ...list];
    comments[id] = entries.map(({ date, text }) => {
      if (!isDate(date) || typeof text !== 'string' || !text.trim() || text.length > 500) {
        throw new Error(`Invalid approved comment for ${id}`);
      }
      return { date, text: text.trim() };
    }).sort((a,b) => b.date.localeCompare(a.date));
  }
  return { amenities, comments };
}

export default prepareCommunity(read('public/data/places.json'), read('data/amenities.json'), read('data/comments.json'),
  idAliases, { adsOn: Boolean(siteConfig().ads.client) });

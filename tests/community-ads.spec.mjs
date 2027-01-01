// Which amenity facts are published with ads on (plan 015). Node only.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { prepareCommunity, CLEARED_FACT_SOURCES } from '../scripts/community.mjs';

const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const places = read('public/data/places.json'), facts = read('data/amenities.json');
const published = (result) => Object.values(result.amenities).flatMap((fields) => Object.values(fields));

test('ads off publishes all 52 facts; ads on only the 35 cleared ones', () => {
  expect(published(prepareCommunity(places, facts, {}))).toHaveLength(52);
  const on = prepareCommunity(places, facts, {}, undefined, { adsOn: true });
  expect(published(on)).toHaveLength(35);
  const { host, path } = CLEARED_FACT_SOURCES[0];
  for (const fact of published(on)) expect(fact.url).toContain(`https://${host}${path}/`);
  expect(Object.values(on.amenities).every((fields) => Object.keys(fields).length)).toBe(true);
});

test('unknown hosts, other ArcGIS paths and look-alikes are dropped with ads on, comments are not', () => {
  const ok = 'https://services.arcgis.com/1dSrzEWVQn5kHHyK/arcgis/rest/services/POIArLivre/FeatureServer/0';
  const bad = [
    'https://example.org/data',
    'https://services.arcgis.com/other/arcgis/rest/services/POIArLivre/FeatureServer/0',
    ok.replace(/0$/, '01'), ok.replace(/0$/, '1'),
    ok.replace('services.arcgis.com', 'services.arcgis.com.example.org'),
    `https://example.org/?u=${ok}`,
  ];
  const fact = (url) => ({ value: 'onsite', url, checked: '2026-12-15', evidence: 'x' });
  const list = [ok, `${ok}/query?where=1`, ...bad].map((url, i) => ({ id: `p${i}`, url }));
  const input = Object.fromEntries(list.map(({ id, url }) => [id, { cafe: fact(url) }]));
  const comments = { p2: [{ date: '2026-12-15', text: 'Olá' }] };
  const on = prepareCommunity(list, input, comments, {}, { adsOn: true });
  expect(Object.keys(on.amenities)).toEqual(['p0', 'p1']);
  expect(on.comments.p2).toHaveLength(1);
  expect(Object.keys(prepareCommunity(list, input, comments, {}).amenities)).toHaveLength(list.length);
});

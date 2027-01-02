import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createFetcher } from '../scripts/events/lib.mjs';
import load, { DISTRICTS, parseDistrict } from '../scripts/events/sources/viral.mjs';

const fixture = (name) => readFileSync(new URL(`./fixtures/events/${name}`, import.meta.url), 'utf8');
const SOURCE = { key: 'viral', urls: ['https://www.viralagenda.com/pt'], priority: 5 };
const site = (pages, calls) => async (url) => {
  calls.push(url);
  const hit = pages[url] ?? { status: 404 };
  return new Response(hit.body ?? '', { status: hit.status ?? 200 });
};
const fetchWith = (pages, calls = []) => createFetcher({ fetch: site(pages, calls), sleep: async () => {} })();
const kids = (district) => `https://www.viralagenda.com/pt/${district}/kids`;

test('a district page gives one record per item, with facts only', () => {
  const rows = parseDistrict(fixture('viral-kids.html'), 'braga');
  expect(rows.map((r) => r.sourceId)).toEqual(['111', '222']); // the item with no venue-node link is skipped
  expect(rows[0]).toEqual({
    sourceId: '111', title: 'Oficina de Teste', url: 'https://www.viralagenda.com/pt/events/111/oficina-de-teste',
    venue: 'Sala Teste', municipality: 'Braga', district: 'braga', dates: ['2027-01-10'], price: null,
    categories: ['Infantil'], familySection: true, ageText: null,
  });
});

test('the municipality comes from the node link, the start date in Lisbon time, and a missing venue is null', () => {
  const [, second] = parseDistrict(fixture('viral-kids.html'), 'braga');
  expect(second.municipality).toBe('Guimarães');
  expect(second.title).toBe('Sessao de Teste & Amigos');
  expect(second.dates).toEqual(['2027-07-11']); // 23:30 UTC in July is the next day in Lisbon
  expect(second.venue).toBe('Biblioteca Teste');
  expect(second.categories).toEqual([]);
});

test('an empty kids list is valid; a page without the kids listing throws', () => {
  expect(parseDistrict(fixture('viral-empty.html'), 'braga')).toEqual([]);
  expect(() => parseDistrict('<html><body><h1>Manutenção</h1></body></html>', 'braga')).toThrow(/structure changed/);
});

test('the list of districts has 20 entries, all mainland districts plus Açores and Madeira', () => {
  expect(DISTRICTS).toHaveLength(20);
  expect(DISTRICTS).toEqual(expect.arrayContaining(['lisboa', 'porto', 'acores', 'madeira', 'viana-do-castelo']));
});

test('load reads each district once, never asks for page=, and merges repeated events', async () => {
  const calls = [];
  const pages = {};
  for (const d of DISTRICTS) pages[kids(d)] = { body: fixture('viral-empty.html') };
  pages[kids('braga')] = { body: fixture('viral-kids.html') };
  pages[kids('porto')] = { body: fixture('viral-kids.html') }; // the same events again under another district
  const rows = await load({ fetchText: fetchWith(pages, calls), today: '2027-01-02', source: SOURCE });
  expect(rows.map((r) => r.sourceId)).toEqual(['111', '222']);
  expect(calls.filter((u) => u.includes('page='))).toEqual([]);
  expect(calls.filter((u) => u.endsWith('/kids'))).toHaveLength(20);
});

test('a refusal throws: no partial success', async () => {
  const pages = { [kids('aveiro')]: { status: 403 } };
  await expect(load({ fetchText: fetchWith(pages), today: '2027-01-02', source: SOURCE })).rejects.toThrow(/403/);
});

test('a run with no events at all throws', async () => {
  const pages = {};
  for (const d of DISTRICTS) pages[kids(d)] = { body: fixture('viral-empty.html') };
  await expect(load({ fetchText: fetchWith(pages), today: '2027-01-02', source: SOURCE })).rejects.toThrow(/no kids events/);
});

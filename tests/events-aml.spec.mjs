import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createFetcher } from '../scripts/events/lib.mjs';
import load, { parseMonth } from '../scripts/events/sources/aml.mjs';

const fixture = (name) => readFileSync(new URL(`./fixtures/events/${name}`, import.meta.url), 'utf8');
const SOURCE = { key: 'aml', urls: ['https://www.aml.pt/agenda/'], priority: 4 };
const site = (pages, calls) => async (url) => {
  calls.push(url);
  const hit = pages[url] ?? { status: 404 };
  return new Response(hit.body ?? '', { status: hit.status ?? 200 });
};
const fetchWith = (pages, calls = []) => createFetcher({ fetch: site(pages, calls), sleep: async () => {} })();

test('each card gives a record for its day, municipality and categories', () => {
  const rows = parseMonth(fixture('aml-agenda.html'), 2027, 1);
  expect(rows).toHaveLength(3);
  expect(rows[0]).toEqual({
    sourceId: 'historias-de-teste', title: 'Histórias de Teste', url: 'https://www.aml.pt/agenda/historias-de-teste/',
    venue: null, municipality: 'Moita', dates: ['2027-01-09'], price: null,
    categories: ['Infantil', 'Literatura'], familySection: true, ageText: null,
  });
  expect(rows[1].title).toBe('Oficina & Teste');
  expect(rows[1].municipality).toBe('Lisboa');
  expect(rows[2].dates).toEqual(['2027-01-16']);
  expect(rows[2].municipality).toBe('Oeiras');
});

test('a month with no events is valid; a page without the agenda throws', () => {
  expect(parseMonth(fixture('aml-empty.html'), 2027, 4)).toEqual([]);
  expect(() => parseMonth('<html><body>Erro</body></html>', 2027, 1)).toThrow(/structure changed/);
});

test('load asks for this month and the next three, with the children filter', async () => {
  const calls = [];
  const pages = {
    'https://www.aml.pt/agenda/?ano=2027&mes=01&eventos[]=infantil': { body: fixture('aml-agenda.html') },
    'https://www.aml.pt/agenda/?ano=2027&mes=02&eventos[]=infantil': { body: fixture('aml-empty.html') },
    'https://www.aml.pt/agenda/?ano=2027&mes=03&eventos[]=infantil': { body: fixture('aml-empty.html') },
    'https://www.aml.pt/agenda/?ano=2027&mes=04&eventos[]=infantil': { body: fixture('aml-empty.html') },
  };
  const rows = await load({ fetchText: fetchWith(pages, calls), today: '2027-01-02', source: SOURCE });
  expect(rows).toHaveLength(3);
  expect(calls.filter((u) => u.startsWith('https://www.aml.pt/agenda/?'))).toHaveLength(4);
});

test('a year change wraps the months; no events in four months throws', async () => {
  const calls = [];
  const pages = {};
  for (const mes of ['11', '12', '01', '02']) pages[`https://www.aml.pt/agenda/?ano=${mes === '11' || mes === '12' ? 2026 : 2027}&mes=${mes}&eventos[]=infantil`] = { body: fixture('aml-empty.html') };
  await expect(load({ fetchText: fetchWith(pages, calls), today: '2026-11-20', source: SOURCE })).rejects.toThrow(/no children's events/);
  expect(calls.some((u) => u.includes('ano=2027&mes=02'))).toBe(true);
});

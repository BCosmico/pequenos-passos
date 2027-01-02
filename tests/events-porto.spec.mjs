import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createFetcher } from '../scripts/events/lib.mjs';
import load, { inferDate, parsePage } from '../scripts/events/sources/porto.mjs';

const fixture = (name) => readFileSync(new URL(`./fixtures/events/${name}`, import.meta.url), 'utf8');
const SOURCE = { key: 'porto', urls: ['https://www.agenda-porto.pt/seccao/familias/'], priority: 2 };
const site = (pages, calls) => async (url) => {
  calls.push(url);
  const hit = pages[url] ?? { status: 404 };
  return new Response(hit.body ?? '', { status: hit.status ?? 200 });
};
const fetchWith = (pages, calls = []) => createFetcher({ fetch: site(pages, calls), sleep: async () => {} })();

test('cards give the event link on the site root, the venue, the date from DDMM and the price', () => {
  const rows = parsePage(fixture('porto-familias.html'), '2027-01-02');
  expect(rows).toHaveLength(4);
  expect([rows[3].title, rows[3].dates]).toEqual(['Ciclo Teste', ['2027-01-30', '2027-01-31', '2027-02-01']]);
  expect(rows[0]).toEqual({
    sourceId: '0201-oficina-teste', title: 'Oficina Teste', url: 'https://www.agenda-porto.pt/evento/0201-oficina-teste/',
    venue: 'Sala Teste', municipality: 'Porto', district: 'Porto', dates: ['2027-01-02'], price: 'Gratuito',
    categories: [], familySection: true, ageText: null,
  });
});

test('the day and month come from the card', () => {
  const rows = parsePage(fixture('porto-familias.html'), '2027-01-02');
  expect(rows[1].url).toBe('https://www.agenda-porto.pt/evento/sessao-sem-data-no-link/');
  expect(rows[1].dates).toEqual(['2027-02-15']);
  expect(rows[1].price).toBe('Preço inventado 5 €');
});

test('the year is the one closest to today', () => {
  expect(inferDate(30, 12, '2027-01-02')).toBe('2026-12-30');
  expect(inferDate(15, 2, '2027-01-02')).toBe('2027-02-15');
  expect(inferDate(31, 2, '2027-01-02')).toBeNull();
});

test('load reads the section page once and gives the records', async () => {
  const calls = [];
  const pages = { [SOURCE.urls[0]]: { body: fixture('porto-familias.html') } };
  const rows = await load({ fetchText: fetchWith(pages, calls), today: '2027-01-02', source: SOURCE });
  expect(rows).toHaveLength(4);
  expect(calls.filter((u) => !u.endsWith('/robots.txt'))).toEqual([SOURCE.urls[0]]);
  expect(calls.some((u) => u.includes('wp-json'))).toBe(false);
});

test('a page that is not the families section throws', async () => {
  const pages = { [SOURCE.urls[0]]: { body: '<html><body>Manutenção</body></html>' } };
  await expect(load({ fetchText: fetchWith(pages), today: '2027-01-02', source: SOURCE })).rejects.toThrow(/structure changed/);
});

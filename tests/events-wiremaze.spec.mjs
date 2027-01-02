import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createFetcher } from '../scripts/events/lib.mjs';
import load, { parseFeed } from '../scripts/events/sources/wiremaze.mjs';

const fixture = (name) => readFileSync(new URL(`./fixtures/events/${name}`, import.meta.url), 'utf8');
const SOURCE = { key: 'wm-teste', adapter: 'wiremaze', municipality: 'Teste', urls: ['https://www.cm-teste.pt/agenda.rss'], priority: 3 };
const site = (pages, calls) => async (url) => {
  calls.push(url);
  const hit = pages[url] ?? { status: 404 };
  return new Response(hit.body ?? '', { status: hit.status ?? 200 });
};
const fetchWith = (pages, calls = []) => createFetcher({ fetch: site(pages, calls), sleep: async () => {} })();

test('items give the event date (pubDate), the link, categories and the council as municipality', () => {
  const rows = parseFeed(fixture('wiremaze-rss.xml'), SOURCE);
  expect(rows).toHaveLength(2);
  expect(rows[0]).toEqual({
    sourceId: 'evt-1001', title: 'Atelier de Teste', url: 'https://www.cm-teste.pt/agenda/atelier-de-teste',
    venue: null, municipality: 'Teste', dates: ['2027-01-09'], price: null,
    categories: ['Atividades para Crianças'], familySection: false, ageText: null,
  });
});

test('the event date is taken in Europe/Lisbon, and CDATA titles are read', () => {
  const rows = parseFeed(fixture('wiremaze-rss.xml'), SOURCE);
  expect(rows[1].dates).toEqual(['2027-07-11']);
  expect(rows[1].title).toBe('Sessão Noturna de Teste');
  expect(rows[1].categories).toEqual(['Cinema', 'Famílias']);
});

test('an RSS channel with no items gives no records', () => {
  expect(parseFeed(fixture('wiremaze-empty.xml'), SOURCE)).toEqual([]);
});

test('anything that is not RSS throws', () => {
  expect(() => parseFeed('<html><body>Erro</body></html>', SOURCE)).toThrow(/not an RSS feed/);
});

test('load reads the council feed once', async () => {
  const calls = [];
  const pages = { [SOURCE.urls[0]]: { body: fixture('wiremaze-rss.xml') } };
  const rows = await load({ fetchText: fetchWith(pages, calls), today: '2027-01-02', source: SOURCE });
  expect(rows).toHaveLength(2);
  expect(calls.filter((u) => !u.endsWith('/robots.txt'))).toEqual([SOURCE.urls[0]]);
});

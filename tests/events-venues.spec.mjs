// Venue sources of plan 018: parsers on trimmed fixtures, and what ad-enabled builds may show.
import { test, expect } from '@playwright/test';
import { cpSync, mkdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { verifyDist } from '../scripts/verify-dist.mjs';
import { adSafeDist, adSafeEvents } from '../scripts/events/ads.mjs';
import { classify } from '../scripts/events/kids.mjs';
import ccb, { parsePage as parseCcb } from '../scripts/events/sources/ccb.mjs';
import cdm, { parsePage as parseCdm } from '../scripts/events/sources/cdm.mjs';
import oriente, { parsePage as parseOriente } from '../scripts/events/sources/oriente.mjs';
import serralves, { parsePage as parseSerralves } from '../scripts/events/sources/serralves.mjs';
import { runEvents } from '../scripts/events/index.mjs';
import { sourceById } from '../src/sources.mjs';

const fixture = (name) => readFileSync(new URL(`./fixtures/events/${name}`, import.meta.url), 'utf8');
const json = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const register = json('data/event-sources.json');
const source = (key) => register.find((s) => s.key === key);
const today = '2027-01-02';

test('CCB records keep the category, the days of a range and one ID per event page', async () => {
  const { records } = parseCcb(fixture('ccb-familias.json'));
  expect(records.map((r) => r.sourceId)).toEqual(['oficina-inventada', 'oficina-inventada', 'ciclo-inventado']);
  expect(records[0]).toMatchObject({ title: 'Oficina Inventada & Som', venue: 'Sala Teste', price: null, categories: ['Famílias'], municipality: 'Lisboa' });
  expect(records[2].dates).toEqual(['2027-02-01', '2027-02-02', '2027-02-03']);
  expect(records[2].venue).toBeNull();
  const urls = [];
  await ccb({ fetchText: async (url) => { urls.push(url); return fixture('ccb-familias.json'); }, today, source: source('ccb') });
  expect(urls).toEqual([`${source('ccb').urls[0]}&start_date=${today}&page=1`]);
  expect(() => parseCcb('<html>')).toThrow(/not JSON/);
});

test('Serralves takes activities held at Serralves, and only family titles pass', async () => {
  const rows = parseSerralves(fixture('serralves-agenda.html'));
  expect(rows.map((r) => r.sourceId)).toEqual(['1001-oficina-de-familias-teste', '1601-ciencia-em-familia-teste', '1701-conversa-teste']);
  expect(rows[0]).toMatchObject({ dates: ['2027-01-10'], url: 'https://www.serralves.pt/atividades-serralves/1001-oficina-de-familias-teste/', venue: 'Sala do Serviço Educativo e Casa de Serralves' });
  expect(rows.filter((r) => classify(r)).map((r) => r.sourceId)).toEqual(['1001-oficina-de-familias-teste', '1601-ciencia-em-familia-teste']);
  expect(() => parseSerralves('<html>')).toThrow(/structure changed/);
  await expect(serralves({ fetchText: async () => fixture('serralves-agenda.html'), source: source('serralves') })).resolves.toHaveLength(3);
});

test('Museu do Oriente keeps family cards and infers the year', async () => {
  const url = source('oriente').urls[0];
  const rows = parseOriente(fixture('oriente-familias.html'), today, url);
  expect(rows.map((r) => [r.sourceId, r.title, r.dates[0], r.url])).toEqual([
    ['AAA-1', 'OFICINA INVENTADA', '2027-01-30', url], ['AAA-2', 'Outra Oficina', '2027-01-31', url]]);
  await expect(oriente({ fetchText: async () => '<html>', today, source: source('oriente') })).rejects.toThrow(/no family activities/);
});

test('Casa da Música reads the filtered pages, with the age wording of the under-6 filter', async () => {
  const rows = parseCdm(fixture('cdm-oficinas.html'), 'Oficinas até 6 anos');
  expect(rows[0]).toMatchObject({ sourceId: 'haiku-teste', title: 'Haiku Inventado', url: 'https://casadamusica.com/event/haiku-teste/', dates: ['2027-01-31'], price: '€ 12,50' });
  expect(classify(rows[0]).ages).toEqual(['baby', 'toddler', 'preschool']);
  expect(classify({ ...rows[0], ageText: 'Oficinas +6 anos' }).ages).toEqual(['school']);
  const empty = '<p>Não foram encontrados eventos.</p>';
  const pages = [fixture('cdm-oficinas.html'), empty, empty];
  await expect(cdm({ fetchText: async () => pages.shift(), source: source('cdm') })).resolves.toHaveLength(2);
  await expect(cdm({ fetchText: async () => empty, source: source('cdm') })).rejects.toThrow(/no family events/);
  await expect(cdm({ fetchText: async () => '<html>', source: source('cdm') })).rejects.toThrow(/structure changed/);
});

test('a non-commercial source is read, and left out only beside ads', async () => {
  const areas = json('data/areas.json');
  const record = { sourceId: 'x', title: 'Oficina para bebés', url: 'https://x.test/', venue: null, municipality: 'Porto', dates: ['2027-01-10'], categories: [] };
  const result = await runEvents({ register: [source('cdm'), source('porto')], areas, now: new Date('2027-01-02T12:00:00Z'), sleep: async () => {},
    loaders: { cdm: async () => [record], porto: async () => [{ ...record, sourceId: 'y', title: 'Conto para bebés' }] } });
  expect(result.events.map((e) => e.source).sort()).toEqual(['cdm', 'porto']);
  expect(adSafeEvents(result.events, register).map((e) => e.source)).toEqual(['porto']);
});

test('an ad build drops them from the built files and verify-dist still passes', async ({}, info) => {
  const dist = info.outputPath('dist');
  mkdirSync(`${dist}/data`, { recursive: true });
  cpSync('public/data', `${dist}/data`, { recursive: true });
  await adSafeDist(pathToFileURL(`${dist}/`), register);
  const events = JSON.parse(readFileSync(`${dist}/data/events.json`, 'utf8'));
  expect(events.filter((e) => e.source === 'cdm')).toEqual([]);
  expect(events.length).toBeGreaterThan(0);
  await expect(verifyDist(dist)).resolves.toBeTruthy();
});

test('every venue source is credited', () => {
  for (const id of ['ccb', 'serralves', 'museuOriente', 'casaMusica']) expect(sourceById(id)?.url).toMatch(/^https:/);
});

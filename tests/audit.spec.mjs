import { test, expect } from '@playwright/test';
import { readdir, readFile } from 'node:fs/promises';
import { auditPlaces, checkVolume, selectEvents } from '../scripts/audit.mjs';
import { assertUniqueIds, catalogueRows, loadCatalogue, loadRegister } from '../scripts/catalogue.mjs';
import { checkAliases, idAliases, resolveIds } from '../src/aliases.mjs';

const data = async file => JSON.parse(await readFile(new URL(`../public/data/${file}.json`, import.meta.url), 'utf8'));

test('only reviewed BLX venues survive, including on an old-data fallback', () => {
  const branch = { id: 'lx-bib-170', name: 'Biblioteca de Belém', kind: 'library', ages: [] };
  const candidates = [
    branch,
    { ...branch, id: 'lx-bib-310', name: 'APEDV - Associação Promotora de Emprego a Deficientes Visuais' },
    { ...branch, id: 'lx-bib-332', name: 'Hemeroteca Municipal de Lisboa' },
    { ...branch, id: 'lx-bib-999' },
    { ...branch, id: 'lx-bib-209', name: 'Arquivo' },
  ];
  const { places } = auditPlaces(candidates);
  expect(places).toEqual([{ ...branch, website: 'https://blx.cm-lisboa.pt/servicos/comunidade/espaco-familia/' }]);
  expect(auditPlaces(places).places).toEqual(places);
});

test('schools, ambiguous facilities and duplicates stay out while separate park features survive', () => {
  const park = { id: 'lx-jd-4157', name: 'Parque Recreativo do Alvito', kind: 'park' };
  const playground = { id: 'lx-pi-140', name: 'Parque Aventura do Parque Recreativo do Alvito', kind: 'playground' };
  const { places } = auditPlaces([
    park, playground,
    { ...park, id: 'lx-jd-4158' },
    { ...park, id: 'lx-jd-4214', name: 'Rua Eugénio de Castro' },
    { ...playground, id: 'cs-pi-48', name: 'PI da EB1 nº 2 Alcabideche' },
  ]);
  expect(places).toEqual([park, playground]);
  expect(() => auditPlaces([park, park])).toThrow('duplicate place ID');
});

test('failed pages and losses below 50% preserve prior data including when duplicates mask losses', () => {
  const previous = [1, 2, 3, 4].map(id => ({ id }));
  expect(() => checkVolume(49, 100)).toThrow('record count fell');
  expect(() => checkVolume(50, 100)).not.toThrow();
  expect(selectEvents([], previous, 0, 12).events).toEqual(previous);
  expect(selectEvents([{ id: 5 }, { id: 5 }], previous, 12, 0).events).toEqual(previous);
  const valid = [{ id: 5 }, { id: 6 }];
  expect(selectEvents(valid, previous, 11, 1).events).toEqual(previous);
  expect(selectEvents(valid, previous, 12, 0).events).toEqual(valid);
});

test('published files are internally consistent and all places pass current rules', async () => {
  const places = await data('places');
  const { sources } = await data('coverage');
  // Reviewed IDs come from the committed catalogue, never from a flag on the published row.
  const json = async (f) => JSON.parse(await readFile(new URL(`../data/catalogue/${f}`, import.meta.url), 'utf8'));
  const register = loadRegister(await json('sources.json'));
  const files = await readdir(new URL('../data/catalogue/', import.meta.url));
  const catalogues = await Promise.all(files.filter(f => f.endsWith('.json') && f !== 'sources.json')
    .map(async f => loadCatalogue(await json(f), register)));
  const reviewed = new Set(catalogues.flatMap(cat => catalogueRows(cat, register).rows.map(r => r.id)));
  const municipalities = Object.fromEntries(catalogues.map(cat => [cat.idPrefix, cat.municipality]));
  expect(auditPlaces(places, { reviewed, municipalities }).places).toEqual(places);
  const published = new Set(places.map(p => p.id));
  expect(published.has('lx-bib-310')).toBe(false);
  for (const [source, coverage] of Object.entries(sources)) {
    if (source === 'events') continue;
    const count = places.filter(p => p.source === source).length;
    expect(count).toBe(coverage.kept ?? coverage.keptPrevious);
    const ids = Object.keys(coverage.withheld);
    expect(ids.filter(id => published.has(id))).toEqual([]);
    // Catalogue sources report loader withholds too (by ID), so they reconcile against records instead.
    if (!coverage.catalogue) expect(count + ids.length).toBe(coverage.candidates);
  }
  const events = await data('events');
  expect(events).toHaveLength(sources.events.familyEvents);
  expect(events.every(e => e.setting === 'unknown')).toBe(true);
});

const reviewedRow = (over = {}) => ({
  id: 'am-pi-1', name: 'Zona Exemplo', kind: 'playground', municipality: 'Amadora', ages: [], lat: 38.75, lon: -9.23, ...over,
});

test('reviewed catalogue rows skip the Lisbon name rules but keep structural checks', () => {
  const row = reviewedRow(); // a name that the feed rules would withhold as play-unverified
  expect(auditPlaces([row]).withheld).toEqual({ 'am-pi-1': 'play-unverified' });
  expect(auditPlaces([row], { reviewed: new Set(['am-pi-1']) }).places).toEqual([row]);
  const reviewed = (r) => auditPlaces([r], { reviewed: new Set([r.id]) }).withheld[r.id];
  expect(reviewed(reviewedRow({ name: ' ' }))).toBe('invalid');
  expect(reviewed(reviewedRow({ id: 'am-pi-x' }))).toBe('invalid');
  expect(reviewed(reviewedRow({ municipality: 'Lisboa' }))).toBe('invalid');
  expect(reviewed(reviewedRow({ id: 'zz-pi-1' }))).toBe('invalid');
  expect(reviewed(reviewedRow({ kind: 'casino' }))).toBe('unknown-kind');
  expect(reviewed(reviewedRow({ lat: 91 }))).toBe('invalid');
  expect(reviewed(reviewedRow({ lon: undefined }))).toBe('invalid');
  expect(reviewed(reviewedRow({ name: 'Escola Exemplo', kind: 'playground' }))).toBeUndefined();
  // a new municipality can extend the prefix map
  expect(auditPlaces([reviewedRow({ id: 'zz-pi-1', municipality: 'Zz' })], { reviewed: new Set(['zz-pi-1']), municipalities: { zz: 'Zz' } }).places).toHaveLength(1);
});

test('a feed row cannot self-declare as reviewed', () => {
  const selfDeclared = reviewedRow({ catalogue: 1, reviewed: true, licences: ['ODbL-1.0'] });
  expect(auditPlaces([selfDeclared]).withheld).toEqual({ 'am-pi-1': 'play-unverified' });
  // an ID missing from the loader set is audited as a normal row
  expect(auditPlaces([selfDeclared], { reviewed: new Set(['am-pi-2']) }).withheld).toEqual({ 'am-pi-1': 'play-unverified' });
});

test('duplicate IDs fail closed, within a source and across sources', () => {
  expect(() => auditPlaces([reviewedRow(), reviewedRow()], { reviewed: new Set(['am-pi-1']) })).toThrow('duplicate place ID');
  expect(() => assertUniqueIds([{ id: 'lx-pi-1' }, { id: 'lx-pi-1' }])).toThrow('across sources');
});

test('selectEvents can use a stored baseline instead of the previous list length', () => {
  const previous = Array.from({ length: 10 }, (_, i) => ({ id: i }));
  const five = Array.from({ length: 5 }, (_, i) => ({ id: 100 + i }));
  expect(selectEvents(five, previous, 12, 0).ok).toBe(true);
  expect(selectEvents(five, previous, 12, 0, 20).ok).toBe(false);
  expect(selectEvents(five, previous, 12, 0, 10).ok).toBe(true);
});

test('aliases: legacy aliases survive the catalogue merge and stay consistent', () => {
  expect(idAliases['lx-jd-4158']).toBe('lx-jd-4157');
  expect(Object.isFrozen(idAliases)).toBe(true);
  expect(resolveIds(['lx-jd-4158', 'lx-jd-4157', 'x'])).toEqual(['lx-jd-4157', 'x']);
  const known = new Set(['a', 'b']);
  expect(() => checkAliases({ a: 'b' }, known)).not.toThrow();
  expect(() => checkAliases({ a: 'a' }, known)).toThrow('self alias');
  expect(() => checkAliases({ a: 'c' }, known)).toThrow('missing target');
});

test('Minor 1: the browser bundle carries only the aliases map, not the catalogue evidence or withdrawal notes', async () => {
  // the webServer builds dist before the tests run
  const dir = new URL('../dist/_astro/', import.meta.url);
  const js = (await readdir(dir)).filter((n) => n.endsWith('.js'));
  expect(js.length).toBeGreaterThan(0);
  const catalogue = JSON.parse(await readFile(new URL('../data/catalogue/amadora.json', import.meta.url), 'utf8'));
  const evidenceKey = Object.keys(catalogue.evidence)[0];
  const withdrawnReason = catalogue.withdrawn?.[0]?.reason;
  for (const n of js) {
    const text = await readFile(new URL(n, dir), 'utf8');
    expect(text, n).not.toContain(evidenceKey);
    expect(text, n).not.toContain('ev-way-');
    if (withdrawnReason) expect(text, n).not.toContain(withdrawnReason);
  }
});

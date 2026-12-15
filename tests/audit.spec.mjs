import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { auditPlaces, checkVolume, selectEvents } from '../scripts/audit.mjs';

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
  expect(auditPlaces(places).places).toEqual(places);
  const published = new Set(places.map(p => p.id));
  expect(published.has('lx-bib-310')).toBe(false);
  for (const [source, coverage] of Object.entries(sources)) {
    if (source === 'events') continue;
    const count = places.filter(p => p.source === source).length;
    expect(count).toBe(coverage.kept ?? coverage.keptPrevious);
    const ids = Object.keys(coverage.withheld);
    expect(ids.filter(id => published.has(id))).toEqual([]);
    expect(count + ids.length).toBe(coverage.candidates);
  }
  const events = await data('events');
  expect(events).toHaveLength(sources.events.familyEvents);
  expect(events.every(e => e.setting === 'unknown')).toBe(true);
});

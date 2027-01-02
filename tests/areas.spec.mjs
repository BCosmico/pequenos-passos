import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const json = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const areas = json('../data/areas.json');
const places = json('../public/data/places.json');
const events = json('../public/data/events.json');
const screened = json('../workstreams/event-sources/municipalities.json');

const DISTRICTS = [
  'Aveiro', 'Beja', 'Braga', 'Bragança', 'Castelo Branco', 'Coimbra', 'Évora', 'Faro',
  'Guarda', 'Leiria', 'Lisboa', 'Portalegre', 'Porto', 'Santarém', 'Setúbal',
  'Viana do Castelo', 'Vila Real', 'Viseu', 'Açores', 'Madeira',
];
const PREPS = ['em', 'no', 'na'];

// Portuguese alphabetical order ignores case and diacritics; e.g. Águeda sorts with A.
const sortKey = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const strip = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

test('areas.json lists all 308 municipalities, unique and sorted by name', () => {
  expect(Array.isArray(areas)).toBe(true);
  expect(areas).toHaveLength(308);

  for (const area of areas) {
    expect(area, JSON.stringify(area)).toBeTruthy();
    expect(Object.keys(area).sort(), JSON.stringify(area)).toEqual(['district', 'name', 'prep']);
    for (const key of ['name', 'district', 'prep']) {
      expect(typeof area[key], `${key} of ${JSON.stringify(area)}`).toBe('string');
      expect(area[key].trim(), `${key} of ${JSON.stringify(area)}`).not.toBe('');
    }
  }

  const names = areas.map((a) => a.name);
  expect(new Set(names).size).toBe(308);
  expect(areas.map((a) => sortKey(a.name))).toEqual(areas.map((a) => sortKey(a.name)).sort());

  // The only repeated CAOP names are disambiguated for Lagoa and Calheta.
  for (const name of ['Lagoa', 'Lagoa (Açores)', 'Calheta (Açores)', 'Calheta (Madeira)']) {
    expect(names).toContain(name);
  }
});

test('districts are the 18 mainland districts plus Açores and Madeira', () => {
  const found = new Set(areas.map((a) => a.district));
  expect(found.size).toBe(20);
  expect([...found].sort()).toEqual([...DISTRICTS].sort());
});

test('every prep is em, no or na', () => {
  const found = new Set(areas.map((a) => a.prep));
  for (const prep of found) expect(PREPS, prep).toContain(prep);
});

test('every municipality used by places and events is an area', () => {
  const names = new Set(areas.map((a) => a.name));
  for (const [file, items] of [['places.json', places], ['events.json', events]]) {
    for (const item of items) {
      expect(names.has(item.municipality), `${file}: ${item.municipality}`).toBe(true);
    }
  }
});

test('every screened municipality source matches an area', () => {
  // Normalise spelling variants without hardcoding individual fixes:
  // accents and case ("Castanheira de Pera" / "Castanheira de Pêra"), an optional
  // "Município do/da/de ..." prefix ("Município do Corvo"), and the island suffix on
  // the disambiguated names so the bare "Lagoa"/"Calheta" rows match one of them.
  const keys = new Set();
  for (const area of areas) {
    const key = strip(area.name);
    keys.add(key);
    keys.add(key.replace(/ \((acores|madeira)\)$/, ''));
  }

  expect(Array.isArray(screened.municipalities)).toBe(true);
  for (const entry of screened.municipalities) {
    const raw = typeof entry === 'string' ? entry : entry.name;
    expect(typeof raw, JSON.stringify(entry)).toBe('string');
    const key = strip(raw).replace(/^municipio (?:de|do|da|dos|das) /, '');
    expect(keys.has(key), `municipalities.json: ${raw}`).toBe(true);
  }
});

import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { sources, sourceById } from '../src/sources.mjs';

const json = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const places = json('../public/data/places.json');
const events = json('../public/data/events.json');
const register = json('../data/catalogue/sources.json');

const IDS = ['lisbonPlay', 'lisbonParks', 'lisbonLibs', 'cascaisPlay', 'lisbonMuseums', 'cascaisCulture', 'oeirasCulture', 'amadoraOsm', 'oeirasOsm', 'lisboaOsm', 'cascaisOsm', 'osm', 'agendaLx', 'agendaPorto', 'aml', 'councils', 'viral', 'ccb', 'serralves', 'museuOriente', 'casaMusica', 'caop', 'dwd', 'map'];
// The wording used in row credits, mapped to the short licence name in the source list.
const CREDIT_LICENCE = { CC0: 'CC0 1.0', 'CC BY': 'CC BY 4.0', ODbL: 'ODbL 1.0' };
const licenceInCredit = (credit) => CREDIT_LICENCE[credit.match(/\((CC0|CC BY|ODbL)\)/)?.[1]];

test('every published place source and every event has an entry', () => {
  for (const id of new Set(places.map((p) => p.source))) expect(sourceById(id), id).toBeTruthy();
  const listed = { lx: 'agendaLx', porto: 'agendaPorto', aml: 'aml', viral: 'viral', ccb: 'ccb', serralves: 'serralves', oriente: 'museuOriente', cdm: 'casaMusica' };
  for (const e of events) {
    if (e.source.startsWith('wm-')) expect(e.credit, e.id).toMatch(/^Câmara Municipal /);
    else expect(e.credit, e.id).toContain(sourceById(listed[e.source]).title);
  }
  expect(sourceById('nope')).toBeUndefined();
});

test('entries have exactly the contract fields, both languages and https links', () => {
  expect(sources.map((s) => s.id)).toEqual(IDS);
  expect(Object.isFrozen(sources)).toBe(true);
  for (const s of sources) {
    expect(Object.keys(s), s.id).toEqual(['id', 'publisher', 'title', 'url', 'licence', 'licenceUrl', 'changes']);
    expect(Object.keys(s.changes), s.id).toEqual(['pt', 'en']);
    for (const value of [s.id, s.publisher, s.title, s.url, s.licence, s.licenceUrl, s.changes.pt, s.changes.en]) {
      expect(typeof value === 'string' && value.trim() !== '', s.id).toBe(true);
    }
    for (const url of [s.url, s.licenceUrl]) expect(new URL(url).protocol, url).toBe('https:');
  }
});

test('licences agree with the row credits and the catalogue register', () => {
  // Only Agenda LX events carry an open licence in their credit; other event sources are facts and a link.
  for (const row of [...places, ...events.filter((e) => e.source === 'lx').map((e) => ({ ...e, source: 'agendaLx' }))]) {
    expect(sourceById(row.source).licence, `${row.id}: ${row.credit}`).toBe(licenceInCredit(row.credit));
  }
  const osm = register.sources.amadoraOsm;
  const entry = sourceById('amadoraOsm');
  expect(entry.licence).toBe(osm.licence.id.replace('-', ' '));
  expect(entry.licenceUrl).toBe(osm.licence.url);
  expect(entry.url).toBe(osm.url);
  expect(entry.publisher).toBe(osm.publisher);
});

test('no entry mentions a replaced service', () => {
  expect(JSON.stringify(sources)).not.toMatch(/ipma|tile\.openstreetmap\.org/i);
});

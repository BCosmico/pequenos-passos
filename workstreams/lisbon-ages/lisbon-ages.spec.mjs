import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { BANDS, span, bandsCovered, bandsPartial, resolve } from './bands.mjs';

const read = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
const D = read('ages.json');
const published = new Map(read('../../public/data/places.json').map(p => [p.id, p]));
const touched = new Set(read('../place-review/decisions.json').decisions.map(d => d.id));
const y = (value) => ({ value, unit: 'years' });
const m = (value) => ({ value, unit: 'months' });
const primary = { type: 'primary', verified: true };
const rangeOf = (min, max, inclusive = { min: true, max: true }, source = primary) => ({ kind: 'range', min, max, inclusive, source });

test('twenty published Lisbon playgrounds, unique, none touched by plan 002', () => {
  expect(D.places).toHaveLength(20);
  expect(new Set(D.places.map(p => p.place_id)).size).toBe(20);
  for (const p of D.places) {
    const rec = published.get(p.place_id);
    expect(rec, p.place_id).toBeTruthy();
    expect(rec.municipality).toBe('Lisboa');
    expect(rec.kind).toBe('playground');
    expect(touched.has(p.place_id)).toBe(false);
  }
});

test('every evidence entry has a URL, a Lisbon check date, a scope and a source type', () => {
  for (const p of D.places) for (const e of p.evidence) {
    expect(e.source.url, p.place_id).toMatch(/^https:\/\//);
    expect(e.source.checked).toBe('2026-12-16');
    expect(e.scope, p.place_id).toBeTruthy();
    expect(['primary', 'secondary']).toContain(e.source.type);
    expect(typeof e.source.verified).toBe('boolean');
    if (e.kind === 'range') for (const k of ['min', 'max']) if (e[k]) expect(['years', 'months']).toContain(e[k].unit);
  }
});

test('reported numbers match the data: 20 checked, 0 usable ranges', () => {
  expect(D.summary.checked).toBe(20);
  expect(D.summary.usable_complete_primary_ranges).toBe(D.places.filter(p => p.resolution.status === 'usable').length);
  expect(D.summary.usable_complete_primary_ranges).toBe(0);
  for (const p of D.places) if (!p.evidence.length) expect(p.resolution.bands).toEqual([]);
});

test('unverified and secondary evidence never qualifies a band', () => {
  const duneu = D.places.find(p => p.place_id === 'lx-pi-13');
  expect(duneu.resolution.bands).toEqual([]);
  const alvito = D.places.find(p => p.place_id === 'lx-pi-140');
  expect(alvito.resolution.bands).toEqual([]);
  expect(alvito.has_label_only).toBe(true);
});

test('bands are half-open month intervals that tile 0-12 years', () => {
  const v = Object.values(BANDS);
  expect(v[0][0]).toBe(0);
  for (let i = 1; i < v.length; i++) expect(v[i][0]).toBe(v[i - 1][1]);
  expect(v.at(-1)[1]).toBe(144);
});

test('overlapping bands: 3-12 years inclusive covers preschool and school, not toddler', () => {
  expect(bandsCovered(rangeOf(y(3), y(12)))).toEqual(['preschool', 'school']);
  expect(bandsCovered(rangeOf(y(0), y(12), { min: true, max: false }))).toEqual(['baby', 'toddler', 'preschool', 'school']);
});

test('partial overlap is unknown for that band, and reported only as a diagnostic', () => {
  const e = rangeOf(y(4), y(8));
  expect(bandsCovered(e)).toEqual([]);
  expect(bandsPartial(e)).toEqual(['preschool', 'school']);
  // 12 years exclusive does not cover a school band that needs the 12th year when max is unknown-inclusive.
  expect(bandsCovered(rangeOf(y(6), y(12), { min: true, max: null }))).toEqual(['school']);
  expect(bandsCovered(rangeOf(y(6), y(11), { min: true, max: false }))).toEqual([]);
});

test('a maximum age with no lower bound qualifies nothing', () => {
  const e = rangeOf(null, y(3), { min: null, max: true });
  expect(span(e).lo).toBeNull();
  expect(bandsCovered(e)).toEqual([]);
  expect(resolve([e]).status).toBe('partial_or_label');
});

test('a minimum with no maximum qualifies nothing', () => {
  const e = rangeOf({ value: 2, unit: 'years' }, null, { min: false, max: null });
  expect(bandsCovered(e)).toEqual([]);
});

test('months-only ranges keep months', () => {
  const e = rangeOf(m(6), m(36), { min: true, max: false });
  expect(span(e)).toEqual({ lo: 6, hi: 36 });
  expect(bandsCovered(e)).toEqual(['toddler']); // 6-36 months covers the whole toddler band
  expect(bandsPartial(e)).toEqual(['baby']); // but only half of baby (6-12 months): unknown
  const e2 = rangeOf(m(0), m(12), { min: true, max: false });
  expect(bandsCovered(e2)).toEqual(['baby']);
  expect(bandsCovered(rangeOf(m(12), m(36), { min: true, max: false }))).toEqual(['toddler']);
  // "up to 12 months, inclusive" counts the whole 12th month: still covers baby [0,12).
  expect(bandsCovered(rangeOf(m(0), m(12), { min: true, max: true }))).toEqual(['baby']);
});

test('conflicting primary sources for one scope qualify nothing; secondary conflicts are ignored', () => {
  const a = rangeOf(y(3), y(12));
  const b = rangeOf(y(3), y(14));
  expect(resolve([a, b]).status).toBe('conflict');
  expect(resolve([a, b]).bands).toEqual([]);
  const sec = { ...b, source: { type: 'secondary', verified: true } };
  expect(resolve([a, sec]).bands).toEqual(['preschool', 'school']);
  expect(resolve([sec]).status).toBe('not_eligible');
});

test('a family label without ages never qualifies', () => {
  expect(resolve([]).status).toBe('none');
  const label = D.places.find(p => p.place_id === 'lx-pi-93');
  expect(label.has_label_only).toBe(true);
  expect(label.resolution).toEqual({ status: 'none', bands: [] });
});

test('school evidence alone never qualifies preschool', () => {
  const school = rangeOf(y(6), y(12));
  expect(bandsCovered(school)).toEqual(['school']);
  expect(bandsCovered(school)).not.toContain('preschool');
  expect(resolve([school]).bands).not.toContain('preschool');
  // Only an explicit range reaching down to 3 years qualifies preschool.
  expect(bandsCovered(rangeOf(y(3), y(6)))).toContain('preschool');
});

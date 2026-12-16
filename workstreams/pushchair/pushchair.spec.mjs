import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { qualifies, labelCode, LABELS } from './rule.mjs';

const D = JSON.parse(readFileSync(new URL('access.json', import.meta.url), 'utf8'));
const published = new Map(JSON.parse(readFileSync(new URL('../../public/data/places.json', import.meta.url), 'utf8')).map(p => [p.id, p]));
const decisions = JSON.parse(readFileSync(new URL('../place-review/decisions.json', import.meta.url), 'utf8')).decisions;
const unk = { status: 'unknown', scope: null, claims: [] };
const ok = scope => ({ status: 'confirmed', scope, claims: [] });
const base = (o = {}) => ({ entrance: unk, route_to_play_area: unk, barriers: [], conflict: false, surface: { status: 'unknown' }, ...o });

test('20 checks: ten published destinations per municipality, all current IDs', () => {
  expect(D.places).toHaveLength(20);
  for (const m of ['Cascais', 'Lisboa']) expect(D.places.filter(p => p.municipality === m)).toHaveLength(10);
  expect(new Set(D.places.map(p => p.place_id)).size).toBe(20);
  for (const a of D.places) expect(published.has(a.place_id), a.place_id).toBe(true);
});

test('IDs agree with the plan 002 decisions: none is a withheld or absorbed record', () => {
  const touched = new Set(decisions.map(d => d.id));
  for (const a of D.places) expect(touched.has(a.place_id), a.place_id).toBe(false);
});

test('every claim names a URL, a Lisbon date, a scope and its uncertainty', () => {
  for (const a of D.places) for (const part of [a.entrance, a.route_to_play_area, a.surface]) for (const c of part.claims ?? []) {
    expect(c.url, a.place_id).toMatch(/^https:\/\//);
    expect(c.checked).toBe('2026-12-16');
    expect(c.scope && c.uncertainty && c.source_type, a.place_id).toBeTruthy();
    if (c.source_date) expect(c.source_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  }
});

test('a confirmed segment always has a cited claim; unknown segments never claim confirmation', () => {
  for (const a of D.places) for (const k of ['entrance', 'route_to_play_area']) {
    const s = a[k];
    if (s.status === 'confirmed') expect(s.claims.some(c => c.status === 'confirmed'), `${a.place_id} ${k}`).toBe(true);
    if (s.status === 'unknown') expect(s.claims.some(c => c.status === 'confirmed' && k === 'route_to_play_area')).toBe(false);
  }
});

test('Ribeira dos Mochos: ramp entrance + sand surface + unknown route is a label, not a filter pass', () => {
  const a = D.places.find(p => p.place_id === 'cs-pi-66');
  expect(a.entrance.status).toBe('confirmed');
  expect(a.entrance.scope).toBe('pushchair+wheelchair');
  expect(a.route_to_play_area.status).toBe('unknown');
  expect(a.surface.kind).toBe('sand');
  expect(a.filter_qualifies).toBe(false);
  expect(a.label_code).toBe('entrance_only_sand');
  expect(a.label.pt).toContain('areia');
});

test('a generic ramp or accessibility icon alone never qualifies', () => {
  const generic = D.places.filter(a => a.entrance.claims.some(c => /Generic/.test(c.uncertainty)));
  expect(generic.length).toBeGreaterThanOrEqual(4);
  for (const a of generic) { expect(a.entrance.status).toBe('unknown'); expect(a.filter_qualifies).toBe(false); expect(a.label_code).toBe('unknown'); }
  // Even a "confirmed" generic ramp with no pushchair scope fails.
  expect(qualifies(base({ entrance: ok(null), route_to_play_area: ok(null) }))).toBe(false);
  expect(qualifies(base({ entrance: ok('wheelchair'), route_to_play_area: ok('wheelchair') }))).toBe(false);
});

test('fixture: entrance confirmed but onward access unknown', () => {
  const a = base({ entrance: ok('pushchair') });
  expect(qualifies(a)).toBe(false);
  expect(labelCode(a)).toBe('entrance_only');
});

test('fixture: a blocked route fails even if the entrance is confirmed', () => {
  const a = base({ entrance: ok('pushchair'), route_to_play_area: { status: 'obstructed', scope: 'pushchair', claims: [] } });
  expect(qualifies(a)).toBe(false);
  expect(labelCode(a)).toBe('obstructed');
  const stairs = base({ entrance: ok('pushchair'), route_to_play_area: ok('pushchair'), barriers: [{ kind: 'steps', status: 'obstructed' }] });
  expect(qualifies(stairs)).toBe(false);
  expect(labelCode(stairs)).toBe('obstructed');
});

test('fixture: conflicting evidence fails and says so', () => {
  const a = base({ entrance: ok('pushchair'), route_to_play_area: ok('pushchair'), conflict: true });
  expect(qualifies(a)).toBe(false);
  expect(labelCode(a)).toBe('conflict');
});

test('fixture: full confirmed route qualifies, and a ramp followed by sand keeps the surface in the label', () => {
  const full = base({ entrance: ok('pushchair'), route_to_play_area: ok('pushchair+wheelchair') });
  expect(qualifies(full)).toBe(true);
  expect(labelCode(full)).toBe('route_confirmed');
  const sand = { ...full, surface: { status: 'confirmed', kind: 'sand' } };
  expect(labelCode(sand)).toBe('route_confirmed_sand');
  expect(labelCode({ ...base({ entrance: ok('pushchair') }), surface: { status: 'confirmed', kind: 'sand' } })).toBe('entrance_only_sand');
});

test('no sampled place passes the filter on current evidence; labels exist in PT and EN and stay short', () => {
  expect(D.summary.filter_qualifies).toBe(0);
  for (const [k, v] of Object.entries(LABELS)) { expect(v.pt.length, k).toBeLessThan(75); expect(v.en.length, k).toBeLessThan(70); }
  for (const a of D.places) expect(a.filter_qualifies).toBe(qualifies(a));
});

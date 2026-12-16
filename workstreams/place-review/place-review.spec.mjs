import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { auditPlaces } from '../../scripts/audit.mjs';

const read = f => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8'));
const D = read('decisions.json');
const snap = read('snapshot.json').records;
const baseline = read('baseline-coverage.json').sources;
const current = read('../../public/data/coverage.json').sources;
const published = new Set(read('../../public/data/places.json').map(p => p.id));
const originals = ['lisbonPlay', 'cascaisPlay', 'lisbonParks'].flatMap(k => Object.keys(baseline[k].withheld));
const byId = new Map(D.decisions.map(d => [d.id, d]));
const metres = (a, b) => Math.hypot((a[1] - b[1]) * 111000, (a[0] - b[0]) * 86000);

test('all 39 original IDs appear exactly once and match the v0.2.0 baseline', () => {
  expect(originals).toHaveLength(39);
  expect(D.decisions.map(d => d.id).sort()).toEqual([...originals].sort());
  expect(new Set(D.decisions.map(d => d.id)).size).toBe(39);
});

test('current coverage equals the v0.2.0 baseline minus the owner-approved restorations', () => {
  // Integration (plans 002-003): lx-jd-4159 and lx-jd-4239 were restored on 2026-12-16.
  const restored = new Set(D.decisions.filter(d => d.decision === 'restore').map(d => d.id));
  for (const k of ['lisbonPlay', 'cascaisPlay', 'lisbonParks']) {
    const expected = Object.fromEntries(Object.entries(baseline[k].withheld).filter(([id]) => !restored.has(id)));
    expect(current[k].withheld).toEqual(expected);
  }
});

test('each decision is complete and cites a URL and a Lisbon date', () => {
  for (const d of D.decisions) {
    expect(['keep_withheld', 'restore', 'merge'], d.id).toContain(d.decision);
    expect(d.evidence_url, d.id).toMatch(/^https:\/\//);
    expect(d.checked, d.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(d.rationale.length, d.id).toBeGreaterThan(20);
    expect(Boolean(d.canonical_id), d.id).toBe(d.decision === 'merge');
  }
});

test('no self-merge, circular mapping or missing canonical target', () => {
  for (const d of D.decisions.filter(x => x.decision === 'merge')) {
    expect(d.canonical_id, d.id).not.toBe(d.id);
    expect(published.has(d.canonical_id), `${d.canonical_id} must be published`).toBe(true);
    expect(byId.has(d.canonical_id), `${d.canonical_id} must not itself be one of the withheld records`).toBe(false);
    expect(snap[d.canonical_id], d.canonical_id).toBeTruthy();
    // Same name or same pin, never a loose match.
    const a = snap[d.id], b = snap[d.canonical_id];
    expect(a.address == null || a.address.replace(/\s+/g, ' ').slice(0, 12) === b.address.replace(/\s+/g, ' ').slice(0, 12) || metres(a.coords, b.coords) < 5, d.id).toBe(true);
  }
});

test('restorations carry positive municipal evidence in the source record', () => {
  const restores = D.decisions.filter(d => d.decision === 'restore');
  expect(restores.map(d => d.id).sort()).toEqual(['lx-jd-4159', 'lx-jd-4239']);
  for (const d of restores) {
    expect(snap[d.id].description, d.id).toMatch(/Parque infantil/i);
    expect(snap[d.id].description, d.id).toMatch(/24 ?h/i);
  }
  // A school playground is never restored without access proof.
  for (const d of D.decisions.filter(x => x.source_reason === 'school-access-unverified')) expect(d.decision, d.id).toBe('keep_withheld');
});

test('two distinct play areas with matching names stay separate', () => {
  const [a, b] = ['lx-pi-155', 'lx-pi-165'].map(id => snap[id]);
  expect(a.name).toBe(b.name);
  expect(metres(a.coords, b.coords)).toBeGreaterThan(50);
  for (const id of ['lx-pi-155', 'lx-pi-165']) { expect(published.has(id)).toBe(true); expect(byId.has(id)).toBe(false); }
  expect(D.protected_distinct_play_areas[0].decision).toBe('stay_separate');
  // Park-level and play-area records inside one park remain distinct.
  expect(byId.get('lx-jd-4158').canonical_id).toBe('lx-jd-4157');
  expect(published.has('lx-pi-140')).toBe(true);
});

test('APEDV stays excluded by the current audit rules', () => {
  const branch = { id: 'lx-bib-170', name: 'Biblioteca de Belém', kind: 'library', ages: [] };
  const apedv = { ...branch, id: 'lx-bib-310', name: 'APEDV - Associação Promotora de Emprego a Deficientes Visuais' };
  const { places, withheld } = auditPlaces([branch, apedv]);
  expect(places.map(p => p.id)).toEqual(['lx-bib-170']);
  expect(withheld['lx-bib-310']).toBe('family-area-unverified');
  expect(published.has('lx-bib-310')).toBe(false);
  expect(D.excluded_confirmed[0].id).toBe('lx-bib-310');
});

test('no amenity fact is attached to a record that would disappear', () => {
  const am = read('../../data/amenities.json');
  const disappearing = D.decisions.filter(d => d.decision === 'merge').map(d => d.id);
  for (const id of disappearing) expect(am[id], id).toBeUndefined();
  expect(Object.keys(am).filter(id => byId.has(id) && byId.get(id).decision !== 'restore')).toEqual([]);
});

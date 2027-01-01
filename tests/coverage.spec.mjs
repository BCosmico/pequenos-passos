// Plan 016: every municipality offers the same kinds of place, or the gap is written down here and in docs/sources.md.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { auditPlaces } from '../scripts/audit.mjs';
import { seedNewFeeds } from '../scripts/pipeline.mjs';

const places = JSON.parse(readFileSync(new URL('../public/data/places.json', import.meta.url), 'utf8'));
const MUNICIPALITIES = ['Amadora', 'Cascais', 'Lisboa', 'Oeiras'];
const KINDS = ['playground', 'park', 'library', 'museum', 'ludoteca', 'animals'];
// No reusable source lists one. Remove an entry as soon as the data has it.
const GAPS = ['Amadora ludoteca', 'Lisboa ludoteca', 'Amadora animals', 'Cascais animals'];

test('every kind is covered in every municipality, except the recorded gaps', () => {
  const missing = MUNICIPALITIES.flatMap((m) => KINDS.filter((k) => !places.some((p) => p.municipality === m && p.kind === k)).map((k) => `${m} ${k}`));
  expect(missing.sort()).toEqual([...GAPS].sort());
});

test('a new feed that cannot be fetched starts from the committed rows; a known one keeps the live rows', () => {
  const live = { kind: 'verified-release', places: [{ id: 'a', source: 'old' }] };
  const committed = { places: [{ id: 'b', source: 'old' }, { id: 'c', source: 'new' }, { id: 'd', source: 'gone' }] };
  expect(seedNewFeeds(live, committed, ['old', 'new']).places.map((p) => p.id)).toEqual(['a', 'c']);
  expect(seedNewFeeds(live, { places: [] }, ['new'])).toBe(live);
});

test('a park row kept from an earlier release is listed under animals when it is the zoo', () => {
  const zoo = { id: 'lx-jd-4202', name: 'Jardim Zoológico de Lisboa', kind: 'park' };
  expect(auditPlaces([zoo]).places[0].kind).toBe('animals');
});

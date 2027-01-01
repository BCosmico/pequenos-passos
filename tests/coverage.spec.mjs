// Plan 016: every municipality offers the same kinds of place, or the gap is written down here and in docs/sources.md.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const places = JSON.parse(readFileSync(new URL('../public/data/places.json', import.meta.url), 'utf8'));
const MUNICIPALITIES = ['Amadora', 'Cascais', 'Lisboa', 'Oeiras'];
const KINDS = ['playground', 'park', 'library', 'museum', 'ludoteca', 'animals'];
// No reusable source lists one. Remove an entry as soon as the data has it.
const GAPS = ['Amadora ludoteca', 'Lisboa ludoteca', 'Amadora animals', 'Cascais animals'];

test('every kind is covered in every municipality, except the recorded gaps', () => {
  const missing = MUNICIPALITIES.flatMap((m) => KINDS.filter((k) => !places.some((p) => p.municipality === m && p.kind === k)).map((k) => `${m} ${k}`));
  expect(missing.sort()).toEqual([...GAPS].sort());
});

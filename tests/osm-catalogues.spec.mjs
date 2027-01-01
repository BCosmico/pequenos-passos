// The committed OpenStreetMap catalogues themselves (the fixtures in osm-sources.spec.mjs cover the pipeline).
// Needs no browser. Compares them with the committed council rows in public/data/places.json.
import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { catalogueRows, loadCatalogue, loadRegister, metres } from '../scripts/catalogue.mjs';

const read = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const norm = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const register = loadRegister(read('data/catalogue/sources.json'), { today: '2027-01-01' });
const files = readdirSync(new URL('../data/catalogue/', import.meta.url)).filter((f) => f.endsWith('.json') && f !== 'sources.json');
const cats = files.map((f) => loadCatalogue(read(`data/catalogue/${f}`), register));
const loaded = cats.map((c) => ({ c, ...catalogueRows(c, register) }));
const osm = loaded.flatMap((l) => l.rows);
const council = read('public/data/places.json').filter((p) => p.catalogue !== 1);

// Both rules the review uses: any kind of council row, not only playgrounds.
const undecided = (rows, mappings, feed) => {
  const decided = new Set(mappings.map((m) => `${m.app}|${m.feed}`));
  return rows.flatMap((r) => feed.filter((f) => (metres(r, f) <= 50 || norm(r.name) === norm(f.name)) && !decided.has(`${r.id}|${f.id}`)).map((f) => `${r.id} ${f.id}`));
};

test('the four catalogues load completely, one per municipality, source and prefix', () => {
  expect(cats.map((c) => [c.municipality, c.source, c.idPrefix]).sort()).toEqual([
    ['Amadora', 'amadoraOsm', 'am'], ['Cascais', 'cascaisOsm', 'co'], ['Lisboa', 'lisboaOsm', 'lo'], ['Oeiras', 'oeirasOsm', 'oe'],
  ]);
  for (const l of loaded) {
    expect(l.withheld, l.c.source).toEqual({});
    expect(l.rows.length, l.c.source).toBe(l.c.places.length);
  }
});

test('no OSM row is near or named like a council row of any kind without a recorded decision', () => {
  expect(council.length).toBeGreaterThan(400);
  expect(undecided(osm, cats.flatMap((c) => c.mappings), council)).toEqual([]);
  // The check itself works: without the decisions, the playgrounds inside council parks are reported.
  expect(undecided(osm, [], council).length).toBeGreaterThan(0);
  // A council playground mapped as the same place would withdraw the row, so published pairs are all "distinct".
  for (const c of cats) for (const m of c.mappings) expect(m.relation, m.app).toBe('distinct');
});

test('OSM rows do not repeat each other, across municipal borders too', () => {
  // A park and the playground, library or museum inside it are different things, so only one kind is compared.
  // Neighbouring gardens with their own names, checked by name in workstreams/coverage/review.md:
  const neighbours = new Set(['Jardim da Parada|Jardins do Museu do Mar', 'Parque Jacinto Isidoro de Sousa|Parque Manuel Almeida Vasconcelos',
    'Jardim António José Saraiva|Jardim Rogério Paulo', 'Jardim António Quadros|Jardim da Constituição', 'Jardim António Quadros|Jardim Rogério Paulo',
    'Jardim da Constituição|Jardim Rogério Paulo', 'Jardim da Constituição|Parque da Juventude', 'Jardim de Estrelas|Jardim Quatro Elementos da Natureza']);
  const pairs = osm.flatMap((a, i) => osm.slice(i + 1)
    .filter((b) => a.kind === b.kind && (metres(a, b) <= 150 || norm(a.name) === norm(b.name)) && !neighbours.has(`${a.name}|${b.name}`))
    .map((b) => `${a.id} ${b.id}`));
  expect(pairs).toEqual([]);
});

test('every OSM row is ODbL, credited, traceable and claims no age, equipment or address it has no evidence for', () => {
  for (const c of cats) {
    for (const p of c.places) {
      for (const k of Object.values(p.evidence).flat()) {
        const e = c.evidence[k];
        expect([e.source, e.licence, e.url], `${p.id} ${k}`).toEqual([c.source, 'ODbL-1.0', `https://www.openstreetmap.org/${e.originalId.type}/${e.originalId.id}`]);
        expect(e.providerUpdated, `${p.id} ${k}`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      }
    }
  }
  for (const r of osm) {
    expect(r.licences, r.id).toEqual(['ODbL-1.0']);
    expect(r.credit, r.id).toContain('OpenStreetMap');
    expect(r.ages, r.id).toEqual([]);
    expect(r.equipment, r.id).toBeUndefined();
  }
});

test('the 20 Amadora rows published in v0.3.0 are unchanged', () => {
  const first = cats.find((c) => c.idPrefix === 'am').places.slice(0, 20);
  expect(createHash('sha256').update(JSON.stringify(first)).digest('hex')).toBe('cb33922b35451abd869073d921e1b14de218dcc92fd33ec30bfff28561c3bb1e');
});

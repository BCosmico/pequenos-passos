// Several ODbL sources side by side: per-source snapshot dates, isolation and duplicate review.
// Fixtures only; it does not depend on any file in data/catalogue.
import { test, expect } from '@playwright/test';
import { runPipeline } from '../scripts/pipeline.mjs';

const NOW = '2027-01-01T05:20:00.000Z';
const noEvents = async () => ({ events: [], pagesOk: 1, pagesFailed: 0 });
const credit = 'OpenStreetMap contributors (ODbL)';

const osmSource = (date) => ({
  publisher: 'OpenStreetMap contributors', licence: { id: 'ODbL-1.0', class: 'odbl' }, credit,
  redistribution: true, commercial: true, shareAlike: true, status: 'active',
  ...(date && { snapshot: { date } }), rebaseline: null,
});
// Register order is deliberately not alphabetical. emptyOsm is ODbL but never has a row.
const register = () => ({
  schema: 1,
  sources: { novaOsm: osmSource('2026-12-16'), emptyOsm: osmSource('2026-11-11'), lisboaOsm: osmSource('2027-01-01') },
});

// One OSM catalogue; each spec is [number, name, lat, lon].
function catalogue({ municipality, prefix, source, specs, mappings = [] }) {
  const evidence = {};
  const places = specs.map(([n, name, lat, lon]) => {
    const key = `ev-${n}`;
    evidence[key] = {
      source, url: `https://www.openstreetmap.org/way/${prefix.charCodeAt(1)}00${n}`, licence: 'ODbL-1.0', credit,
    };
    return {
      id: `${prefix}-pi-${n}`, status: 'active', kind: 'playground', ids: [], values: { name, lat, lon },
      evidence: { name: [key], location: [key] }, rejected: [], reviewed: '2027-01-01',
    };
  });
  return {
    schema: 1, municipality, idPrefix: prefix, source, idSeq: { pi: 20, jd: 0 },
    bbox: { minLon: -9.4, maxLon: -9.0, minLat: 38.6, maxLat: 38.9 }, evidence, places, mappings,
  };
}
const catA = () => catalogue({
  municipality: 'Novaterra', prefix: 'nv', source: 'novaOsm',
  specs: [1, 2, 3, 4].map((n) => [n, `Parque Novo ${n}`, 38.69 + n / 100, -9.3]),
});
// Lisboa: four rows far from every council playground.
const catB = (specs = [1, 2, 3, 4].map((n) => [n, `Parque OSM ${n}`, 38.75 + n / 100, -9.2]), mappings = []) =>
  catalogue({ municipality: 'Lisboa', prefix: 'lo', source: 'lisboaOsm', specs, mappings });

const councilRows = [1, 2, 3].map((n) => ({
  id: `lx-pi-${n}`, name: `Parque Infantil ${n}`, municipality: 'Lisboa', kind: 'playground', setting: 'outdoor', ages: [],
  lat: 38.71 + n / 100, lon: -9.1, source: 'lisbonPlay', credit: 'Fixture council', sourcePage: 'https://example.invalid/p',
}));
const council = async () => ({ rows: councilRows, records: councilRows.length, license: 'cc-zero' });

const run = ({ catalogues = [catA(), catB()], reg = register(), previous } = {}) => runPipeline({
  previous: previous ?? { kind: 'committed', places: [], events: [], coverage: null, release: null },
  adapters: { sources: { lisbonPlay: council }, events: noEvents },
  catalogues, register: reg, now: NOW, run: { runId: 1, runAttempt: 1, sha: 'abc', ref: 'refs/heads/main' },
});
const next = (r) => ({ kind: 'verified-release', places: r.places, events: r.events, coverage: r.coverage, release: r.release });
const extract = (r) => JSON.parse(r.files['odbl-extract.json']);
const rowsOf = (r, source) => r.places.filter((p) => p.source === source);
const bytesOf = (r, source) => JSON.stringify(rowsOf(r, source));
const flags = (r) => r.coverage.sources.lisboaOsm.review.filter((x) => x.field === 'duplicate-candidate');

test('snapshots has one date per source with rows, sorted, and skips an ODbL source without rows', async () => {
  const x = extract(await run());
  expect(x.snapshots).toEqual({ lisboaOsm: '2027-01-01', novaOsm: '2026-12-16' });
  expect(Object.keys(x.snapshots)).toEqual(['lisboaOsm', 'novaOsm']);
  expect(Object.keys(x)).toEqual(['licence', 'licenceUrl', 'attribution', 'attributionUrl', 'snapshots', 'method', 'rows']);
  expect(x.method).toContain('workstreams/osm-source/');

  const reg = register();
  delete reg.sources.novaOsm.snapshot;
  expect(extract(await run({ reg })).snapshots).toEqual({ lisboaOsm: '2027-01-01', novaOsm: null });
  expect(extract(await run({ catalogues: [] })).snapshots).toEqual({});
});

test('the extract is exactly the ODbL rows; feed rows are never ODbL; OSM rows are licensed and credited', async () => {
  const r = await run();
  const places = JSON.parse(r.files['places.json']);
  const x = extract(r);
  expect(x.rows).toEqual(places.filter((p) => p.licences?.includes('ODbL-1.0')));
  expect(x.rows).toHaveLength(8);
  const feedRows = places.filter((p) => p.source === 'lisbonPlay');
  expect(feedRows).toHaveLength(3);
  for (const p of feedRows) expect(p.licences ?? [], p.id).not.toContain('ODbL-1.0');
  for (const p of x.rows) {
    expect(p.licences, p.id).toEqual(['ODbL-1.0']);
    expect(p.credit, p.id).toContain('OpenStreetMap');
    expect(p.sourcePage, p.id).toMatch(/^https:\/\/www\.openstreetmap\.org\/way\/\d+$/);
  }
});

test('a schema-invalid catalogue or a drop over 50% keeps that source only; the others are byte-identical', async () => {
  const one = await run();
  const invalid = { ...catB(), unexpected: true };
  const shrunk = catB([[1, 'Parque OSM 1', 38.76, -9.2]]);
  for (const [broken, reason] of [[invalid, 'catalogue-invalid'], [shrunk, 'eligible-drop']]) {
    const two = await run({ catalogues: [catA(), broken], previous: next(one) });
    expect(two.coverage.sources.lisboaOsm, reason).toMatchObject({ ok: false, fallbackReason: reason, keptPrevious: 4 });
    expect(two.coverage.sources.novaOsm.ok).toBe(true);
    for (const key of ['lisboaOsm', 'novaOsm', 'lisbonPlay']) expect(bytesOf(two, key), `${reason} ${key}`).toBe(bytesOf(one, key));
    expect(extract(two).snapshots).toEqual(extract(one).snapshots);
  }
});

test('quarantining one OSM source removes only its rows', async () => {
  const one = await run();
  const reg = register();
  reg.sources.novaOsm.status = 'quarantined';
  for (const previous of [undefined, next(one)]) {
    const two = await run({ reg, previous });
    expect(rowsOf(two, 'novaOsm')).toEqual([]);
    expect(bytesOf(two, 'lisboaOsm')).toBe(bytesOf(one, 'lisboaOsm'));
    expect(bytesOf(two, 'lisbonPlay')).toBe(bytesOf(one, 'lisbonPlay'));
    expect(two.places).toHaveLength(one.places.length - 4);
    expect(extract(two).snapshots).toEqual({ lisboaOsm: '2027-01-01' });
  }
});

test('an OSM row near or named like a council playground is flagged until a mapping decides it', async () => {
  const specs = [
    [1, 'Parque Perto', 38.7202, -9.1], // about 22 m from lx-pi-1
    [2, 'PARQUE INFANTIL 2', 38.85, -9.2], // same normalised name as lx-pi-2, far away
    [3, 'Parque Longe', 38.86, -9.2],
  ];
  const ids = (r) => rowsOf(r, 'lisboaOsm').map((p) => p.id);
  const open = await run({ catalogues: [catB(specs)] });
  expect(ids(open)).toEqual(['lo-pi-1', 'lo-pi-2', 'lo-pi-3']);
  expect(flags(open)).toEqual([
    { id: 'lo-pi-1', field: 'duplicate-candidate', with: 'lx-pi-1' },
    { id: 'lo-pi-2', field: 'duplicate-candidate', with: 'lx-pi-2' },
  ]);

  const decide = (relation) => [1, 2].map((n) => ({ app: `lo-pi-${n}`, feed: `lx-pi-${n}`, relation, decided: '2027-01-01' }));
  const distinct = await run({ catalogues: [catB(specs, decide('distinct'))] });
  expect(flags(distinct)).toEqual([]);
  expect(ids(distinct)).toEqual(['lo-pi-1', 'lo-pi-2', 'lo-pi-3']);

  const same = await run({ catalogues: [catB(specs, decide('same'))] });
  expect(flags(same)).toEqual([]);
  expect(ids(same)).toEqual(['lo-pi-3']);
  expect(same.coverage.sources.lisboaOsm.withheld).toEqual({ 'lo-pi-1': 'duplicate-of:lx-pi-1', 'lo-pi-2': 'duplicate-of:lx-pi-2' });
  expect(bytesOf(same, 'lisbonPlay')).toBe(bytesOf(open, 'lisbonPlay'));
});

test('adding OSM rows leaves council rows byte-identical', async () => {
  const without = await run({ catalogues: [] });
  const withOsm = await run();
  expect(rowsOf(without, 'lisbonPlay')).toHaveLength(3);
  expect(bytesOf(withOsm, 'lisbonPlay')).toBe(bytesOf(without, 'lisbonPlay'));
});

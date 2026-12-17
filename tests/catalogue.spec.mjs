import { test, expect } from '@playwright/test';
import { readdir, readFile } from 'node:fs/promises';
import {
  PUBLIC_PLACE_FIELDS, WITHHOLD_REASONS, CatalogueError, PublicSafetyError, applyMappings, assertPublicSafe, assertUniqueIds,
  catalogueRows, fromTables, isWithholdReason, lisbonDate, loadCatalogue, loadRegister, partitionByLicence, toTables,
} from '../scripts/catalogue.mjs';

const read = async (p) => JSON.parse(await readFile(new URL(`./fixtures/catalogue/${p}`, import.meta.url), 'utf8'));
const NOW = '2026-12-18T05:00:00.000Z';
let REG, CAT;
test.beforeAll(async () => { REG = await read('register.json'); CAT = await read('municipality.json'); });
const reg = (mut) => { const r = structuredClone(REG); mut?.(r); return loadRegister(r); };
const cat = (mut, register = loadRegister(REG)) => { const c = structuredClone(CAT); mut?.(c); return loadCatalogue(c, register); };
const rows = (c, register = loadRegister(REG)) => catalogueRows(c, register, { now: NOW });
const byId = (r) => Object.fromEntries(r.rows.map((x) => [x.id, x]));

test('register: valid fixture loads, malformed registers fail', () => {
  expect(Object.keys(loadRegister(REG).sources)).toEqual(['zzOsm', 'zzOperator', 'zzCouncil']);
  expect(() => loadRegister({ ...REG, schema: 2 })).toThrow(CatalogueError);
  expect(() => reg((r) => { r.sources.zzOsm.status = 'maybe'; })).toThrow('status');
  expect(() => reg((r) => { r.sources.zzOsm.commercial = 'yes'; })).toThrow('booleans');
  expect(() => reg((r) => { delete r.sources.zzOsm.credit; })).toThrow('credit');
  expect(() => reg((r) => { r.sources.zzOsm.rebaseline = { date: 'x' }; })).toThrow('rebaseline');
  // Minor 4: a rebaseline date later than today (Europe/Lisbon) is rejected; today and earlier are fine
  const withRebaseline = (date, today) => { const r = structuredClone(REG); r.sources.zzOsm.rebaseline = { date, reason: 'reviewed' }; return loadRegister(r, { today }); };
  expect(() => withRebaseline('2026-12-19', '2026-12-18')).toThrow('later than today');
  expect(withRebaseline('2026-12-18', '2026-12-18').sources.zzOsm.rebaseline.date).toBe('2026-12-18');
  expect(() => withRebaseline('2999-01-01', undefined)).toThrow('later than today');
  expect(lisbonDate('2026-12-31T23:30:00Z')).toBe('2026-12-31');
  expect(lisbonDate('2026-06-30T23:30:00Z')).toBe('2026-07-01'); // Lisbon is UTC+1 in summer
});

test('catalogue: well-formed fixture loads and only needs an allow-listed shape', () => {
  const c = cat();
  expect(c.places.map((p) => p.id)).toEqual(['zz-pi-1', 'zz-pi-2', 'zz-jd-1']);
  expect(c.source).toBe('zzOsm');
  expect(WITHHOLD_REASONS).toContain('no-reusable-name');
  expect(isWithholdReason('duplicate-of:lx-pi-1')).toBe(true);
  expect(isWithholdReason('because')).toBe(false);
});

test('catalogue: structure errors are load errors (duplicate and unreserved IDs, kinds, vocabulary, references)', () => {
  const bad = (mut, text) => expect(() => cat(mut)).toThrow(text);
  bad((c) => { c.places.push(structuredClone(c.places[0])); }, 'duplicate id');
  bad((c) => { c.places[0].id = 'zz-pi-5'; }, 'exceeds idSeq');
  bad((c) => { c.places[0].id = 'am-pi-1'; }, 'must match zz-');
  bad((c) => { c.places[0].kind = 'park'; }, 'kind must be playground');
  bad((c) => { c.places[0].values.shade = 'yes'; }, 'not a public field');
  bad((c) => { c.places[0].secret = 1; }, 'unknown key');
  bad((c) => { c.places[0].evidence.name = ['nope']; }, 'unknown evidence');
  bad((c) => { c.evidence['ev-op-1'].source = 'zzNobody'; }, 'not in the register');
  bad((c) => { c.places[1].ids[0].id = 900000001; }, 'mapped twice');
  bad((c) => { c.withdrawn[0].id = 'zz-pi-9'; }, 'exceeds idSeq');
  bad((c) => { c.aliases['zz-pi-4'] = 'zz-pi-4'; }, 'self alias');
  bad((c) => { c.aliases['zz-pi-1'] = 'zz-pi-4'; }, 'chain or cycle');
  bad((c) => { c.aliases['zz-pi-3'] = 'zz-pi-1'; }, 'not a catalogue ID');
  bad((c) => { c.bbox.minLat = 99; }, 'bbox');
  bad((c) => { c.extra = 1; }, 'unknown key');
  bad((c) => { c.mappings[0].relation = 'merge'; }, 'relation');
  bad((c) => { c.boundary.ev = 'ev-none'; }, 'boundary');
});

test('evidence from a restricted host is a load error', () => {
  expect(() => cat((c) => { c.evidence['ev-op-1'].url = 'https://geo.council.example.invalid/x'; })).toThrow('restricted host');
});

test('public rows are built from the allow-list with the expected provenance', () => {
  const r = rows(cat());
  expect(r.withheld).toEqual({ 'zz-pi-4': 'duplicate-of:zz-pi-1' });
  expect(r.records).toBe(3);
  const [a, b, c] = r.rows;
  expect(a).toEqual({
    id: 'zz-pi-1', name: 'Parque Exemplo', address: null, municipality: 'Exemploland', kind: 'playground',
    setting: 'outdoor', ages: [], lat: 38.75, lon: -9.25, source: 'zzOsm', credit: 'Exemplo Mapeadores (ODbL)',
    sourcePage: 'https://osm.example.invalid/way/900000001', licences: ['ODbL-1.0'], catalogue: 1,
  });
  expect(b.equipment).toEqual(['escorregas']);
  expect(b.setting).toBe('unknown');
  expect(b.credit).toBe('Exemplo Mapeadores (ODbL); Operador Exemplo (CC BY 4.0)');
  expect(b.licences).toEqual(['CC-BY-4.0', 'ODbL-1.0']);
  expect(c.kind).toBe('park');
  for (const row of r.rows) {
    for (const k of Object.keys(row)) expect([...PUBLIC_PLACE_FIELDS, 'id', 'municipality', 'kind', 'source', 'credit', 'sourcePage', 'licences', 'catalogue']).toContain(k);
    expect(row).not.toHaveProperty('evidence');
    expect(row).not.toHaveProperty('rejected');
  }
});

test('mixed evidence: an ineligible equipment source is dropped to unknown, an ineligible location withholds the record', () => {
  const r1 = rows(cat(), reg((r) => { r.sources.zzOperator.status = 'quarantined'; }));
  const b = byId(r1)['zz-pi-2'];
  expect(b).toBeDefined();
  expect(b).not.toHaveProperty('equipment');
  expect(b.credit).toBe('Exemplo Mapeadores (ODbL)');
  expect(b.licences).toEqual(['ODbL-1.0']);
  const r2 = rows(cat((c) => { c.places[1].evidence.location = ['ev-op-1']; }), reg((r) => { r.sources.zzOperator.status = 'quarantined'; }));
  expect(r2.withheld['zz-pi-2']).toBe('source-quarantined');
  expect(byId(r2)['zz-pi-2']).toBeUndefined();
});

test('rejected claims stay unknown even when a value and evidence are present', () => {
  const r = rows(cat((c) => {
    c.places[0].values.note = 'Tem sombra';
    c.places[0].evidence.note = ['ev-way-900000001'];
  }));
  expect(byId(r)['zz-pi-1']).not.toHaveProperty('note');
});

test('values without evidence are dropped; missing name or location withholds with the specific reason', () => {
  const r = rows(cat((c) => {
    c.places[2].values.website = 'https://example.invalid';
    c.places[2].values.ages = ['baby'];
    c.places[0].evidence.name = []; delete c.places[0].evidence.name;
    delete c.places[1].evidence.location;
  }));
  expect(r.withheld['zz-pi-1']).toBe('no-reusable-name');
  expect(r.withheld['zz-pi-2']).toBe('no-reusable-coordinates');
  const park = byId(r)['zz-jd-1'];
  expect(park.ages).toEqual([]);
  expect(park).not.toHaveProperty('website');
});

test('gating by register status and permissions', () => {
  const reasonFor = (mut) => rows(cat(), reg(mut)).withheld['zz-pi-1'];
  expect(reasonFor((r) => { r.sources.zzOsm.status = 'quarantined'; })).toBe('source-quarantined');
  expect(reasonFor((r) => { r.sources.zzOsm.status = 'withdrawn'; })).toBe('source-withdrawn');
  expect(reasonFor((r) => { r.sources.zzOsm.commercial = false; })).toBe('licence-not-redistributable');
  expect(reasonFor((r) => { r.sources.zzOsm.redistribution = false; })).toBe('licence-not-redistributable');
  const flipped = rows(cat(), reg((r) => { r.sources.zzOsm.status = 'withdrawn'; }));
  expect(flipped.rows.map((x) => x.id)).toEqual([]);
});

test('licence or credit that disagrees with the register is evidence-mismatch', () => {
  expect(rows(cat((c) => { c.evidence['ev-way-900000001'].licence = 'CC0-1.0'; })).withheld['zz-pi-1']).toBe('evidence-mismatch');
  expect(rows(cat((c) => { c.evidence['ev-way-900000001'].credit = 'Someone else'; })).withheld['zz-pi-1']).toBe('evidence-mismatch');
});

test('invalid coordinates, names and positions are withheld, never published', () => {
  const reason = (mut) => rows(cat((c) => { mut(c.places[0].values); c.places[0].evidence.ages = ['ev-way-900000001']; c.places[0].evidence.website = ['ev-way-900000001']; })).withheld['zz-pi-1'];
  expect(reason((v) => { v.lat = 123; })).toBe('invalid');
  expect(reason((v) => { v.lon = -181; })).toBe('invalid');
  expect(reason((v) => { v.lat = '38.7'; })).toBe('invalid');
  expect(reason((v) => { v.lat = Number.NaN; })).toBe('invalid');
  expect(reason((v) => { v.lat = 40.2; })).toBe('outside-municipality');
  expect(reason((v) => { v.name = '   '; })).toBe('no-reusable-name');
  expect(reason((v) => { v.ages = ['teen']; })).toBe('invalid');
  expect(reason((v) => { v.website = 'javascript:alert(1)'; v.ages = ['baby']; })).toBe('invalid'); // a non-http link fails closed
});

test('withdrawn records are never published and keep their reserved ID', () => {
  const r = rows(cat((c) => {
    c.places[1].status = 'withdrawn';
    c.withdrawn.push({ id: 'zz-jd-1', at: '2026-12-19', reason: 'permission withdrawn' });
  }));
  expect(r.rows.map((x) => x.id)).toEqual(['zz-pi-1']);
  expect(r.withheld['zz-pi-2']).toBe('withdrawn');
  expect(r.withheld['zz-jd-1']).toBe('withdrawn');
});

test('stable output: the same input gives identical rows (IDs do not depend on source numbers)', () => {
  const a = rows(cat());
  const b = rows(cat((c) => { c.evidence['ev-way-900000001'].originalId.id = 900000999; c.places[0].ids[0].retired = true; c.places[0].ids.push({ source: 'zzOsm', type: 'node', id: 900000555, retired: false }); }));
  expect(b.rows.map((r) => r.id)).toEqual(a.rows.map((r) => r.id));
  expect(rows(cat())).toEqual(a);
});

test('restricted field leak: unknown keys, restricted text and quarantined licences fail the public safety check', () => {
  const register = loadRegister(REG);
  const good = rows(cat()).rows;
  expect(() => assertPublicSafe(good, register)).not.toThrow();
  expect(() => assertPublicSafe([{ ...good[0], shade: 'yes' }], register)).toThrow(PublicSafetyError);
  expect(() => assertPublicSafe([{ ...good[0], note: 'see https://council.example.invalid/page' }], register)).toThrow('restricted host');
  expect(() => assertPublicSafe([{ ...good[0], ageNote: { text: 'COUNCIL.example.invalid' } }], register)).toThrow('restricted host');
  expect(() => assertPublicSafe([{ ...good[0], licences: ['non-profit-only'] }], register)).toThrow('licence');
  expect(() => assertPublicSafe(good, reg((r) => { r.sources.zzOsm.status = 'quarantined'; }))).toThrow(PublicSafetyError);
  expect(() => assertPublicSafe([{ ...good[0], licences: [] }], register)).toThrow('without licences');
});

test('catalogue and fixtures hold no text from restricted hosts', async () => {
  const hosts = [...Object.values((await readJson('../data/catalogue/sources.json')).sources), ...Object.values(REG.sources)]
    .flatMap((s) => s.restrictedHosts ?? []);
  expect(hosts.length).toBeGreaterThan(0);
  const walk = async (dir) => (await readdir(dir, { withFileTypes: true })).flatMap((e) => e.isDirectory() ? [] : [new URL(e.name, dir)]);
  const files = [...await walk(new URL('../data/catalogue/', import.meta.url)), ...await walk(new URL('./fixtures/catalogue/', import.meta.url)),
    ...await walk(new URL('./fixtures/recovery/', import.meta.url))].filter((u) => !/(sources|register)\.json$/.test(u.pathname));
  expect(files.length).toBeGreaterThan(2);
  for (const f of files) for (const h of hosts) expect((await readFile(f, 'utf8')).toLowerCase(), f.pathname).not.toContain(h);
  for (const f of ['../data/catalogue/amadora.json']) {
    const c = loadCatalogue(await readJson(f), loadRegister(await readJson('../data/catalogue/sources.json')));
    expect(c.idPrefix).toBe('am');
  }
});
async function readJson(rel) { return JSON.parse(await readFile(new URL(rel.startsWith('../') ? `./${rel}` : rel, import.meta.url), 'utf8')); }

test('mappings: same keeps the feed row, distinct keeps both, conflicts report IDs only', () => {
  const c = rows(cat()).rows;
  const feed = [
    { id: 'lx-pi-900', name: 'Parque Infantil Outro', kind: 'playground', lat: 38.75, lon: -9.25, source: 'lisbonPlay' },
    { id: 'lx-pi-901', name: 'Parque Mista', kind: 'playground', lat: 38.7600, lon: -9.2600, source: 'lisbonPlay' },
    { id: 'lx-jd-902', name: 'Praça Longe', kind: 'park', lat: 38.5, lon: -9.0, source: 'lisbonParks' },
  ];
  const decided = [
    { app: 'zz-pi-1', feed: 'lx-pi-900', relation: 'distinct', decided: '2026-12-17' },
    { app: 'zz-jd-1', feed: 'lx-jd-902', relation: 'same', decided: '2026-12-17' },
  ];
  const m = applyMappings(c, feed, decided);
  expect(m.withheld).toEqual({ 'zz-jd-1': 'duplicate-of:lx-jd-902' });
  expect(m.rows.map((r) => r.id)).toEqual(['lx-pi-900', 'lx-pi-901', 'lx-jd-902', 'zz-pi-1', 'zz-pi-2']);
  // the feed row is untouched: no catalogue value was copied into it
  expect(m.rows.find((r) => r.id === 'lx-jd-902')).toEqual(feed[2]);
  expect(m.review).toEqual([
    { id: 'zz-jd-1', field: 'location', with: 'lx-jd-902' },
    { id: 'zz-jd-1', field: 'name', with: 'lx-jd-902' },
    // unmapped near-duplicate (same name, same pin) is flagged only, never merged
    { id: 'zz-pi-2', field: 'duplicate-candidate', with: 'lx-pi-901' },
  ]);
  for (const x of m.review) expect(Object.keys(x).sort()).toEqual(['field', 'id', 'with']);
});

test('repeated merges are idempotent and verified additions survive a feed refresh', () => {
  const c = rows(cat()).rows;
  const decided = structuredClone(CAT.mappings).concat([{ app: 'zz-jd-1', feed: 'lx-jd-902', relation: 'same', decided: '2026-12-17' }]);
  const feed = [{ id: 'lx-jd-902', name: 'Jardim Exemplo', kind: 'park', lat: 38.77, lon: -9.27 }];
  const once = applyMappings(c, feed, decided);
  // re-applying to the surviving catalogue rows is a fixed point (the duplicate is already gone)
  const twice = applyMappings(once.rows.filter((r) => r.catalogue), feed, decided);
  expect(twice.rows).toEqual(once.rows);
  expect(applyMappings(twice.rows.filter((r) => r.catalogue), feed, decided).rows).toEqual(once.rows);
  expect(applyMappings(c, feed, decided)).toEqual(once);
  // a refreshed feed (different rows) never removes catalogue additions
  const refreshed = applyMappings(c, [{ id: 'lx-jd-777', name: 'Outro', kind: 'park', lat: 38.1, lon: -9.1 }], decided);
  expect(refreshed.rows.filter((r) => r.catalogue).map((r) => r.id)).toEqual(['zz-pi-1', 'zz-pi-2', 'zz-jd-1']);
});

test('assertUniqueIds fails across sources', () => {
  expect(() => assertUniqueIds([{ id: 'a' }, { id: 'b' }])).not.toThrow();
  expect(() => assertUniqueIds([{ id: 'a' }, { id: 'b' }, { id: 'a' }])).toThrow('duplicate place ID across sources: a');
});

test('partitionByLicence separates OSM-licensed rows', () => {
  const p = partitionByLicence([{ id: 1, licences: ['ODbL-1.0'] }, { id: 2 }, { id: 3, licences: ['CC-BY-4.0'] }]);
  expect(p.odbl.map((r) => r.id)).toEqual([1]);
  expect(p.other.map((r) => r.id)).toEqual([2, 3]);
});

test('toTables and fromTables round-trip IDs, aliases, evidence and public fields', () => {
  const c = cat();
  const tables = toTables(c, loadRegister(REG));
  expect(Object.keys(tables).sort()).toEqual([
    'aliases', 'catalogue_meta', 'evidence', 'field_evidence', 'mappings', 'place_ids', 'place_rejected', 'place_values', 'places', 'sources', 'withdrawals',
  ]);
  expect(tables.place_ids).toContainEqual({ place_id: 'zz-pi-1', source_key: 'zzOsm', type: 'way', id: 900000001, retired: false });
  expect(tables.aliases).toEqual([{ from_id: 'zz-pi-4', to_id: 'zz-pi-1' }]);
  const back = fromTables(JSON.parse(JSON.stringify(tables)));
  expect(back).toEqual(c);
  expect(back).toEqual(loadCatalogue(CAT, loadRegister(REG)));
  expect(rows(back)).toEqual(rows(c));
});

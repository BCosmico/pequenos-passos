import { test, expect } from '@playwright/test';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runPipeline } from '../scripts/pipeline.mjs';
import { guessCatalogueSource } from '../scripts/catalogue.mjs';
import { RecoveryError, REQUIRED_FILES, verifyRelease } from '../scripts/recovery.mjs';
import { verifyDist } from '../scripts/verify-dist.mjs';

const read = async (p) => JSON.parse(await readFile(new URL(`./fixtures/catalogue/${p}`, import.meta.url), 'utf8'));
const NOW = '2026-12-18T05:20:01.000Z';
const RUN = { runId: 600, runAttempt: 1, sha: 'abc', ref: 'refs/heads/main' };
const noEvents = async () => ({ events: [], pagesOk: 1, pagesFailed: 0 });
let REG, CAT;
test.beforeAll(async () => { REG = await read('register.json'); CAT = await read('municipality.json'); });

// A feed row the Lisbon rules accept ("Parque Infantil ...") and one they withhold (play-unverified).
const good = (n, source = 'amadoraOsm') => ({ id: `lx-pi-${n}`, name: `Parque Infantil ${n}`, kind: 'playground', municipality: 'Lisboa', setting: 'outdoor', ages: [], lat: 38.7 + n / 1e4, lon: -9.1, source, credit: 'x', sourcePage: 'p' });
const bad = (n, source = 'amadoraOsm') => ({ ...good(n, source), name: `Rua ${n}` });
const feed = (rows) => async () => ({ rows, records: rows.length, license: 'cc-zero' });
const broken = () => async () => { throw new Error('timeout'); };
const run = (previous, sources, extra = {}) => runPipeline({ previous, adapters: { sources, events: noEvents }, run: RUN, now: NOW, register: REG, ...extra });
const next = (r) => ({ kind: 'verified-release', places: r.places, events: r.events, coverage: r.coverage, release: r.release });
const state = (r, key = 'amadoraOsm') => r.release.sources[key];

// Worked example, design 4.5: run A published 10 (lastGood 10/10), committed has only 6.
async function runA() {
  const committedSix = { kind: 'committed', places: Array.from({ length: 6 }, (_, i) => good(i)), events: [], coverage: null, release: null };
  return run(committedSix, { amadoraOsm: feed(Array.from({ length: 10 }, (_, i) => good(i))) });
}

test('R1-R4: recovery from the deployed release, thresholds on candidates and eligible rows', async () => {
  const A = await runA();
  expect(A.places).toHaveLength(10);
  expect(state(A)).toMatchObject({ status: 'ok', lastGood: { candidates: 10, eligible: 10 } });

  const R1 = await run(next(A), { amadoraOsm: broken() });
  expect(R1.places).toHaveLength(10); // the 10 from run A, not the committed 6
  expect(state(R1)).toMatchObject({ status: 'fallback', consecutiveFailures: 1, lastGood: { candidates: 10, eligible: 10 }, lastFailure: { reason: 'fetch-failed' } });

  const R2 = await run(next(R1), { amadoraOsm: feed(Array.from({ length: 4 }, (_, i) => good(i))) });
  expect(R2.places).toHaveLength(10);
  expect(state(R2)).toMatchObject({ status: 'fallback', consecutiveFailures: 2, lastGood: { candidates: 10, eligible: 10 }, lastFailure: { reason: 'eligible-drop' } });
  expect(R2.coverage.sources.amadoraOsm).toMatchObject({ ok: false, keptPrevious: 10, fallbackReason: 'eligible-drop' });

  const R3 = await run(next(R2), { amadoraOsm: feed(Array.from({ length: 5 }, (_, i) => good(i))) });
  expect(R3.places).toHaveLength(5);
  expect(state(R3)).toMatchObject({ status: 'ok', consecutiveFailures: 0, lastGood: { candidates: 5, eligible: 5, runId: '600' } });

  // 10 candidates arrive but only 4 are eligible: the prior 10 come back, re-audited
  const mixed = [...Array.from({ length: 4 }, (_, i) => good(i)), ...Array.from({ length: 6 }, (_, i) => bad(100 + i))];
  const R4 = await run(next(R2), { amadoraOsm: feed(mixed) });
  expect(R4.places.map((p) => p.id)).toEqual(A.places.map((p) => p.id));
  expect(state(R4)).toMatchObject({ status: 'fallback', consecutiveFailures: 3, lastFailure: { reason: 'eligible-drop' } });
  expect(state(R4).lastGood).toEqual(state(R2).lastGood);
});

test('fallback rows are re-audited under the current rules', async () => {
  const A = await runA();
  const tightened = { ...next(A), places: A.places.map((p, i) => (i === 0 ? { ...p, name: 'Escola da Rua' } : p)) };
  const r = await run(tightened, { amadoraOsm: broken() });
  expect(r.places).toHaveLength(9);
  expect(r.coverage.sources.amadoraOsm.withheld['lx-pi-0']).toBe('play-unverified');
});

test('an unrelated healthy source advances while another falls back', async () => {
  const A = await run({ kind: 'committed', places: [], events: [], coverage: null, release: null }, {
    srcA: feed(Array.from({ length: 10 }, (_, i) => good(i, 'srcA'))),
    srcB: feed(Array.from({ length: 4 }, (_, i) => good(50 + i, 'srcB'))),
  });
  const B = await run(next(A), { srcA: broken(), srcB: feed(Array.from({ length: 8 }, (_, i) => good(50 + i, 'srcB'))) });
  expect(state(B, 'srcA').status).toBe('fallback');
  expect(state(B, 'srcB')).toMatchObject({ status: 'ok', lastGood: { eligible: 8 } });
  expect(B.places.filter((p) => p.source === 'srcA')).toHaveLength(10);
  expect(B.places.filter((p) => p.source === 'srcB')).toHaveLength(8);
});

test('unavailable feed with no prior data publishes nothing and records the failure', async () => {
  const r = await run({ kind: 'committed-bootstrap', places: [], events: [], coverage: null, release: null }, { lisbonPlay: broken() });
  expect(r.places).toEqual([]);
  expect(state(r, 'lisbonPlay')).toMatchObject({ status: 'fallback', lastGood: null, consecutiveFailures: 1 });
  expect(r.coverage.sources.lisbonPlay).toMatchObject({ ok: false, error: 'timeout', keptPrevious: 0 });
});

test('legacy previous data (no manifest) keeps the old thresholds', async () => {
  const prevRows = Array.from({ length: 10 }, (_, i) => good(i));
  const legacy = { kind: 'legacy-live', places: prevRows, events: [], coverage: { generatedAt: 'x', sources: { amadoraOsm: { candidates: 10, kept: 10, withheld: {} } } }, release: null };
  expect((await run(legacy, { amadoraOsm: feed(prevRows.slice(0, 4)) })).places).toHaveLength(10);
  expect((await run(legacy, { amadoraOsm: feed(prevRows.slice(0, 5)) })).places).toHaveLength(5);
});

test('the event list keeps its previous rows on a large drop or a failed read', async () => {
  const evs = (n) => Array.from({ length: n }, (_, i) => ({ id: `lx-ev-${i}`, setting: 'unknown', dates: ['2099-01-01'] }));
  const A = await runPipeline({ previous: { kind: 'committed', places: [], events: [], coverage: null, release: null }, adapters: { sources: {}, events: async () => ({ events: evs(10), pagesOk: 3, pagesFailed: 0 }) }, run: RUN, now: NOW, register: REG });
  expect(state(A, 'events').lastGood.eligible).toBe(10);
  const drop = await runPipeline({ previous: next(A), adapters: { sources: {}, events: async () => ({ events: evs(4), pagesOk: 3, pagesFailed: 0 }) }, run: RUN, now: NOW, register: REG });
  expect(drop.events).toHaveLength(10);
  expect(drop.coverage.sources.events).toMatchObject({ ok: false, keptPrevious: 10, fallbackReason: 'eligible-drop' });
  const failed = await runPipeline({ previous: next(A), adapters: { sources: {}, events: async () => { throw new Error('x'); } }, run: RUN, now: NOW, register: REG });
  expect(failed.events).toHaveLength(10);
  expect(failed.coverage.sources.events.fallbackReason).toBe('fetch-failed');
});

// --- catalogue source ------------------------------------------------------------------------

const withCat = (c = CAT, extra = {}) => ({ catalogues: [c], catalogueFiles: { 'municipality.json': JSON.stringify(c) }, registerBytes: JSON.stringify(REG), ...extra });
const empty = { kind: 'committed', places: [], events: [], coverage: null, release: null };

test('catalogue rows are published beside the feeds, with coverage and stable IDs across two imports', async () => {
  const feeds = { lisbonPlay: feed([good(1, 'lisbonPlay')]) };
  const one = await run(empty, feeds, withCat());
  expect(one.places.map((p) => p.id)).toEqual(['lx-pi-1', 'zz-pi-1', 'zz-pi-2', 'zz-jd-1']);
  expect(one.coverage.sources.zzOsm).toMatchObject({ ok: true, records: 3, candidates: 3, kept: 3, catalogue: 1, license: 'ODbL-1.0', status: 'ok' });
  expect(one.coverage.sources.zzOsm.withheld).toEqual({ 'zz-pi-4': 'duplicate-of:zz-pi-1' });
  const two = await run(next(one), feeds, withCat());
  expect(two.places).toEqual(one.places);
  expect(two.files['places.json']).toBe(one.files['places.json']);
});

test('verified additions survive a refresh; a new catalogue record appears and old IDs are kept', async () => {
  const one = await run(empty, { lisbonPlay: feed([good(1, 'lisbonPlay')]) }, withCat());
  const grown = structuredClone(CAT);
  grown.idSeq.pi = 5;
  grown.evidence['ev-way-900000005'] = { ...grown.evidence['ev-way-900000002'], url: 'https://osm.example.invalid/way/900000005', originalId: { type: 'way', id: 900000005 } };
  grown.places.push({ id: 'zz-pi-5', status: 'active', kind: 'playground', ids: [], values: { name: 'Parque Novo', lat: 38.78, lon: -9.22 }, evidence: { name: ['ev-way-900000005'], location: ['ev-way-900000005'] }, rejected: [], reviewed: '2026-12-18' });
  // the feed now returns different rows; catalogue records are unaffected
  const two = await run(next(one), { lisbonPlay: feed([good(2, 'lisbonPlay'), good(1, 'lisbonPlay')]) }, withCat(grown));
  expect(two.places.filter((p) => p.catalogue).map((p) => p.id)).toEqual(['zz-pi-1', 'zz-pi-2', 'zz-jd-1', 'zz-pi-5']);
  expect(two.places.find((p) => p.id === 'zz-pi-1')).toEqual(one.places.find((p) => p.id === 'zz-pi-1'));
});

test('a same-mapping withdraws the catalogue row in favour of the feed row (no merge of values)', async () => {
  const c = structuredClone(CAT);
  c.mappings = [{ app: 'zz-jd-1', feed: 'lx-pi-1', relation: 'same', decided: '2026-12-18' }];
  const r = await run(empty, { lisbonPlay: feed([good(1, 'lisbonPlay')]) }, withCat(c));
  expect(r.places.find((p) => p.id === 'lx-pi-1')).toEqual({ ...good(1, 'lisbonPlay'), thumb: 'playground' });
  expect(r.places.some((p) => p.id === 'zz-jd-1')).toBe(false);
  expect(r.coverage.sources.zzOsm.withheld['zz-jd-1']).toBe('duplicate-of:lx-pi-1');
});

test('withdrawn records are not resurrected by a fallback', async () => {
  const one = await run(empty, {}, withCat());
  const prior = next(one);
  prior.release = structuredClone(prior.release);
  prior.release.sources.zzOsm.lastGood = { candidates: 100, eligible: 100, at: '2026-12-17T00:00:00.000Z', runId: '1' }; // forces eligible-drop
  const c = structuredClone(CAT);
  c.places[1].status = 'withdrawn'; // zz-pi-2 withdrawn after it was published
  const two = await run(prior, {}, withCat(c));
  expect(two.coverage.sources.zzOsm).toMatchObject({ ok: false, fallbackReason: 'eligible-drop' });
  expect(two.places.map((p) => p.id)).toEqual(['zz-pi-1', 'zz-jd-1']);
  expect(two.coverage.sources.zzOsm.withheld['zz-pi-2']).toBe('withdrawn');
});

test('withdrawal of permission: a flipped register publishes no rows and the source falls back to nothing', async () => {
  const one = await run(empty, {}, withCat());
  const flipped = structuredClone(REG);
  flipped.sources.zzOsm.status = 'withdrawn';
  const two = await run(next(one), {}, { ...withCat(), register: flipped });
  expect(two.places).toEqual([]);
  expect(two.coverage.sources.zzOsm.withheld['zz-pi-1']).toBe('source-withdrawn');
  expect(two.coverage.sources.zzOsm).toMatchObject({ ok: false, fallbackReason: 'eligible-drop', keptPrevious: 0 });
  // a deliberate, reviewed rebaseline lets the shrink through without resurrecting anything
  flipped.sources.zzOsm.rebaseline = { date: '2026-12-19', reason: 'permission withdrawn' };
  const three = await run(next(one), {}, { ...withCat(), register: flipped, now: '2026-12-19T05:00:00.000Z' });
  expect(three.coverage.sources.zzOsm.ok).toBe(true);
  expect(three.places).toEqual([]);
});

test('an invalid catalogue falls back to the previous rows and never throws away published data', async () => {
  const one = await run(empty, {}, withCat());
  const dup = structuredClone(CAT);
  dup.places.push(structuredClone(dup.places[0]));
  const two = await run(next(one), {}, withCat(dup));
  expect(two.places.map((p) => p.id)).toEqual(['zz-pi-1', 'zz-pi-2', 'zz-jd-1']);
  expect(two.coverage.sources.zzOsm).toMatchObject({ ok: false, fallbackReason: 'catalogue-invalid', keptPrevious: 3 });
  expect(two.coverage.sources.zzOsm.error).toContain('duplicate id');
  // a catalogue that disappears is treated the same way
  const gone = await run(next(one), {}, {});
  expect(gone.places.map((p) => p.id)).toEqual(['zz-pi-1', 'zz-pi-2', 'zz-jd-1']);
  expect(gone.coverage.sources.zzOsm).toMatchObject({ ok: false, fallbackReason: 'catalogue-invalid' });
});

test('Minor 4: a future-dated rebaseline is a load error, so it cannot bypass the volume rule', async () => {
  const one = await run(empty, {}, withCat());
  const flipped = structuredClone(REG);
  flipped.sources.zzOsm.status = 'withdrawn';
  flipped.sources.zzOsm.rebaseline = { date: '2026-12-19', reason: 'too early' };
  await expect(run(next(one), {}, { ...withCat(), register: flipped })).rejects.toThrow('later than today');
});

test('Minor 6: catalogue files with a missing or empty register are a hard failure, not a mass withdrawal', async () => {
  const one = await run(empty, {}, withCat());
  await expect(run(next(one), {}, { ...withCat(), register: null })).rejects.toThrow('missing or empty');
  await expect(run(next(one), {}, { ...withCat(), register: { schema: 1, sources: {} } })).rejects.toThrow('missing or empty');
  // no catalogue files at all is still fine without a register
  await expect(run(empty, {}, { register: null })).resolves.toBeTruthy();
});

test('Minor 3: an unparseable catalogue file is reported under its real source key', async () => {
  const one = await run(empty, {}, withCat());
  const key = guessCatalogueSource('municipality.json', '{ not json "source": "zzOsm"', REG);
  expect(key).toBe('zzOsm');
  const two = await run(next(one), {}, { catalogues: [{ schema: 'unparseable', source: key, idPrefix: 'municipality' }], catalogueFiles: { 'municipality.json': '{' }, registerBytes: JSON.stringify(REG) });
  expect(two.coverage.sources.zzOsm).toMatchObject({ ok: false, fallbackReason: 'catalogue-invalid', keptPrevious: 3 });
  expect(Object.keys(two.coverage.sources).filter((k) => /Catalogue$/.test(k))).toEqual([]);
});

test('Minor 3: guessCatalogueSource prefers the text, then a unique register key, then a stem fallback', () => {
  const reg = { sources: { amadoraOsm: {}, amadoraCouncil: {}, zzOsm: {} } };
  expect(guessCatalogueSource('x.json', '{"source": "zzOsm", ', reg)).toBe('zzOsm');
  expect(guessCatalogueSource('x.json', '{"source": "unknown", ', reg)).toBe('xCatalogue');
  expect(guessCatalogueSource('zz.json', '{{{', reg)).toBe('zzOsm');
  expect(guessCatalogueSource('amadora.json', '{{{', reg)).toBe('amadoraCatalogue'); // ambiguous: two register keys start with it
  expect(guessCatalogueSource('amadora.json', '"source":"amadoraOsm"', reg)).toBe('amadoraOsm');
});

test('feed rows with invalid coordinates are withheld as invalid and never published', async () => {
  const rows = [good(1, 'lisbonPlay'), { ...good(2, 'lisbonPlay'), lat: 999 }, { ...good(3, 'lisbonPlay'), lon: null }, { ...good(4, 'lisbonPlay'), lat: NaN }, { ...good(5, 'lisbonPlay'), lon: -181 }];
  const r = await run(empty, { lisbonPlay: feed(rows) });
  expect(r.places.map((p) => p.id)).toEqual(['lx-pi-1']);
  expect(r.coverage.sources.lisbonPlay).toMatchObject({ ok: true, candidates: 5, kept: 1, withheld: { 'lx-pi-2': 'invalid', 'lx-pi-3': 'invalid', 'lx-pi-4': 'invalid', 'lx-pi-5': 'invalid' } });
  expect(r.release.sources.lisbonPlay.lastGood).toMatchObject({ candidates: 5, eligible: 1 });
  // a bad row in the previous release is dropped on fallback as well
  const prior = { ...next(r), places: [...r.places, { ...good(9, 'lisbonPlay'), lat: 500 }] };
  const f = await run(prior, { lisbonPlay: broken() });
  expect(f.places.map((p) => p.id)).toEqual(['lx-pi-1']);
});

test('duplicate IDs across sources abort the run', async () => {
  const dupFeed = { ...good(1, 'lisbonPlay'), id: 'zz-pi-1', municipality: 'Lisboa' };
  await expect(run(empty, { lisbonPlay: feed([dupFeed]) }, withCat())).rejects.toThrow('duplicate place ID across sources');
});

test('a feed cannot publish text from a restricted host', async () => {
  const leak = { ...good(1, 'lisbonPlay'), note: 'https://council.example.invalid/x' };
  await expect(run(empty, { lisbonPlay: feed([leak]) }, withCat())).rejects.toThrow('restricted host');
});

test('an alias to an unpublished target is reported for review and does not block a deploy', async () => {
  const c = structuredClone(CAT);
  c.aliases['zz-pi-4'] = 'zz-pi-9';
  const r = await run(empty, {}, withCat(c));
  expect(r.coverage.sources.zzOsm.review).toContainEqual({ id: 'zz-pi-4', field: 'alias-target-unpublished', with: 'zz-pi-9' });
  const ok = await run(empty, {}, withCat());
  expect(ok.coverage.sources.zzOsm.review.filter((x) => x.field === 'alias-target-unpublished')).toEqual([]);
});

test('a feed row cannot masquerade as a reviewed catalogue row', async () => {
  const fake = { ...good(1, 'lisbonPlay'), id: 'am-pi-1', municipality: 'Amadora', name: 'Zona Qualquer', catalogue: 1, licences: ['ODbL-1.0'] };
  const r = await run(empty, { lisbonPlay: feed([fake]) });
  expect(r.places).toEqual([]);
  expect(r.coverage.sources.lisbonPlay.withheld['am-pi-1']).toBe('play-unverified');
});

// --- release manifest and dist ---------------------------------------------------------------

test('release.json hashes match the exact output bytes and the manifest self-verifies', async () => {
  const r = await run(empty, { lisbonPlay: feed([good(1, 'lisbonPlay')]) }, withCat());
  const { 'release.json': _manifest, ...texts } = r.files; // every data file the manifest lists
  expect(() => verifyRelease(r.release, texts, { id: RUN.runId })).not.toThrow();
  expect(JSON.parse(r.files['release.json'])).toEqual(r.release);
  expect(r.release.files['places.json'].count).toBe(r.places.length);
  expect(Object.keys(r.release.catalogue).sort()).toEqual(['municipality.json', 'sources.json']);
  expect(r.release.previous).toEqual({ runId: null, kind: 'committed' });
  expect(r.coverage.previous).toEqual({ kind: 'committed', runId: null });
  expect(JSON.stringify(r.release)).not.toContain('council.example.invalid');
});

test('Minor 5: odbl-extract.json is a pipeline file listed in the manifest and checked by verify-dist', async () => {
  const r = await run(empty, { lisbonPlay: feed([good(1, 'lisbonPlay')]) }, withCat());
  expect(Object.keys(r.files)).toEqual(['places.json', 'events.json', 'coverage.json', 'odbl-extract.json', 'release.json']); // manifest last
  const ex = JSON.parse(r.files['odbl-extract.json']);
  expect(ex).toMatchObject({ licence: 'ODbL-1.0', attribution: '© OpenStreetMap contributors', snapshots: { zzOsm: null } });
  expect(Object.keys(ex)).toEqual(['licence', 'licenceUrl', 'attribution', 'attributionUrl', 'snapshots', 'method', 'rows']);
  expect(ex.rows.map((p) => p.id)).toEqual(['zz-pi-1', 'zz-pi-2', 'zz-jd-1']);
  expect(r.release.files['odbl-extract.json']).toMatchObject({ bytes: Buffer.byteLength(r.files['odbl-extract.json']), count: 3 });
  expect(REQUIRED_FILES).toEqual(['places.json', 'events.json', 'coverage.json']);
  const dir = await mkdtemp(join(tmpdir(), 'pp-dist-'));
  try {
    await mkdir(join(dir, 'data'), { recursive: true });
    for (const [n, t] of Object.entries(r.files)) await writeFile(join(dir, 'data', n), t);
    expect((await verifyDist(dir)).files['odbl-extract.json']).toBeTruthy();
    await writeFile(join(dir, 'data', 'odbl-extract.json'), '{"rows":[]}');
    await expect(verifyDist(dir)).rejects.toMatchObject({ code: 'checksum-mismatch' });
    // an older manifest without the extract stays valid
    const old = structuredClone(r.release);
    delete old.files['odbl-extract.json'];
    await writeFile(join(dir, 'data', 'release.json'), JSON.stringify(old));
    expect((await verifyDist(dir)).runId).toBe('600');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('a manual committed override is recorded in the manifest and coverage', async () => {
  const r = await run({ ...empty, kind: 'committed-override' }, {});
  expect(r.release.previous.kind).toBe('committed-override');
  expect(r.coverage.previous.kind).toBe('committed-override');
  const landed = await run({ ...empty, kind: 'verified-release', note: 'landed' }, {});
  expect(landed.coverage.previous.note).toBe('landed');
});

test('Lisbon and Cascais rows are byte-identical when the feeds return the committed rows', async () => {
  const text = await readFile(new URL('../public/data/places.json', import.meta.url), 'utf8');
  const committed = JSON.parse(text).filter((p) => !p.catalogue);
  const bySource = Map.groupBy(committed, (p) => p.source);
  const sources = Object.fromEntries([...bySource].map(([k, rows]) => [k, feed(rows)]));
  const r = await run({ kind: 'committed', places: committed, events: [], coverage: null, release: null }, sources);
  expect(r.files['places.json']).toBe(JSON.stringify(committed));
});

test('verify-dist accepts a matching build and rejects tampering and a missing manifest', async () => {
  const r = await run(empty, { lisbonPlay: feed([good(1, 'lisbonPlay')]) });
  const dir = await mkdtemp(join(tmpdir(), 'pp-dist-'));
  try {
    await mkdir(join(dir, 'data'), { recursive: true });
    for (const [n, t] of Object.entries(r.files)) await writeFile(join(dir, 'data', n), t);
    expect((await verifyDist(dir)).runId).toBe('600');
    await writeFile(join(dir, 'data', 'places.json'), '[]');
    await expect(verifyDist(dir)).rejects.toMatchObject({ code: 'checksum-mismatch' });
    await rm(join(dir, 'data', 'release.json'));
    await expect(verifyDist(dir)).rejects.toBeInstanceOf(RecoveryError);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// --- committed rows repair a feed that cannot be reached (plan 017 S10) ---------------------------

// Rows loaded at `at`: as a local import commits them, or as an earlier release published them.
async function loadedAt(at, numbers) {
  const r = await run({ kind: 'committed', places: [], events: [], coverage: null, release: null },
    { amadoraOsm: feed(numbers.map((n) => good(n))) }, { now: at });
  return next(r);
}
const span = (from, n) => Array.from({ length: n }, (_, i) => from + i);
const ids = (r) => r.places.map((p) => p.id);

test('newer committed rows replace the previous ones of a failed feed, and stay', async () => {
  const release = await loadedAt('2026-12-01T00:00:00.000Z', span(0, 10));
  const committed = await loadedAt('2026-12-10T00:00:00.000Z', span(100, 8));
  const r = await run(release, { amadoraOsm: broken() }, { committed });
  expect(ids(r)).toEqual(ids(committed));
  expect(r.coverage.sources.amadoraOsm).toMatchObject({ ok: false, keptPrevious: 8, keptFrom: 'committed', candidates: 8, lastGood: { at: '2026-12-10T00:00:00.000Z' } });
  expect(state(r)).toMatchObject({ status: 'fallback', consecutiveFailures: 1, lastGood: { at: '2026-12-10T00:00:00.000Z', eligible: 8 } });
  const again = await run(next(r), { amadoraOsm: broken() }, { committed });
  expect(ids(again)).toEqual(ids(committed));
  expect(again.coverage.sources.amadoraOsm.keptFrom).toBeUndefined();
  // A drop in what was fetched falls back the same way; a release with no date counts as the oldest.
  const dropped = await run(release, { amadoraOsm: feed([good(0)]) }, { committed });
  expect(ids(dropped)).toEqual(ids(committed));
  const undated = { kind: 'verified-release', places: release.places, events: [], coverage: { sources: {} }, release: { sources: { amadoraOsm: { lastGood: null } } } };
  expect(ids(await run(undated, { amadoraOsm: broken() }, { committed }))).toEqual(ids(committed));
});

test('a newer release keeps its rows over older committed ones', async () => {
  const release = await loadedAt('2026-12-10T00:00:00.000Z', span(0, 10));
  const committed = await loadedAt('2026-12-01T00:00:00.000Z', span(100, 10));
  const r = await run(release, { amadoraOsm: broken() }, { committed });
  expect(ids(r)).toEqual(ids(release));
  expect(r.coverage.sources.amadoraOsm.keptFrom).toBeUndefined();
  expect(state(r).lastGood.at).toBe('2026-12-10T00:00:00.000Z');
});

test('newer committed rows are refused below half of the previous ones, after the usual checks', async () => {
  const release = await loadedAt('2026-12-01T00:00:00.000Z', span(0, 10));
  const few = await loadedAt('2026-12-10T00:00:00.000Z', span(100, 4));
  expect(ids(await run(release, { amadoraOsm: broken() }, { committed: few }))).toEqual(ids(release));
  // Rows the current rules withhold do not count towards the half.
  const full = await loadedAt('2026-12-10T00:00:00.000Z', span(100, 10));
  const spoiled = { ...full, places: full.places.map((p, i) => (i < 6 ? { ...p, name: `Rua ${i}` } : p)) };
  expect(ids(await run(release, { amadoraOsm: broken() }, { committed: spoiled }))).toEqual(ids(release));
  const empty = { ...full, places: [] };
  expect(ids(await run(release, { amadoraOsm: broken() }, { committed: empty }))).toEqual(ids(release));
});

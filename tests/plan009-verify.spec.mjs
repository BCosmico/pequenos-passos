// Independent verification of plan 009 ("Verification and rollout") written from the plan and design only.
// Public module APIs with fakes; UI and artifact checks against the committed, regenerated public/data.
import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditPlaces } from '../scripts/audit.mjs';
import {
  PUBLIC_ROW_KEYS, CatalogueError, PublicSafetyError, applyMappings, assertPublicSafe, assertUniqueIds, catalogueRows,
  fromTables, loadCatalogue, loadRegister, toTables,
} from '../scripts/catalogue.mjs';
import { runPipeline } from '../scripts/pipeline.mjs';
import { RecoveryError, decideSource, resolvePrevious, verifyRelease } from '../scripts/recovery.mjs';
import { catalogue as buildCat, register as buildReg } from './fixtures/verify/build.mjs';
import { openPanel, openSearch } from './fixtures/plan012.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const rd = (p) => readFileSync(join(ROOT, p));
const rdJson = (p) => JSON.parse(rd(p).toString('utf8'));
const sha = (b) => createHash('sha256').update(b).digest('hex');

// ------------------------------------------------------------------------------------------------
// Harness: fake feeds, fake GitHub API and fake Pages site

const SITE = 'https://site.example.invalid/pp/';
const NOWS = (i) => `2026-12-${String(10 + i).padStart(2, '0')}T05:20:00.000Z`;
const EMPTY_REG = { schema: 1, sources: {} };
const noEvents = async () => ({ events: [], pagesOk: 1, pagesFailed: 0 });
const feedRow = (n, source = 'feedX', over = {}) => ({
  id: `lx-pi-${n}`, name: `Parque Infantil ${n}`, address: null, municipality: 'Lisboa', kind: 'playground', setting: 'outdoor',
  ages: [], lat: 38.7 + n / 1e4, lon: -9.1, source, credit: 'Fixture', sourcePage: 'https://example.invalid/p', ...over,
});
const eligibleRows = (from, n, source) => Array.from({ length: n }, (_, i) => feedRow(from + i, source));
const ineligibleRows = (from, n, source) => Array.from({ length: n }, (_, i) => feedRow(from + i, source, { name: `Rua ${from + i}` }));
const feed = (rows) => async () => ({ rows, records: rows.length, license: 'cc-zero' });
const timeout = async () => { throw new Error('timeout'); };

const run = (previous, sources, { runId, i, register = EMPTY_REG, catalogues = [], adapters = {} } = {}) => runPipeline({
  previous, adapters: { sources, events: noEvents, ...adapters }, catalogues, register,
  run: { runId, runAttempt: 1, sha: 'abc', ref: 'refs/heads/main' }, now: NOWS(i),
});

function fakeFetch({ api, site }) {
  const f = async (url) => {
    const u = String(url);
    f.calls.push(u);
    const json = (b, status = 200) => new Response(typeof b === 'string' ? b : JSON.stringify(b), { status });
    if (u.startsWith('https://api.github.com/')) {
      if (!Array.isArray(api)) return json(api.body ?? '', api.status);
      return json({ total_count: api.length, workflow_runs: api.map((id, k) => ({ id, created_at: `2026-12-${String(28 - k).padStart(2, '0')}T05:00:00Z` })) });
    }
    const name = u.replace(`${SITE}data/`, '').replace(/\?.*$/, '');
    const e = typeof site[name] === 'function' ? site[name]() : site[name];
    if (e === undefined) return json('', 404);
    if (typeof e === 'string') return json(e);
    return json(e.body ?? '', e.status);
  };
  f.calls = [];
  return f;
}
const siteOf = (r, over = {}) => ({ ...r.files, ...over });

// What the next clean runner sees after `prev` (run id prevId) was deployed.
async function resolveAfter(prev, prevId, currentId, { committed, env = {}, siteOver = {}, api, attempts = 2 } = {}) {
  let committedRead = 0;
  const p = await resolvePrevious({
    env: { RECOVERY: 'live', GITHUB_REPOSITORY: 'o/r', GITHUB_RUN_ID: String(currentId), SITE_URL: SITE, ...env },
    fetch: fakeFetch({ api: api ?? [prevId], site: siteOf(prev, siteOver) }),
    readCommitted: async () => { committedRead++; return committed ?? { places: [], events: [], coverage: null, release: null }; },
    now: () => new Date(NOWS(0)), sleep: async () => {}, attempts, retryDelayMs: 0,
  });
  p.committedRead = committedRead;
  return p;
}
const ids = (rows, source) => rows.filter((p) => !source || p.source === source).map((p) => p.id).sort();
const src = (r, k = 'feedX') => r.release.sources[k];
const rejectsWith = async (promise, code) => {
  const e = await promise.then(() => null, (err) => err);
  expect(e, 'expected a rejection').not.toBeNull();
  expect(e).toBeInstanceOf(RecoveryError);
  expect(e.code).toBe(code);
};

// ------------------------------------------------------------------------------------------------
test.describe('1. clean runners and recovery across scheduled runs', () => {
  const committedSix = { kind: 'committed', places: eligibleRows(1, 6), events: [], coverage: null, release: null };
  let A;
  test.beforeAll(async () => { A = await run(committedSix, { feedX: feed(eligibleRows(1, 10)) }, { runId: 100, i: 0 }); });

  test('run A published 10 although only 6 are committed', () => {
    expect(A.places).toHaveLength(10);
    expect(src(A)).toMatchObject({ status: 'ok', lastGood: { candidates: 10, eligible: 10 } });
  });

  test('R1-R4: timeout then 4 eligible keep the 10 across both runs (chained manifests); exactly 5 passes; 4 of 10 restores 10', async () => {
    const P1 = await resolveAfter(A, 100, 101, { committed: committedSix });
    expect(P1.kind).toBe('verified-release');
    expect(P1.committedRead).toBe(0); // never falls back to the committed 6
    expect(P1.places).toHaveLength(10);
    const R1 = await run(P1, { feedX: timeout }, { runId: 101, i: 1 });
    expect(ids(R1.places)).toEqual(ids(A.places));
    expect(src(R1)).toMatchObject({ status: 'fallback', consecutiveFailures: 1, lastGood: { candidates: 10, eligible: 10, at: NOWS(0) }, lastFailure: { reason: 'fetch-failed' } });
    expect(R1.coverage.sources.feedX).toMatchObject({ ok: false, keptPrevious: 10, fallbackReason: 'fetch-failed' });
    expect(R1.coverage.previous).toMatchObject({ kind: 'verified-release', runId: '100' });

    const P2 = await resolveAfter(R1, 101, 102, { committed: committedSix });
    const R2 = await run(P2, { feedX: feed(eligibleRows(1, 4)) }, { runId: 102, i: 2 });
    expect(ids(R2.places)).toEqual(ids(A.places)); // 10 retained over both runs
    expect(src(R2)).toMatchObject({ status: 'fallback', consecutiveFailures: 2, lastGood: { candidates: 10, eligible: 10, at: NOWS(0) }, lastFailure: { at: NOWS(2), reason: 'eligible-drop' } });

    // exactly 5 passes the volume check and becomes the new baseline
    const R3 = await run(await resolveAfter(R2, 102, 103), { feedX: feed(eligibleRows(1, 5)) }, { runId: 103, i: 3 });
    expect(R3.places).toHaveLength(5);
    expect(src(R3)).toMatchObject({ status: 'ok', consecutiveFailures: 0, lastFailure: null, lastGood: { candidates: 5, eligible: 5, at: NOWS(3) } });

    // 4 of 10 eligible: restore the prior 10 even though every candidate arrives
    const mixed = [...eligibleRows(1, 4), ...ineligibleRows(100, 6)];
    const R4 = await run(await resolveAfter(R2, 102, 104), { feedX: feed(mixed) }, { runId: 104, i: 4 });
    expect(R4.coverage.sources.feedX.fallbackReason).toBe('eligible-drop');
    expect(ids(R4.places)).toEqual(ids(A.places));
    expect(src(R4)).toMatchObject({ status: 'fallback', consecutiveFailures: 3 });
    expect(src(R4).lastGood).toEqual(src(R2).lastGood);
  });

  test('repeated failures preserve the last good counts and date', async () => {
    let prev = A;
    for (let k = 1; k <= 4; k++) {
      const P = await resolveAfter(prev, 100 + k - 1, 100 + k);
      prev = await run(P, { feedX: k % 2 ? timeout : feed(eligibleRows(1, 3)) }, { runId: 100 + k, i: k });
      expect(src(prev).consecutiveFailures).toBe(k);
      expect(src(prev).lastGood).toEqual({ candidates: 10, eligible: 10, at: NOWS(0), runId: '100' });
      expect(prev.places).toHaveLength(10);
    }
  });

  test('corrupt snapshot (checksum mismatch) fails before any output', async () => {
    const places = A.files['places.json'];
    const tampered = places.replace('Parque Infantil 1', 'Parque Infantil X'); // same length, different bytes
    expect(tampered).not.toBe(places);
    await rejectsWith(resolveAfter(A, 100, 101, { siteOver: { 'places.json': tampered } }), 'checksum-mismatch');
    await rejectsWith(resolveAfter(A, 100, 101, { siteOver: { 'coverage.json': A.files['coverage.json'].slice(0, -5) } }), 'checksum-mismatch');
    await rejectsWith(resolveAfter(A, 100, 101, { siteOver: { 'events.json': { status: 404 } } }), 'checksum-mismatch');
    // verifyRelease directly
    const bytes = Object.fromEntries(Object.keys(A.release.files).map((n) => [n, Buffer.from(A.files[n])])); // every listed file, incl. odbl-extract.json
    expect(() => verifyRelease(A.release, bytes, { id: 100 })).not.toThrow();
    bytes['places.json'] = Buffer.from(tampered);
    expect(() => verifyRelease(A.release, bytes, { id: 100 })).toThrow(/checksum-mismatch/);
    // importer ordering: previous is resolved before any file is written
    const imp = readFileSync(join(ROOT, 'scripts/import.mjs'), 'utf8');
    expect(imp.indexOf('resolvePrevious(')).toBeGreaterThan(-1);
    expect(imp.indexOf('resolvePrevious(')).toBeLessThan(imp.indexOf('writeFile('));
  });

  test('failed deployment: its run is not in the API list, so the older verified release is used', async () => {
    const B = await run(await resolveAfter(A, 100, 101), { feedX: feed(eligibleRows(1, 7)) }, { runId: 101, i: 1 }); // built, deploy failed
    const P = await resolveAfter(A, 100, 102, { api: [100] });
    expect(P.release.runId).toBe('100');
    expect(P.places).toHaveLength(10);
    expect(B.places).toHaveLength(7);
    // A run that reported failure but whose deploy landed (manifest on the site, built on the latest success,
    // all checksums pass) is what parents see, so it is accepted (review finding M2).
    const landed = await resolveAfter(B, 101, 102, { api: [100] });
    expect(landed.release.runId).toBe('101');
    expect(landed.places).toHaveLength(7);
    // ...but not when it was built on anything other than the latest successful run.
    await rejectsWith(resolveAfter(B, 101, 102, { api: [99] }), 'identity-mismatch');
  });

  test('current run is ignored when choosing the latest successful run', async () => {
    const P = await resolveAfter(A, 100, 150, { api: [150, 100] });
    expect(P.release.runId).toBe('100');
  });

  test('an unrelated healthy source advances while another falls back', async () => {
    const base = await run(committedSix, { feedX: feed(eligibleRows(1, 10)), feedY: feed(eligibleRows(1000, 8, 'feedY')) }, { runId: 200, i: 0 });
    const P = await resolveAfter(base, 200, 201);
    const next = await run(P, { feedX: timeout, feedY: feed(eligibleRows(2000, 9, 'feedY')) }, { runId: 201, i: 1 });
    expect(ids(next.places, 'feedX')).toEqual(ids(base.places, 'feedX'));
    expect(ids(next.places, 'feedY')).toEqual(eligibleRows(2000, 9, 'feedY').map((p) => p.id).sort());
    expect(src(next, 'feedX').status).toBe('fallback');
    expect(src(next, 'feedY')).toMatchObject({ status: 'ok', lastGood: { candidates: 9, eligible: 9, at: NOWS(1) } });
  });

  test('bootstrap, legacy flag on and off, api and site unreachable', async () => {
    const base = { RECOVERY: 'live', GITHUB_REPOSITORY: 'o/r', GITHUB_RUN_ID: '300', SITE_URL: SITE };
    const common = { readCommitted: async () => ({ places: [feedRow(1)], events: [], coverage: null, release: null }), sleep: async () => {}, attempts: 2, retryDelayMs: 0 };
    const boot = await resolvePrevious({ env: base, fetch: fakeFetch({ api: [], site: {} }), ...common });
    expect(boot.kind).toBe('committed-bootstrap');
    const legacySite = { 'places.json': JSON.stringify([feedRow(1), feedRow(2)]), 'events.json': '[]', 'coverage.json': '{"sources":{}}' };
    await rejectsWith(resolvePrevious({ env: base, fetch: fakeFetch({ api: [299], site: legacySite }), ...common }), 'inconsistent');
    const leg = await resolvePrevious({ env: { ...base, ALLOW_LEGACY_LIVE: '1' }, fetch: fakeFetch({ api: [299], site: legacySite }), ...common });
    expect(leg.kind).toBe('legacy-live');
    expect(leg.places).toHaveLength(2);
    await rejectsWith(resolvePrevious({ env: base, fetch: fakeFetch({ api: { status: 500 }, site: {} }), ...common }), 'api-unreachable');
    await rejectsWith(resolvePrevious({ env: base, fetch: fakeFetch({ api: { status: 200, body: 'not json' }, site: {} }), ...common }), 'api-unreachable');
    await rejectsWith(resolvePrevious({ env: base, fetch: fakeFetch({ api: [299], site: { 'release.json': { status: 503 } } }), ...common }), 'site-unreachable');
    const off = await resolvePrevious({ env: { ...base, RECOVERY: 'committed' }, fetch: () => { throw new Error('no network expected'); }, ...common });
    expect(off.kind).toBe('committed');
  });

  test('thresholds on eligible and candidates: 4/5/10, either side of 50%', () => {
    const prior = { lastGood: { candidates: 10, eligible: 10, at: NOWS(0), runId: '1' }, consecutiveFailures: 0, lastFailure: null };
    const d = (candidates, eligible) => decideSource({ prior, candidates, eligible, now: NOWS(1) });
    expect(d(10, 4)).toMatchObject({ action: 'fallback', reason: 'eligible-drop' });
    expect(d(10, 5).action).toBe('advance');
    expect(d(5, 5).action).toBe('advance');
    expect(d(4, 4)).toMatchObject({ action: 'fallback', reason: 'eligible-drop' });
    expect(d(10, 10).action).toBe('advance');
    const wide = { lastGood: { candidates: 20, eligible: 10 } };
    expect(decideSource({ prior: wide, candidates: 9, eligible: 9, now: NOWS(1) })).toMatchObject({ action: 'fallback', reason: 'candidate-drop' });
    expect(decideSource({ prior: wide, candidates: 10, eligible: 10, now: NOWS(1) }).action).toBe('advance');
    expect(decideSource({ prior, fetchError: new Error('x'), now: NOWS(1) })).toMatchObject({ action: 'fallback', reason: 'fetch-failed' });
    expect(decideSource({ prior: null, candidates: 1, eligible: 1, now: NOWS(1) }).action).toBe('advance');
  });

  test('first run without prior and a failing feed publishes nothing and records the failure', async () => {
    const r = await run({ kind: 'committed', places: [], events: [], coverage: null, release: null }, { feedX: timeout }, { runId: 1, i: 0 });
    expect(r.places).toHaveLength(0);
    expect(r.release.sources.feedX.consecutiveFailures).toBe(1);
  });
});

// ------------------------------------------------------------------------------------------------
test.describe('2. catalogue: mixed evidence, conflicts, merges, withdrawal, restricted material', () => {
  const REG = buildReg();
  const none = { kind: 'committed', places: [], events: [], coverage: null, release: null };
  const feedAdapter = (rows = [feedRow(900, 'feedX', { name: 'Parque Infantil Outro', lat: 38.5, lon: -9.0 })]) => ({ feedX: feed(rows) });
  const go = (previous, over = {}) => run(previous, feedAdapter(over.feedRows), {
    runId: over.runId ?? 1, i: over.i ?? 0, register: over.register ?? REG, catalogues: [over.cat ?? buildCat()],
  });
  const zv = (r) => r.places.filter((p) => p.source === 'zvOsm');
  let first;
  test.beforeAll(async () => { first = await go(none); });

  test('withheld reasons reconcile with the published rows', () => {
    expect(ids(zv(first))).toEqual(['zv-jd-1', 'zv-pi-2', 'zv-pi-3']);
    expect(first.coverage.sources.zvOsm.withheld).toEqual({
      'zv-pi-1': 'duplicate-of:lx-pi-900', 'zv-pi-4': 'outside-municipality', 'zv-pi-5': 'invalid',
      'zv-pi-6': 'no-reusable-coordinates', 'zv-jd-2': 'withdrawn',
    });
    const c = first.coverage.sources.zvOsm;
    expect(c.kept + Object.keys(c.withheld).length).toBe(c.records);
  });

  test('mixed evidence: location cleared, restricted age and setting claims stay unknown', () => {
    const r = first.places.find((p) => p.id === 'zv-pi-2');
    expect(r.ages).toEqual([]);
    expect(r.setting).toBe('unknown');
    expect(r.licences).toEqual(['ODbL-1.0']);
    expect(r.credit).toBe('Verify OSM (ODbL)');
    expect(JSON.stringify(r)).not.toMatch(/council|Council|toddler/);
  });

  test('conflicting claims are flagged and never overwrite the feed row', () => {
    const feedIn = feedRow(900, 'feedX', { name: 'Parque Infantil Outro', lat: 38.5, lon: -9.0 });
    const out = first.places.find((p) => p.id === 'lx-pi-900');
    expect(out).toEqual({ ...feedIn, thumb: 'playground' });
    expect(first.coverage.sources.zvOsm.review).toEqual(expect.arrayContaining([
      { id: 'zv-pi-1', field: 'name', with: 'lx-pi-900' }, { id: 'zv-pi-1', field: 'location', with: 'lx-pi-900' },
    ]));
  });

  test('repeated merges are idempotent and IDs are stable across repeated imports', async () => {
    const reg = loadRegister(REG);
    const cat = loadCatalogue(buildCat(), reg);
    const rows = catalogueRows(cat, reg, { now: NOWS(0) }).rows;
    const feeds = [feedRow(900)];
    const m1 = applyMappings(rows, feeds, cat.mappings);
    const m2 = applyMappings(rows, feeds, cat.mappings);
    expect(m2).toEqual(m1);
    expect(applyMappings(m1.rows.filter((r) => r.catalogue), feeds, cat.mappings).rows).toEqual(m1.rows);
    const second = await go(none);
    expect(second.files).toEqual(first.files);
    const chained = await go({ kind: 'verified-release', places: first.places, events: first.events, coverage: first.coverage, release: first.release }, { i: 0, runId: 1 });
    expect(chained.files['places.json']).toBe(first.files['places.json']);
  });

  test('independently reviewed facts survive a feed refresh', async () => {
    const prev = { kind: 'verified-release', places: first.places, events: first.events, coverage: first.coverage, release: first.release };
    const refreshed = await go(prev, { feedRows: [feedRow(901), feedRow(902)], runId: 2, i: 1 });
    for (const id of ['zv-pi-2', 'zv-pi-3', 'zv-jd-1']) expect(refreshed.places.find((p) => p.id === id)).toEqual(first.places.find((p) => p.id === id));
    const p3 = refreshed.places.find((p) => p.id === 'zv-pi-3');
    expect(p3.equipment).toEqual(['baloiços']);
    expect(p3.licences).toEqual(['CC-BY-4.0', 'ODbL-1.0']);
    expect(p3.credit).toBe('Verify OSM (ODbL); Verify Operator (CC BY 4.0)');
  });

  test('withdrawal of permission: register flips to withdrawn or quarantined, rows are withheld and not resurrected', async () => {
    const prev = { kind: 'verified-release', places: first.places, events: first.events, coverage: first.coverage, release: first.release };
    for (const status of ['withdrawn', 'quarantined']) {
      const reg = buildReg();
      reg.sources.zvOsm.status = status;
      reg.sources.zvOsm.reason = 'permission withdrawn';
      const r = await go(prev, { register: reg, runId: 3, i: 2 });
      expect(zv(r), status).toHaveLength(0);
      expect(r.places.some((p) => p.licences?.includes('ODbL-1.0'))).toBe(false);
      expect(r.release.sources.zvOsm.status).toBe('fallback');
      expect(Object.values(r.coverage.sources.zvOsm.withheld)).toContain(status === 'withdrawn' ? 'source-withdrawn' : 'source-quarantined');
    }
    // the CC BY operator turning restricted removes only what needs it? the rows carry both licences, so they go too
    const reg2 = buildReg();
    reg2.sources.zvOp.status = 'withdrawn';
    const r2 = await go(prev, { register: reg2, runId: 4, i: 3 });
    expect(JSON.stringify(r2.places)).not.toContain('CC-BY-4.0');
  });

  test('withdrawn IDs are not resurrected by the fallback', async () => {
    const prev = { kind: 'verified-release', places: first.places, events: first.events, coverage: first.coverage, release: first.release };
    const cat = buildCat();
    cat.withdrawn = [{ id: 'zv-pi-2', at: '2026-12-18', reason: 'closed' }, { id: 'zv-pi-3', at: '2026-12-18', reason: 'closed' }];
    const r = await go(prev, { cat, runId: 5, i: 4 }); // 1 of 3 eligible: a drop, fallback
    expect(r.release.sources.zvOsm.status).toBe('fallback');
    expect(ids(zv(r))).toEqual(['zv-jd-1']);
  });

  test('invalid catalogue falls back to prior rows; duplicate and out-of-sequence IDs are rejected', async () => {
    const prev = { kind: 'verified-release', places: first.places, events: first.events, coverage: first.coverage, release: first.release };
    const bad = buildCat();
    bad.places.push(structuredClone(bad.places[0]));
    expect(() => loadCatalogue(bad, loadRegister(REG))).toThrow(CatalogueError);
    const r = await go(prev, { cat: bad, runId: 6, i: 5 });
    expect(r.release.sources.zvOsm).toMatchObject({ status: 'fallback', lastFailure: { reason: 'catalogue-invalid' } });
    expect(ids(zv(r))).toEqual(['zv-jd-1', 'zv-pi-2', 'zv-pi-3']);
    const over = buildCat();
    over.places[0].id = 'zv-pi-9';
    expect(() => loadCatalogue(over, loadRegister(REG))).toThrow(/idSeq/);
  });

  test('invalid coordinates in the catalogue: non-numeric, out of range, missing, outside the box', () => {
    const reg = loadRegister(REG);
    const cat = buildCat();
    cat.places[0].values.lat = '38.7';
    cat.places[1].values.lon = 181;
    cat.places[2].values.lat = Number.NaN; // serialises to null in JSON, here it stays NaN
    const out = catalogueRows(loadCatalogue(cat, reg), reg, { now: NOWS(0) });
    expect(out.withheld['zv-pi-1']).toBe('invalid');
    expect(out.withheld['zv-pi-2']).toBe('invalid');
    expect(out.withheld['zv-pi-3']).toBe('invalid');
    expect(out.withheld['zv-pi-4']).toBe('outside-municipality');
    expect(out.withheld['zv-pi-5']).toBe('invalid');
    expect(out.withheld['zv-pi-6']).toBe('no-reusable-coordinates');
  });

  test('duplicate IDs across feeds or within a feed never publish', async () => {
    const dup = [feedRow(1), feedRow(1)];
    const r = await run(none, { feedX: feed(dup) }, { runId: 1, i: 0 });
    expect(r.places).toHaveLength(0);
    expect(r.coverage.sources.feedX.ok).toBe(false);
    await expect(run(none, { feedX: feed([feedRow(1)]), feedY: feed([feedRow(1, 'feedY')]) }, { runId: 1, i: 0 })).rejects.toThrow(/duplicate place ID/);
    expect(() => assertUniqueIds([{ id: 'a-1' }, { id: 'a-1' }])).toThrow();
    expect(() => auditPlaces([feedRow(1), feedRow(1)])).toThrow();
    // a feed row cannot self-declare reviewed
    const sneaky = auditPlaces([feedRow(7, 'feedX', { name: 'Rua sem prova', reviewed: true, catalogue: 1 })]);
    expect(Object.values(sneaky.withheld)).toEqual(['play-unverified']);
  });

  test('restricted fields and hosts cannot appear in public outputs', async () => {
    const reg = loadRegister(REG);
    const e1 = buildCat();
    e1.evidence['ev-council'].url = 'https://council.example.invalid/x';
    expect(() => loadCatalogue(e1, reg)).toThrow(/restricted host/);
    const e2 = buildCat();
    e2.places[0].values.phone = '123';
    expect(() => loadCatalogue(e2, reg)).toThrow(/public field/);
    const e3 = buildCat();
    e3.places[0].internalNote = 'private';
    expect(() => loadCatalogue(e3, reg)).toThrow(/unknown key/);
    const rows = [feedRow(1)];
    expect(() => assertPublicSafe([{ ...rows[0], privateNote: 'x' }], reg)).toThrow(PublicSafetyError);
    expect(() => assertPublicSafe([{ ...rows[0], note: 'see https://council.example.invalid/x' }], reg)).toThrow(PublicSafetyError);
    expect(() => assertPublicSafe([{ ...rows[0], licences: ['non-profit-only'] }], reg)).toThrow(PublicSafetyError);
    // every produced key is public, and no evidence or review text leaks into any output file
    for (const p of first.places) for (const k of Object.keys(p)) expect(PUBLIC_ROW_KEYS).toContain(k);
    for (const p of zv(first)) {
      const allowed = ['id', 'name', 'address', 'municipality', 'kind', 'setting', 'ages', 'lat', 'lon', 'source', 'credit', 'sourcePage', 'licences', 'catalogue', 'thumb', 'equipment'];
      for (const k of Object.keys(p)) expect(allowed, `${p.id}.${k}`).toContain(k);
    }
    for (const text of [first.files['places.json'], first.files['events.json']]) {
      expect(text).not.toMatch(/council\.example|Synthetic\.|rejected|reviewed"/);
    }
    // a prior row smuggling a restricted host through the fallback is refused, not published
    const poisoned = first.places.map((p) => (p.id === 'zv-pi-2' ? { ...p, note: 'http://council.example.invalid/leak' } : p));
    const bad = buildCat();
    bad.places.push(structuredClone(bad.places[0]));
    await expect(go({ kind: 'verified-release', places: poisoned, events: [], coverage: first.coverage, release: first.release }, { cat: bad, runId: 7, i: 6 })).rejects.toThrow(PublicSafetyError);
  });

  test('round trip through the portable tables keeps IDs, aliases, evidence and public fields', () => {
    const reg = loadRegister(REG);
    const cat = loadCatalogue(buildCat(), reg);
    cat.aliases = { 'zv-pi-2': 'zv-pi-3' };
    cat.withdrawn = [{ id: 'zv-pi-8', at: '2026-12-18', reason: 'x' }];
    expect(fromTables(toTables(cat, reg))).toEqual(cat);
  });
});

// ------------------------------------------------------------------------------------------------
test.describe('5. committed artifacts', () => {
  const places = rdJson('public/data/places.json');
  const cov = rdJson('public/data/coverage.json');
  const amadora = places.filter((p) => p.municipality === 'Amadora');
  const cat = rdJson('data/catalogue/amadora.json');
  const ALLOWED = ['id', 'name', 'address', 'municipality', 'kind', 'setting', 'ages', 'lat', 'lon', 'source', 'credit', 'sourcePage', 'licences', 'catalogue', 'thumb', 'equipment', 'ageNote', 'website', 'note', 'updated'];

  test('published and withheld counts reconcile by reason', () => {
    let total = 0;
    for (const [key, c] of Object.entries(cov.sources)) {
      if (key === 'events') continue;
      const published = places.filter((p) => p.source === key).length;
      expect(published, `${key} published vs kept`).toBe(c.ok ? c.kept : c.keptPrevious);
      expect(c.kept + Object.keys(c.withheld).length, `${key} kept+withheld vs records`).toBe(c.records);
      const placed = new Set(places.map((p) => p.id));
      for (const id of Object.keys(c.withheld)) expect(placed.has(id), `${id} is withheld yet published`).toBe(false);
      for (const r of Object.values(c.withheld)) expect(typeof r).toBe('string');
      total += published;
    }
    expect(total).toBe(places.length);
    expect(cov.sources.amadoraOsm).toMatchObject({ ok: true, records: 36, kept: 36, withheld: {}, status: 'ok' });
    expect(new Set(places.map((p) => p.id)).size).toBe(places.length);
  });

  test('every Amadora row: inside the box, no ages, ODbL, credited, only allow-listed keys', () => {
    expect(amadora).toHaveLength(36);
    const b = cat.bbox;
    for (const p of amadora) {
      expect(p.lon, p.id).toBeGreaterThanOrEqual(b.minLon);
      expect(p.lon, p.id).toBeLessThanOrEqual(b.maxLon);
      expect(p.lat, p.id).toBeGreaterThanOrEqual(b.minLat);
      expect(p.lat, p.id).toBeLessThanOrEqual(b.maxLat);
      expect(p.ages, p.id).toEqual([]);
      expect(p.licences, p.id).toEqual(['ODbL-1.0']);
      expect(p.credit?.length, p.id).toBeGreaterThan(0);
      expect(p.id).toMatch(/^am-(pi|jd|bb|mu)-\d+$/);
      expect(p.sourcePage).toMatch(/^https:\/\/www\.openstreetmap\.org\/(way|relation|node)\/\d+$/);
      for (const k of Object.keys(p)) expect(ALLOWED, `${p.id}.${k}`).toContain(k);
      expect(p.ageNote ?? null, p.id).toBeNull();
    }
    expect(new Set(amadora.map((p) => `${p.lat},${p.lon}`)).size).toBe(36);
    expect(cat.places.filter((p) => p.status === 'active').map((p) => p.id).sort()).toEqual(amadora.map((p) => p.id).sort());
  });

  test('odbl-extract.json equals the ODbL rows of places.json and carries its notices', () => {
    const x = rdJson('public/data/odbl-extract.json');
    expect(x.rows).toEqual(places.filter((p) => p.licences?.includes('ODbL-1.0')));
    expect(x.licence).toBe('ODbL-1.0');
    expect(x.licenceUrl).toMatch(/opendatacommons\.org\/licenses\/odbl/);
    expect(x.attribution).toMatch(/OpenStreetMap/);
    expect(x.method).toBeTruthy();
    expect(Object.keys(x.snapshots)).toEqual([...new Set(x.rows.map((p) => p.source))].sort());
    for (const [key, date] of Object.entries(x.snapshots)) expect(date, key).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(rd('public/data/LICENCE.md').toString()).toMatch(/ODbL/);
  });

  test('release.json hashes match the files and catalogue', () => {
    const rel = rdJson('public/data/release.json');
    expect(rel.schema).toBe(1);
    for (const [name, meta] of Object.entries(rel.files)) {
      const b = rd(`public/data/${name}`);
      expect(sha(b), name).toBe(meta.sha256);
      expect(b.length, name).toBe(meta.bytes);
    }
    expect(rel.files['places.json'].count).toBe(places.length);
    for (const [name, h] of Object.entries(rel.catalogue)) expect(sha(rd(`data/catalogue/${name}`)), name).toBe(h);
    expect(Object.keys(rel.sources).sort()).toEqual(Object.keys(cov.sources).sort());
    expect(JSON.stringify(rel)).not.toMatch(/token|secret/i);
  });

  test('no restricted council host string in public data, catalogue (except the register) or fixtures', () => {
    const walk = (d) => readdirSync(join(ROOT, d)).flatMap((n) => {
      const rel = `${d}/${n}`;
      return statSync(join(ROOT, rel)).isDirectory() ? walk(rel) : [rel];
    });
    const files = [...walk('public/data'), ...walk('data/catalogue'), ...walk('tests/fixtures')].filter((f) => f !== 'data/catalogue/sources.json');
    const hits = files.filter((f) => /cm-amadora\.pt/i.test(rd(f).toString('latin1')));
    expect(hits).toEqual([]);
    expect(rdJson('data/catalogue/sources.json').sources.amadoraCouncil.restrictedHosts.join()).toMatch(/cm-amadora\.pt/);
  });
});

// ------------------------------------------------------------------------------------------------
test.describe('4. UI on the real regenerated data (Pixel 7)', () => {
  const baseline = JSON.parse(execFileSync('git', ['show', 'c8f7ed6:public/data/places.json'], { cwd: ROOT, maxBuffer: 64e6 }).toString('utf8'));
  const current = rdJson('public/data/places.json');
  const by = (rows, m) => rows.filter((p) => p.municipality === m);
  const AM = by(current, 'Amadora');
  const oeiras = by(current, 'Oeiras');
  const T = {
    pt: { hidden: 'ocultos por falta de idade confirmada', none: 'Nenhum resultado com estes filtros', partial: 'Cobertura parcial', oeirasEvents: 'Sem eventos para Oeiras nesta versão.', osm: ['Todos os espaços em Amadora', 'Alguns espaços em Cascais, Lisboa e Oeiras'] },
    en: { hidden: 'hidden: age not confirmed', none: 'No results with these filters', partial: 'Partial coverage', oeirasEvents: 'No events for Oeiras in this version.', osm: ['All places in Amadora', 'Some places in Cascais, Lisboa and Oeiras'] },
  };

  async function open(page, lang, favs) {
    await page.route('**/forecast.json', (r) => r.fulfill({ json: { data: [] } }));
    await page.route('**/tiles.openfreemap.org/**', (r) => r.abort());
    await page.addInitScript(({ lang, favs }) => {
      try {
        if (!localStorage.getItem('lang')) localStorage.setItem('lang', JSON.stringify(lang));
        if (favs && !localStorage.getItem('favs')) localStorage.setItem('favs', JSON.stringify(favs));
      } catch { /* private mode */ }
    }, { lang, favs });
    await page.goto('./');
    await expect(page.locator('.card').first()).toBeVisible();
    await openPanel(page);
  }
  const count = async (page) => Number((await page.locator('#status').innerText()).match(/^(\d+)/)[1]);

  test('baseline: Lisboa and Cascais source fields match the pre-Amadora baseline, Amadora is new', () => {
    expect(by(baseline, 'Amadora')).toHaveLength(0);
    // Museums, libraries and toy libraries from the culture layers came later; the earlier feeds are unchanged.
    const later = new Set(['lisbonMuseums', 'cascaisCulture', 'oeirasCulture']);
    // The zoo and the teaching farm moved from parks to animals; nothing else about them changed.
    const asBefore = (p) => (['lx-jd-4202', 'lx-jd-4233'].includes(p.id) ? { ...p, kind: 'park' } : p);
    for (const m of ['Lisboa', 'Cascais']) expect(by(current, m).filter((p) => p.catalogue !== 1 && !later.has(p.source)).map(({ thumb, ...original }) => asBefore(original))).toEqual(by(baseline, m));
    expect(current).toHaveLength(baseline.length + 243); // 60 playgrounds from plan 014 and 009, the rest from plan 016
  });

  for (const lang of ['pt', 'en']) {
    test.describe(lang, () => {
      test('selector offers Amadora and Oeiras, and municipality counts match the data', async ({ page }) => {
        await open(page, lang);
        // Events add areas from the rest of the country (plan 017).
        expect(await page.locator('#muni option').allTextContents()).toEqual(expect.arrayContaining(['Amadora', 'Cascais', 'Lisboa', 'Oeiras']));
        expect(await count(page)).toBe(current.length);
        for (const m of ['Lisboa', 'Cascais']) {
          await page.selectOption('#muni', m);
          expect(await count(page), m).toBe(by(current, m).length);
          await expect(page.locator('#partial')).toBeHidden();
        }
        await page.selectOption('#muni', 'Amadora');
        expect(await count(page)).toBe(AM.length);
        await expect(page.locator('#partial')).toContainText(T[lang].partial);
        await expect(page.locator('.card')).toHaveCount(AM.length);
        await expect(page.locator('.card .src')).toHaveText(Array(AM.length).fill('OpenStreetMap contributors (ODbL)'));
      });

      test('Oeiras has partial coverage and the footer distinguishes Lisbon’s mixed sources', async ({ page }) => {
        await open(page, lang);
        await page.selectOption('#muni', 'Oeiras');
        expect(await count(page)).toBe(oeiras.length);
        await expect(page.locator('#partial')).toContainText(T[lang].partial);
        await expect(page.getByText(T[lang].oeirasEvents, { exact: true })).toBeVisible();
        const credit = page.locator('#osm-credit');
        for (const label of T[lang].osm) await expect(credit).toContainText(label);
        await expect(credit.locator('a[href="data/LICENCE.md"]')).toBeVisible();
      });

      test('map and list agree, combined filters, empty results, clearing', async ({ page }) => {
        await open(page, lang);
        await page.selectOption('#muni', 'Amadora');
        await page.click('#toggle-map');
        const pins = page.locator('#map path.leaflet-interactive, #map .leaflet-marker-icon');
        await expect(pins).toHaveCount(AM.length);
        await page.selectOption('#kind', 'playground');
        await expect(page.locator('.card')).toHaveCount(AM.filter((p) => p.kind === 'playground').length);
        await expect(pins).toHaveCount(AM.filter((p) => p.kind === 'playground').length);
        const target = AM[0].name;
        await openSearch(page);
        await page.fill('#q', target);
        const expected = AM.filter((p) => p.name.toLowerCase().includes(target.toLowerCase())).length;
        await expect(page.locator('.card')).toHaveCount(expected);
        await expect(pins).toHaveCount(expected);
        await page.selectOption('#kind', 'ludoteca'); // no Amadora toy libraries
        await expect(page.locator('.card')).toHaveCount(0);
        await expect(pins).toHaveCount(0);
        await expect(page.locator('.empty')).toContainText(T[lang].none);
        await openPanel(page);
        await page.click('#indoor');
        await page.click('#clear');
        expect(await count(page)).toBe(current.length);
        for (const sel of ['#muni', '#kind', '#q']) await expect(page.locator(sel)).toHaveValue('');
        await expect(page.locator('#indoor')).toHaveAttribute('aria-pressed', 'false');
      });

      test('an age chip hides and counts every unknown-age Amadora row, even leaving nothing', async ({ page }) => {
        await open(page, lang);
        await page.selectOption('#muni', 'Amadora');
        for (const age of ['baby', 'toddler', 'preschool', 'school']) {
          await page.click(`[data-age=${age}]`);
          expect(await count(page), age).toBe(0);
          await expect(page.locator('#status')).toContainText(`${AM.length} ${T[lang].hidden}`);
          await expect(page.locator('.card')).toHaveCount(0);
          await expect(page.locator('.empty')).toContainText(T[lang].none);
          await page.click(`[data-age=${age}]`);
        }
        await expect(page.locator('.card')).toHaveCount(AM.length);
      });

      test('a saved Amadora place survives reload; existing Lisbon and Cascais favourites still resolve', async ({ page }) => {
        const lx = by(baseline, 'Lisboa')[0];
        const cs = by(baseline, 'Cascais')[0];
        await open(page, lang, [lx.id, cs.id]);
        await page.selectOption('#muni', 'Amadora');
        const heart = page.locator('.card').first().locator('.heart');
        const name = await page.locator('.card h3').first().innerText();
        const savedId = await heart.getAttribute('data-fav');
        expect(savedId).toMatch(/^am-/);
        await heart.click();
        await expect(heart).toHaveAttribute('aria-pressed', 'true');
        await page.selectOption('#muni', ''); // the area is remembered (plan 017)
        await page.reload();
        await expect(page.locator('.card').first()).toBeVisible();
        await page.click('#favs');
        await expect(page.locator('.card')).toHaveCount(3);
        await expect(page.locator('.card .heart[aria-pressed=true]')).toHaveCount(3);
        const shown = await page.locator('.card h3').allInnerTexts();
        for (const n of [lx.name, cs.name, name]) expect(shown).toContain(n);
        const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('favs')));
        expect(stored).toEqual(expect.arrayContaining([lx.id, cs.id, savedId]));
      });
    });
  }
});

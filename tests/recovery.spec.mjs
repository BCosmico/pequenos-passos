import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import {
  DEFAULT_SITE_URL, IDENTITY_ATTEMPTS, IDENTITY_DELAY_MS, RecoveryError, buildRelease, decideSource, nextSourceState, resolvePrevious,
  sha256, verifyRelease,
} from '../scripts/recovery.mjs';
import { env, fakeFetch, makeRelease, siteFrom } from './fixtures/recovery/helpers.mjs';

const NOW = '2026-12-18T05:20:01.000Z';
const good = (c = 10, e = 10) => ({ lastGood: { candidates: c, eligible: e, at: '2026-12-17T05:00:00.000Z', runId: '1' }, consecutiveFailures: 0, lastFailure: null });
const sleeps = () => { const calls = []; const fn = async (ms) => { calls.push(ms); }; fn.calls = calls; return fn; };
const committed = { places: [{ id: 'lx-pi-1' }], events: [], coverage: { sources: {} }, release: null };
const resolve = (extra) => resolvePrevious({ readCommitted: async () => committed, now: NOW, sleep: sleeps(), ...extra });
const code = async (p) => { try { await p; } catch (e) { expect(e).toBeInstanceOf(RecoveryError); return e.code; } return 'no-error'; };

test('thresholds: exactly half passes, one below fails (4 / 5 / 10 against 10)', () => {
  const d = (n, c = n) => decideSource({ prior: good(), candidates: c, eligible: n, now: NOW });
  expect(d(4)).toMatchObject({ action: 'fallback', reason: 'eligible-drop' });
  expect(d(5).action).toBe('advance');
  expect(d(10).action).toBe('advance');
  expect(d(5).state).toMatchObject({ status: 'ok', lastGood: { candidates: 5, eligible: 5, at: NOW }, consecutiveFailures: 0, lastFailure: null });
  // 4 of 10 eligible restores the prior 10 even if all candidates arrive
  expect(d(4, 10)).toMatchObject({ action: 'fallback', reason: 'eligible-drop' });
  // candidates can drop on their own when the stored baselines differ
  expect(decideSource({ prior: good(100, 10), candidates: 49, eligible: 10, now: NOW })).toMatchObject({ action: 'fallback', reason: 'candidate-drop' });
  expect(decideSource({ prior: good(100, 10), candidates: 50, eligible: 10, now: NOW }).action).toBe('advance');
});

test('fallback keeps lastGood and counts consecutive failures; success resets them', () => {
  const f1 = decideSource({ prior: good(), fetchError: new Error('timeout'), now: NOW });
  expect(f1).toMatchObject({ action: 'fallback', reason: 'fetch-failed' });
  expect(f1.state).toEqual({ status: 'fallback', lastGood: good().lastGood, consecutiveFailures: 1, lastFailure: { at: NOW, reason: 'fetch-failed' } });
  const f2 = decideSource({ prior: f1.state, candidates: 4, eligible: 4, now: '2026-12-18T17:00:00.000Z' });
  expect(f2.state.consecutiveFailures).toBe(2);
  expect(f2.state.lastGood).toEqual(good().lastGood);
  expect(decideSource({ prior: f2.state, candidates: 6, eligible: 6, now: NOW, run: { runId: 77 } }).state)
    .toMatchObject({ consecutiveFailures: 0, lastFailure: null, lastGood: { eligible: 6, runId: '77' } });
  expect(decideSource({ prior: good(), fetchError: Object.assign(new Error('x'), { code: 'catalogue-invalid' }), now: NOW }).reason).toBe('catalogue-invalid');
});

test('first run has no baseline; a failing first run publishes nothing and records the failure', () => {
  expect(decideSource({ prior: null, candidates: 3, eligible: 1, now: NOW }).action).toBe('advance');
  const f = decideSource({ prior: null, fetchError: new Error('x'), now: NOW });
  expect(f.state).toMatchObject({ status: 'fallback', lastGood: null, consecutiveFailures: 1 });
  expect(nextSourceState({ prior: null, action: 'advance', candidates: 0, eligible: 0, now: NOW }).lastGood.eligible).toBe(0);
});

test('rebaseline allows a reviewed shrink once, only when later than the last good run', () => {
  const drop = { prior: good(), candidates: 2, eligible: 2, now: NOW };
  expect(decideSource({ ...drop, rebaseline: { date: '2026-12-18', reason: 'rule change' } }).action).toBe('advance');
  expect(decideSource({ ...drop, rebaseline: { date: '2026-12-17', reason: 'old' } }).action).toBe('fallback');
  expect(decideSource({ ...drop, rebaseline: null }).action).toBe('fallback');
});

test('buildRelease hashes the exact bytes and verifyRelease accepts them', () => {
  const r = makeRelease({ runId: 9, places: [{ id: 'a' }], previous: { runId: 8, kind: 'verified-release' } });
  expect(r.release).toMatchObject({ schema: 1, runId: '9', previous: { runId: '8', kind: 'verified-release' } });
  expect(r.release.files['places.json']).toEqual({ sha256: sha256(r.texts['places.json']), bytes: r.texts['places.json'].length, count: 1 });
  expect(r.release.files['coverage.json']).not.toHaveProperty('count');
  expect(() => verifyRelease(r.release, r.texts, { id: 9 })).not.toThrow();
  const withCat = buildRelease({ run: { runId: 1 }, files: {}, catalogue: { 'amadora.json': '{}', 'x.json': null } });
  expect(withCat.catalogue).toEqual({ 'amadora.json': sha256('{}') });
});

test('verifyRelease: manifest problems, identity and checksum mismatches', () => {
  const r = makeRelease({ runId: 9, places: [{ id: 'a' }] });
  const e = (rel, files, id = 9) => { try { verifyRelease(rel, files, { id }); } catch (x) { return x.code; } return 'ok'; };
  expect(e({ ...r.release, schema: 2 }, r.texts)).toBe('manifest-invalid');
  expect(e({ ...r.release, files: { 'places.json': r.release.files['places.json'] } }, r.texts)).toBe('manifest-invalid');
  expect(e(r.release, r.texts, 10)).toBe('identity-mismatch');
  expect(e(r.release, { ...r.texts, 'places.json': '[{"id":"b"}]' })).toBe('checksum-mismatch');
  expect(e(r.release, { ...r.texts, 'places.json': `${r.texts['places.json']} ` })).toBe('checksum-mismatch');
  const { 'events.json': _drop, ...partial } = r.texts;
  expect(e(r.release, partial)).toBe('checksum-mismatch');
  // matching hash but unparseable JSON
  const broken = makeRelease({ runId: 9 });
  broken.release.files['places.json'] = { sha256: sha256('not json'), bytes: 8 };
  expect(e(broken.release, { ...broken.texts, 'places.json': 'not json' })).toBe('checksum-mismatch');
});

test('verified release is preferred over committed data (R1 setup: 10 live rows, 6 committed)', async () => {
  const live = makeRelease({ runId: 400, places: Array.from({ length: 10 }, (_, i) => ({ id: `lx-pi-${i}` })), sources: { s: good() } });
  const fetch = fakeFetch({ api: ['500', 400, 300], site: siteFrom(live) });
  const res = await resolve({ env: env(), fetch });
  expect(res.kind).toBe('verified-release');
  expect(res.places).toHaveLength(10);
  expect(res.release.runId).toBe('400');
  expect(fetch.calls[0]).toContain('/repos/owner-x/repo-x/actions/workflows/refresh.yml/runs?status=success&per_page=10');
  expect(fetch.calls.some((u) => u.includes('release.json?r=500'))).toBe(true);
});

test('failed deploy: the failed run is absent from the API list, so the older release is chosen', async () => {
  const older = makeRelease({ runId: 300, places: [{ id: 'old' }] });
  const failedDeploy = makeRelease({ runId: 400, places: [{ id: 'never-live' }] });
  void failedDeploy; // its manifest never went live; the site still serves run 300
  const res = await resolve({ env: env(), fetch: fakeFetch({ api: [300, 200], site: siteFrom(older) }) });
  expect(res.release.runId).toBe('300');
  expect(res.places).toEqual([{ id: 'old' }]);
});

test('the current run is never its own previous', async () => {
  const older = makeRelease({ runId: 300 });
  const res = await resolve({ env: env({ GITHUB_RUN_ID: '500' }), fetch: fakeFetch({ api: [500, 300], site: siteFrom(older) }) });
  expect(res.release.runId).toBe('300');
});

test('corrupt snapshot: a checksum mismatch fails with no output', async () => {
  const live = makeRelease({ runId: 400, places: [{ id: 'a' }] });
  const tampered = siteFrom(live, { 'places.json': '[{"id":"tampered"}]' });
  expect(await code(resolve({ env: env(), fetch: fakeFetch({ api: [400], site: tampered }) }))).toBe('checksum-mismatch');
  const missing = siteFrom(live); delete missing['events.json'];
  expect(await code(resolve({ env: env(), fetch: fakeFetch({ api: [400], site: missing }) }))).toBe('checksum-mismatch');
});

test('identity mismatch retries 4 times 45 s apart, then fails; a late propagation succeeds', async () => {
  expect([IDENTITY_ATTEMPTS, IDENTITY_DELAY_MS]).toEqual([4, 45000]);
  const stale = makeRelease({ runId: 300 });
  const sleep = sleeps();
  expect(await code(resolve({ env: env(), sleep, fetch: fakeFetch({ api: [400, 300], site: siteFrom(stale) }) }))).toBe('identity-mismatch');
  // 4 manifest fetches, 3 waits (plus none for files)
  expect(sleep.calls).toEqual([45000, 45000, 45000]);
  const fresh = makeRelease({ runId: 400, places: [{ id: 'new' }] });
  const sleep2 = sleeps();
  const site = siteFrom(fresh, { 'release.json': (n) => (n < 3 ? JSON.stringify(stale.release) : JSON.stringify(fresh.release)) });
  const res = await resolve({ env: env(), sleep: sleep2, fetch: fakeFetch({ api: [400, 300], site }) });
  expect(res.release.runId).toBe('400');
  expect(sleep2.calls).toEqual([45000, 45000]);
});

test('api-unreachable: non-200, network error and malformed JSON all fail', async () => {
  expect(await code(resolve({ env: env(), fetch: fakeFetch({ api: { status: 403, body: 'rate limited' } }) }))).toBe('api-unreachable');
  expect(await code(resolve({ env: env(), fetch: fakeFetch({ api: { status: 200, body: '<html>' } }) }))).toBe('api-unreachable');
  expect(await code(resolve({ env: env(), fetch: fakeFetch({ api: { status: 200, body: '{"workflow_runs":3}' } }) }))).toBe('api-unreachable');
  expect(await code(resolve({ env: env(), fetch: async () => { throw new Error('ECONNRESET'); } }))).toBe('api-unreachable');
});

test('site-unreachable: 5xx and network errors fail instead of falling back; a non-JSON manifest is manifest-invalid', async () => {
  const api = [400];
  expect(await code(resolve({ env: env(), fetch: fakeFetch({ api, site: { 'release.json': { status: 503 } } }) }))).toBe('site-unreachable');
  expect(await code(resolve({ env: env(), fetch: fakeFetch({ api, site: { 'release.json': '<html>oops</html>' } }) }))).toBe('manifest-invalid');
  const live = makeRelease({ runId: 400 });
  expect(await code(resolve({ env: env(), fetch: fakeFetch({ api, site: siteFrom(live, { 'events.json': { status: 502 } }) }) }))).toBe('site-unreachable');
});

test('manifest-invalid for a schema the importer does not know', async () => {
  const live = makeRelease({ runId: 400 });
  const site = siteFrom(live, { 'release.json': JSON.stringify({ ...live.release, schema: 7 }) });
  expect(await code(resolve({ env: env(), fetch: fakeFetch({ api: [400], site }) }))).toBe('manifest-invalid');
});

test('bootstrap: no earlier successful run uses committed data only when the live site is empty too', async () => {
  const fetch = fakeFetch({ api: [500] }); // only the current run; the site answers 404 for everything
  const res = await resolve({ env: env(), fetch });
  expect(res.kind).toBe('committed-bootstrap');
  expect(res.places).toEqual(committed.places);
  expect(fetch.calls.filter((u) => u.includes('/data/')).map((u) => u.replace(/^.*\/data\//, '').replace(/\?.*/, '')).sort()).toEqual(['places.json', 'release.json']);
  expect((await resolve({ env: env(), fetch: fakeFetch({ api: [] }) })).kind).toBe('committed-bootstrap');
  expect((await resolve({ env: env(), fetch: fakeFetch({ api: [], site: { 'release.json': { status: 410 }, 'places.json': { status: 410 } } }) })).kind).toBe('committed-bootstrap');
});

test('M1: an empty run list never lets committed data overwrite a live site (runs purged, repo renamed)', async () => {
  const live = makeRelease({ runId: 400, places: [{ id: 'live-new' }] });
  // manifest live, or only the data file live: both are refused
  expect(await code(resolve({ env: env(), fetch: fakeFetch({ api: [], site: siteFrom(live) }) }))).toBe('inconsistent');
  expect(await code(resolve({ env: env(), fetch: fakeFetch({ api: [500], site: { 'places.json': '[{"id":"x"}]' } }) }))).toBe('inconsistent');
  expect(await code(resolve({ env: env(), fetch: fakeFetch({ api: [], site: { 'release.json': '{}' } }) }))).toBe('inconsistent');
  // an unreachable site is not an empty site
  expect(await code(resolve({ env: env(), fetch: fakeFetch({ api: [], site: { 'release.json': { status: 503 } } }) }))).toBe('site-unreachable');
  expect(await code(resolve({ env: env(), fetch: fakeFetch({ api: [], site: { 'places.json': { status: 502 } } }) }))).toBe('site-unreachable');
});

test('M2: the latest run is the one started last, so a re-run of an older run is recognised', async () => {
  const rerun = makeRelease({ runId: 300, places: [{ id: 'rerun' }] });
  const api = [
    { id: 400, created_at: '2026-12-16T05:00:00Z', run_started_at: '2026-12-16T05:00:00Z' },
    { id: 300, created_at: '2026-12-15T05:00:00Z', run_started_at: '2026-12-17T09:00:00Z' }, // re-run of 300, started later
  ];
  const res = await resolve({ env: env(), fetch: fakeFetch({ api, site: siteFrom(rerun) }) });
  expect(res.release.runId).toBe('300');
  expect(res.kind).toBe('verified-release');
  // updated_at then created_at are the fallbacks
  const api2 = [{ id: 400, created_at: '2026-12-16T05:00:00Z' }, { id: 300, created_at: '2026-12-15T05:00:00Z', updated_at: '2026-12-17T09:00:00Z' }];
  expect((await resolve({ env: env(), fetch: fakeFetch({ api: api2, site: siteFrom(rerun) }) })).release.runId).toBe('300');
});

test('M2: a deploy that reported failure but landed is accepted only when built on the latest success and fully verified', async () => {
  const landed = makeRelease({ runId: 450, places: [{ id: 'landed' }], previous: { runId: 300, kind: 'verified-release' } });
  const res = await resolve({ env: env(), fetch: fakeFetch({ api: [300, 200], site: siteFrom(landed) }) });
  expect(res).toMatchObject({ kind: 'verified-release', places: [{ id: 'landed' }] });
  expect(res.release.runId).toBe('450');
  expect(res.note).toContain('450');
  // built on something else: still a mismatch, after the full retry budget
  const sleep = sleeps();
  const other = makeRelease({ runId: 450, previous: { runId: 200, kind: 'verified-release' } });
  expect(await code(resolve({ env: env(), sleep, fetch: fakeFetch({ api: [300, 200], site: siteFrom(other) }) }))).toBe('identity-mismatch');
  expect(sleep.calls).toEqual([45000, 45000, 45000]);
  // a run that IS in the success list but is not the latest is never accepted this way
  const older = makeRelease({ runId: 200, previous: { runId: 300, kind: 'verified-release' } });
  expect(await code(resolve({ env: env(), sleep: sleeps(), fetch: fakeFetch({ api: [300, 200], site: siteFrom(older) }) }))).toBe('identity-mismatch');
  // checksums still decide
  const bad = siteFrom(landed, { 'places.json': '[{"id":"tampered"}]' });
  expect(await code(resolve({ env: env(), sleep: sleeps(), fetch: fakeFetch({ api: [300, 200], site: bad }) }))).toBe('checksum-mismatch');
});

test('M2: run attempts are compared only when both sides report one', async () => {
  const a1 = makeRelease({ runId: 300 });
  a1.release.runAttempt = 1;
  const site = { ...siteFrom(a1), 'release.json': JSON.stringify(a1.release) };
  const withAttempt = (n) => [{ id: 300, created_at: '2026-12-15T05:00:00Z', ...(n && { run_attempt: n }) }];
  expect((await resolve({ env: env(), fetch: fakeFetch({ api: withAttempt(1), site }) })).release.runId).toBe('300');
  expect((await resolve({ env: env(), fetch: fakeFetch({ api: withAttempt(null), site }) })).release.runId).toBe('300'); // API silent
  expect(await code(resolve({ env: env(), sleep: sleeps(), fetch: fakeFetch({ api: withAttempt(2), site }) }))).toBe('identity-mismatch');
  delete a1.release.runAttempt; // manifest silent
  const site2 = { ...siteFrom(a1), 'release.json': JSON.stringify(a1.release) };
  expect((await resolve({ env: env(), fetch: fakeFetch({ api: withAttempt(2), site: site2 }) })).release.runId).toBe('300');
});

test('M3/M4: RECOVERY=committed in CI is a loud manual override and is recorded as committed-override', async () => {
  const fetch = async () => { throw new Error('must not fetch'); };
  const logs = [];
  const res = await resolve({ env: { RECOVERY: 'committed', GITHUB_ACTIONS: 'true' }, fetch, log: (m) => logs.push(m) });
  expect(res).toMatchObject({ kind: 'committed-override', places: committed.places });
  expect(logs).toHaveLength(1);
  expect(logs[0]).toContain('MANUAL OVERRIDE: using committed data as previous');
  // off CI the same setting is the ordinary local mode, with no warning
  const quiet = [];
  expect((await resolve({ env: { RECOVERY: 'committed' }, fetch, log: (m) => quiet.push(m) })).kind).toBe('committed');
  expect(quiet).toEqual([]);
});

test('M3/M4: the workflow offers a recovery choice on manual runs and defaults every other trigger to live', async () => {
  const yml = await readFile(new URL('../.github/workflows/refresh.yml', import.meta.url), 'utf8');
  expect(yml).toMatch(/workflow_dispatch:\s+inputs:\s+recovery:/);
  expect(yml).toMatch(/type: choice/);
  expect(yml).toMatch(/options: \[live, committed\]/);
  expect(yml).toMatch(/default: live/);
  expect(yml).toContain("RECOVERY: ${{ inputs.recovery || 'live' }}");
  expect(yml).not.toMatch(/RECOVERY: live\s*$/m);
});

test('S6: the one-time legacy migration flag is gone from the workflow (removed after run 50124487918 verified)', async () => {
  const yml = await readFile(new URL('../.github/workflows/refresh.yml', import.meta.url), 'utf8');
  expect(yml).not.toContain('ALLOW_LEGACY_LIVE');
});

test('Minor 7: a stale data file beside a fresh manifest is retried inside the same budget', async () => {
  const live = makeRelease({ runId: 400, places: [{ id: 'fresh' }] });
  const sleep = sleeps();
  const site = siteFrom(live, { 'places.json': (n) => (n < 3 ? '[{"id":"stale"}]' : live.texts['places.json']) });
  const res = await resolve({ env: env(), sleep, fetch: fakeFetch({ api: [400], site }) });
  expect(res.places).toEqual([{ id: 'fresh' }]);
  expect(sleep.calls).toEqual([45000, 45000]);
  // a file that never matches fails after the whole budget (4 tries, 3 waits), not on the first mismatch
  const never = sleeps();
  expect(await code(resolve({ env: env(), sleep: never, fetch: fakeFetch({ api: [400], site: siteFrom(live, { 'places.json': '[{"id":"stale"}]' }) }) }))).toBe('checksum-mismatch');
  expect(never.calls).toEqual([45000, 45000, 45000]);
  // mixed stale manifest then stale file shares the same budget
  const stale = makeRelease({ runId: 300 });
  const mixed = siteFrom(live, { 'release.json': (n) => (n < 2 ? JSON.stringify(stale.release) : JSON.stringify(live.release)), 'places.json': (n) => (n < 2 ? '[]' : live.texts['places.json']) });
  const budget = sleeps();
  const r = await resolve({ env: env(), sleep: budget, fetch: fakeFetch({ api: [400], site: mixed }) });
  expect(r.release.runId).toBe('400');
  expect(budget.calls.length).toBeLessThanOrEqual(3);
});

test('legacy migration: manifest-less live site works only with ALLOW_LEGACY_LIVE=1', async () => {
  const legacy = { 'places.json': '[{"id":"live-1"}]', 'events.json': '[]', 'coverage.json': '{"sources":{}}' };
  const on = await resolve({ env: env({ ALLOW_LEGACY_LIVE: '1' }), fetch: fakeFetch({ api: [400], site: legacy }) });
  expect(on).toMatchObject({ kind: 'legacy-live', places: [{ id: 'live-1' }], release: null });
  expect(await code(resolve({ env: env(), fetch: fakeFetch({ api: [400], site: legacy }) }))).toBe('inconsistent');
  expect(await code(resolve({ env: env({ ALLOW_LEGACY_LIVE: '0' }), fetch: fakeFetch({ api: [400], site: legacy }) }))).toBe('inconsistent');
  // legacy still needs readable live files
  const partial = { 'places.json': legacy['places.json'], 'coverage.json': legacy['coverage.json'] };
  expect(await code(resolve({ env: env({ ALLOW_LEGACY_LIVE: '1' }), fetch: fakeFetch({ api: [400], site: partial }) }))).toBe('site-unreachable');
  expect(await code(resolve({ env: env({ ALLOW_LEGACY_LIVE: '1' }), fetch: fakeFetch({ api: [400], site: { ...legacy, 'places.json': '{"not":"array"}' } }) }))).toBe('inconsistent');
});

test('modes: committed is the default off CI; live needs repository and run ID', async () => {
  const fetch = async () => { throw new Error('must not fetch'); };
  expect((await resolve({ env: {}, fetch })).kind).toBe('committed');
  expect((await resolve({ env: { GITHUB_ACTIONS: 'true' }, fetch: fakeFetch({ api: [] }) }).catch((e) => e)).code).toBe('inconsistent');
  expect(await code(resolve({ env: { RECOVERY: 'live' }, fetch }))).toBe('inconsistent');
  expect(await code(resolve({ env: { RECOVERY: 'sometimes' }, fetch }))).toBe('inconsistent');
  expect(DEFAULT_SITE_URL).toMatch(/^https:\/\/.*\/pequenos-passos\/$/);
});

test('a token is sent only to the API, never to the site', async () => {
  const live = makeRelease({ runId: 400 });
  const seen = [];
  const inner = fakeFetch({ api: [400], site: siteFrom(live) });
  const fetch = async (url, init) => { seen.push([String(url), init?.headers?.authorization]); return inner(url, init); };
  await resolve({ env: env({ GITHUB_TOKEN: 'tok' }), fetch });
  expect(seen.filter(([, a]) => a).map(([u]) => u)).toEqual([expect.stringContaining('api.github.com')]);
});

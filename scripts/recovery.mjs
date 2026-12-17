// Cross-run recovery: the last verified deployment is "previous". Plan 009 design section 4.
// Pure functions plus resolvePrevious, which takes fetch/sleep/readCommitted by injection. Node built-ins only.
import { createHash } from 'node:crypto';

export class RecoveryError extends Error {
  // code: api-unreachable | site-unreachable | manifest-invalid | identity-mismatch | checksum-mismatch | inconsistent
  constructor(code, message) {
    super(`${code}: ${message}`);
    this.name = 'RecoveryError';
    this.code = code;
  }
}

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

export const DEFAULT_SITE_URL = 'https://bcosmico.github.io/pequenos-passos/';
export const IDENTITY_ATTEMPTS = 4;      // Pages propagation lag: manager decision (design said 5 x 60 s)
export const IDENTITY_DELAY_MS = 45000;
export const REQUIRED_FILES = Object.freeze(['places.json', 'events.json', 'coverage.json']);

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const toIso = (now) => {
  const v = typeof now === 'function' ? now() : now ?? new Date();
  return (v instanceof Date ? v : new Date(v)).toISOString();
};
const defaultSleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------------------------
// Per-source volume decision (section 4.4). `count < prior * 0.5` is a drop, so exactly half passes.

const dropped = (n, last) => n < last * 0.5;

export function nextSourceState({ prior, action, reason, candidates, eligible, now, run }) {
  const at = toIso(now);
  if (action === 'advance') {
    return {
      status: 'ok',
      lastGood: { candidates, eligible, at, runId: run?.runId == null ? null : String(run.runId) },
      consecutiveFailures: 0,
      lastFailure: null,
    };
  }
  return {
    status: 'fallback',
    lastGood: prior?.lastGood ?? null, // survives repeated failures
    consecutiveFailures: (prior?.consecutiveFailures ?? 0) + 1,
    lastFailure: { at, reason },
  };
}

export function decideSource({ prior, candidates, eligible, fetchError, rebaseline, now, run }) {
  const make = (action, reason) => ({ action, reason, state: nextSourceState({ prior, action, reason, candidates, eligible, now, run }) });
  if (fetchError) return make('fallback', fetchError.code === 'catalogue-invalid' ? 'catalogue-invalid' : 'fetch-failed');
  const last = prior?.lastGood;
  if (!last) return make('advance', null);
  // A reviewed deliberate shrink: the register's rebaseline date must be later than the last good run.
  if (rebaseline?.date && rebaseline.date > String(last.at).slice(0, 10)) return make('advance', null);
  // Eligible is checked first: eligible <= candidates, so an eligible-only drop is the common case (R2 and R4).
  if (dropped(eligible, last.eligible)) return make('fallback', 'eligible-drop');
  if (dropped(candidates, last.candidates)) return make('fallback', 'candidate-drop');
  return make('advance', null);
}

// ---------------------------------------------------------------------------------------------
// Release manifest (section 4.2)

const bytesOf = (b) => (typeof b === 'string' ? Buffer.from(b, 'utf8') : Buffer.from(b));

// files: { 'places.json': { bytes, count? } }  catalogue: { 'sources.json': bytes | null }
export function buildRelease({ run, files, catalogue = {}, sources = {}, previous = null }) {
  const out = {};
  for (const [name, f] of Object.entries(files)) {
    const b = bytesOf(f.bytes);
    out[name] = { sha256: sha256(b), bytes: b.length, ...(f.count != null && { count: f.count }) };
  }
  const cat = {};
  for (const [name, b] of Object.entries(catalogue)) if (b != null) cat[name] = sha256(bytesOf(b));
  return {
    schema: 1,
    runId: String(run.runId),
    runAttempt: run.runAttempt ?? 1,
    sha: run.sha ?? null,
    ref: run.ref ?? null,
    generatedAt: run.generatedAt ?? toIso(run.now),
    files: out,
    catalogue: cat,
    sources: structuredClone(sources),
    previous: previous ? { runId: previous.runId == null ? null : String(previous.runId), kind: previous.kind } : null,
  };
}

function checkManifest(release) {
  if (!isObj(release) || release.schema !== 1) throw new RecoveryError('manifest-invalid', 'schema must be 1');
  if (release.runId == null || String(release.runId) === '') throw new RecoveryError('manifest-invalid', 'runId missing');
  if (!isObj(release.files)) throw new RecoveryError('manifest-invalid', 'files missing');
  for (const name of REQUIRED_FILES) {
    const f = release.files[name];
    if (!isObj(f) || !/^[0-9a-f]{64}$/.test(f.sha256 ?? '') || !Number.isInteger(f.bytes)) {
      throw new RecoveryError('manifest-invalid', `files.${name} needs sha256 and bytes`);
    }
  }
}

// fetchedFiles: { name: bytes }. latestRun: { id } of the newest successful run (not the current one).
export function verifyRelease(release, fetchedFiles, latestRun) {
  checkManifest(release);
  if (String(release.runId) !== String(latestRun?.id)) {
    throw new RecoveryError('identity-mismatch', `manifest run ${release.runId} is not the latest successful run ${latestRun?.id}`);
  }
  for (const [name, meta] of Object.entries(release.files)) {
    const got = fetchedFiles?.[name];
    if (got == null) throw new RecoveryError('checksum-mismatch', `${name} was not fetched`);
    const b = bytesOf(got);
    if (b.length !== meta.bytes || sha256(b) !== meta.sha256) throw new RecoveryError('checksum-mismatch', `${name} does not match the manifest`);
    try { JSON.parse(b.toString('utf8')); } catch { throw new RecoveryError('checksum-mismatch', `${name} is not valid JSON`); }
  }
}

// ---------------------------------------------------------------------------------------------
// Resolving "previous" (section 4.3)

async function request(fetch, url, { headers, tries = 3, sleep, timeout = 20000 }) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(timeout) });
      if (res.status === 404 || res.status === 410) return { absent: true, status: res.status };
      if (res.ok) return { absent: false, status: res.status, bytes: Buffer.from(await res.arrayBuffer()) };
      last = `HTTP ${res.status}`;
    } catch (e) {
      last = e.message;
    }
    if (i < tries - 1) await sleep(1000 * (i + 1));
  }
  return { error: last };
}

const parseJson = (bytes) => { try { return JSON.parse(bytes.toString('utf8')); } catch { return undefined; } };

// "Latest" means the most recently started successful run: a re-run of an older run keeps its id but gets a new
// run_started_at, so created_at (and the id) would pick the wrong one.
const startedAt = (r) => Date.parse(r.run_started_at ?? r.updated_at ?? r.created_at ?? 0) || 0;

async function latestSuccessfulRun({ env, fetch, sleep }) {
  const repo = env.GITHUB_REPOSITORY;
  const current = String(env.GITHUB_RUN_ID ?? '');
  if (!repo || !current) throw new RecoveryError('inconsistent', 'GITHUB_REPOSITORY and GITHUB_RUN_ID are required when RECOVERY=live');
  const headers = { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'pequenos-passos-importer' };
  if (env.GITHUB_TOKEN) headers.authorization = `Bearer ${env.GITHUB_TOKEN}`;
  const url = `https://api.github.com/repos/${repo}/actions/workflows/refresh.yml/runs?status=success&per_page=10`;
  const res = await request(fetch, url, { headers, sleep });
  if (res.error || res.absent) throw new RecoveryError('api-unreachable', res.error ?? `HTTP ${res.status}`);
  const body = parseJson(res.bytes);
  if (!isObj(body) || !Array.isArray(body.workflow_runs)) throw new RecoveryError('api-unreachable', 'malformed workflow runs response');
  const runs = body.workflow_runs.filter((r) => isObj(r) && r.id != null && String(r.id) !== current);
  runs.sort((a, b) => startedAt(b) - startedAt(a) || Number(b.id) - Number(a.id));
  return { latest: runs[0] ?? null, successIds: new Set(runs.map((r) => String(r.id))) };
}

const RETRYABLE = new Set(['identity-mismatch', 'checksum-mismatch']);

export async function resolvePrevious({ env = {}, fetch = globalThis.fetch, readCommitted, now, sleep = defaultSleep, log = console.warn,
  attempts = IDENTITY_ATTEMPTS, retryDelayMs = IDENTITY_DELAY_MS } = {}) {
  void now;
  const ci = env.GITHUB_ACTIONS === 'true' || env.GITHUB_ACTIONS === '1';
  const mode = env.RECOVERY ?? (ci ? 'live' : 'committed');
  if (mode === 'committed') {
    // In CI this is the operator's explicit escape from a corrupt live release (docs/runbook.md); say so loudly.
    if (ci) {
      log('::warning::MANUAL OVERRIDE: using committed data as previous (RECOVERY=committed). The live release is not verified.');
      return { kind: 'committed-override', ...(await readCommitted()) };
    }
    return { kind: 'committed', ...(await readCommitted()) };
  }
  if (mode !== 'live') throw new RecoveryError('inconsistent', `RECOVERY must be live or committed, got "${mode}"`);

  const { latest, successIds } = await latestSuccessfulRun({ env, fetch, sleep });
  const site = (env.SITE_URL || DEFAULT_SITE_URL).replace(/\/?$/, '/');
  const bust = `?r=${encodeURIComponent(env.GITHUB_RUN_ID)}`;
  const headers = { 'cache-control': 'no-cache', 'user-agent': 'pequenos-passos-importer' };
  const get = (name) => request(fetch, `${site}data/${name}${bust}`, { headers, sleep });

  if (!latest) {
    // No earlier success is only a bootstrap if the site is empty too. Purged runs or a renamed repo must not let
    // stale committed data overwrite a live site.
    const probes = await Promise.all(['release.json', 'places.json'].map(async (n) => [n, await get(n)]));
    const live = probes.find(([, r]) => !r.error && !r.absent);
    if (live) throw new RecoveryError('inconsistent', `no earlier successful run, but the live site serves data/${live[0]}`);
    const failed = probes.find(([, r]) => r.error);
    if (failed) throw new RecoveryError('site-unreachable', `${failed[0]}: ${failed[1].error}`);
    return { kind: 'committed-bootstrap', ...(await readCommitted()) };
  }

  for (let attempt = 1; ; attempt++) {
    const m = await get('release.json');
    if (m.error) throw new RecoveryError('site-unreachable', `release.json: ${m.error}`);
    if (m.absent) return legacyLive({ env, get, latest });
    const release = parseJson(m.bytes);
    if (release === undefined) throw new RecoveryError('manifest-invalid', 'release.json is not JSON');
    try {
      checkManifest(release);
      const id = String(release.runId);
      let note = null;
      const sameRun = id === String(latest.id);
      const attemptLag = sameRun && release.runAttempt != null && latest.run_attempt != null && Number(release.runAttempt) !== Number(latest.run_attempt);
      if (!sameRun || attemptLag) {
        // A deploy that reported failure but landed: not in the success list, yet built directly on the latest success.
        const landed = !sameRun && !successIds.has(id) && String(release.previous?.runId ?? '') === String(latest.id);
        if (!landed) {
          throw new RecoveryError('identity-mismatch', attemptLag
            ? `manifest run ${id} attempt ${release.runAttempt} is not attempt ${latest.run_attempt}`
            : `manifest run ${id} is not the latest successful run ${latest.id}`);
        }
        note = `run ${id} is not in the success list but was built on the latest success (${latest.id}); verified by checksum`;
      }
      const fetched = {};
      for (const name of Object.keys(release.files)) {
        const f = await get(name);
        if (f.error) throw new RecoveryError('site-unreachable', `${name}: ${f.error}`);
        if (f.absent) throw new RecoveryError('checksum-mismatch', `${name} listed in the manifest but missing on the site`);
        fetched[name] = f.bytes;
      }
      verifyRelease(release, fetched, { id });
      const j = (n) => JSON.parse(fetched[n].toString('utf8'));
      return { kind: 'verified-release', places: j('places.json'), events: j('events.json'), coverage: j('coverage.json'), release, ...(note && { note }) };
    } catch (e) {
      // Pages and its CDN lag: a fresh manifest beside a stale file (or the reverse) resolves on its own. One shared budget.
      if (RETRYABLE.has(e.code) && attempt < attempts) { await sleep(retryDelayMs); continue; }
      throw e;
    }
  }
}

// One-time migration: the live site predates release.json. Accepted only with ALLOW_LEGACY_LIVE=1.
async function legacyLive({ env, get, latest }) {
  if (env.ALLOW_LEGACY_LIVE !== '1') {
    throw new RecoveryError('inconsistent', `run ${latest.id} succeeded but the live site has no release.json (set ALLOW_LEGACY_LIVE=1 for the one-time migration)`);
  }
  const out = {};
  for (const name of REQUIRED_FILES) {
    const f = await get(name);
    if (f.error || f.absent) throw new RecoveryError('site-unreachable', `legacy ${name}: ${f.error ?? `HTTP ${f.status}`}`);
    const v = parseJson(f.bytes);
    if (v === undefined) throw new RecoveryError('site-unreachable', `legacy ${name} is not JSON`);
    out[name] = v;
  }
  if (!Array.isArray(out['places.json']) || !Array.isArray(out['events.json']) || !isObj(out['coverage.json'])) {
    throw new RecoveryError('inconsistent', 'legacy live files have an unexpected shape');
  }
  return { kind: 'legacy-live', places: out['places.json'], events: out['events.json'], coverage: out['coverage.json'], release: null };
}

// Builders for recovery tests: manifests are generated from real bytes, never hand-written hashes.
import { buildRelease } from '../../../scripts/recovery.mjs';

export const SITE = 'https://site.example.invalid/pp/';
export const REPO = 'owner-x/repo-x';
export const env = (extra = {}) => ({ RECOVERY: 'live', GITHUB_REPOSITORY: REPO, GITHUB_RUN_ID: '500', SITE_URL: SITE, ...extra });

export function makeRelease({ runId, places = [], events = [], coverage = { generatedAt: 'x', sources: {} }, sources = {}, previous = null }) {
  const texts = { 'places.json': JSON.stringify(places), 'events.json': JSON.stringify(events), 'coverage.json': JSON.stringify(coverage) };
  const release = buildRelease({
    run: { runId, runAttempt: 1, sha: 'abc', ref: 'refs/heads/main', generatedAt: '2026-12-18T05:20:01.000Z' },
    files: {
      'places.json': { bytes: texts['places.json'], count: places.length },
      'events.json': { bytes: texts['events.json'], count: events.length },
      'coverage.json': { bytes: texts['coverage.json'] },
    },
    sources, previous,
  });
  return { release, texts, all: { ...texts, 'release.json': JSON.stringify(release) } };
}

const json = (body, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });

// api: array of run ids (newest first) or run objects { id, created_at, run_started_at, run_attempt } | { status, body }; site: { 'release.json': text | {status} | fn(callIndex) }
export function fakeFetch({ api, site = {} }) {
  const calls = [];
  const counts = {};
  const fn = async (url) => {
    const u = String(url);
    calls.push(u);
    if (u.startsWith('https://api.github.com/')) {
      if (Array.isArray(api)) {
        const created = (i) => `2026-12-${String(20 - i).padStart(2, '0')}T05:00:00Z`;
        return json({ total_count: api.length, workflow_runs: api.map((e, i) => (typeof e === 'object' ? { created_at: created(i), ...e } : { id: e, created_at: created(i) })) });
      }
      return json(api.body ?? '', api.status);
    }
    const path = u.replace(SITE + 'data/', '').replace(/\?.*$/, '');
    counts[path] = (counts[path] ?? 0) + 1;
    let entry = site[path];
    if (typeof entry === 'function') entry = entry(counts[path]);
    if (entry === undefined) return json('', 404);
    if (typeof entry === 'string') return json(entry);
    return json(entry.body ?? '', entry.status);
  };
  fn.calls = calls;
  fn.counts = counts;
  return fn;
}

export const siteFrom = (r, overrides = {}) => ({ ...r.all, ...overrides });

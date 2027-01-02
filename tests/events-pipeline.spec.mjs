import { test, expect } from '@playwright/test';
import { createFetcher, decodeEntities, parseRobots, robotsAllows } from '../scripts/events/lib.mjs';
import { areaFinder, runEvents, MAX_BYTES } from '../scripts/events/index.mjs';
import lx from '../scripts/events/sources/lx.mjs';
import { runPipeline } from '../scripts/pipeline.mjs';

const NOW = new Date('2027-01-02T12:00:00Z');
const AREAS = [
  { name: 'Lisboa', district: 'Lisboa', prep: 'em' }, { name: 'Porto', district: 'Porto', prep: 'no' },
  { name: 'Lagoa', district: 'Faro', prep: 'em' }, { name: 'Lagoa (Açores)', district: 'Açores', prep: 'em' },
];
const SOURCE = (key, priority = 5, over = {}) => ({ key, name: key, enabled: true, priority, urls: [`https://${key}.test/`], commercialUse: 'unknown', credit: `Credit ${key}`, ...over });
const raw = (n, over = {}) => ({ sourceId: String(n), title: `Oficina ${n}`, url: `https://x.test/${n}`, venue: null, municipality: 'Porto', dates: ['2027-01-10'], price: null, categories: [], familySection: true, ageText: null, ...over });
const many = (n, over) => Array.from({ length: n }, (_, i) => raw(i + 1, over));
const yes = () => ({ ages: [] });
const run = (register, loaders, extra = {}) => runEvents({ register, areas: AREAS, previous: { events: [] }, committed: { events: [] }, now: NOW, loaders, classify: yes, ...extra });
const data = (events, fetchedAt) => ({ events, coverage: { sources: { events: { bySource: fetchedAt } } } });

// --- fetcher ------------------------------------------------------------------------------------

const site = (pages, calls = []) => async (url) => {
  calls.push(url);
  const hit = pages[url] ?? { status: 404 };
  return new Response(hit.body ?? '', { status: hit.status ?? 200, headers: hit.headers });
};
const text = (pages, { calls, ...options } = {}) => createFetcher({ fetch: site(pages, calls), sleep: async () => {}, ...options })();

test('robots rules: longest match, Allow wins a tie, * and $', () => {
  const rules = parseRobots('User-agent: Foo\nDisallow: /\n\nUser-agent: *\nDisallow: /a/\nAllow: /a/b\nDisallow: /*.pdf$\nDisallow: /q*page=\nDisallow:');
  expect(robotsAllows(rules, '/a/x')).toBe(false);
  expect(robotsAllows(rules, '/a/b')).toBe(true);
  expect(robotsAllows(rules, '/f/x.pdf')).toBe(false);
  expect(robotsAllows(rules, '/f/x.pdf?y')).toBe(true);
  expect(robotsAllows(rules, '/q?page=2')).toBe(false);
  expect(robotsAllows(rules, '/free')).toBe(true);
  expect(robotsAllows(parseRobots('User-agent: pequenos-passos-importer\nDisallow: /x'), '/x')).toBe(false);
});

test('robots.txt is read once per host; a disallowed path is never requested', async () => {
  const calls = [];
  const get = text({ 'https://h.test/robots.txt': { body: 'User-agent: *\nDisallow: /no' }, 'https://h.test/a': { body: 'A' } }, { calls });
  expect(await get('https://h.test/a')).toBe('A');
  expect(await get('https://h.test/a')).toBe('A');
  await expect(get('https://h.test/no')).rejects.toThrow('disallowed');
  expect(calls).toEqual(['https://h.test/robots.txt', 'https://h.test/a', 'https://h.test/a']);
});

test('no robots.txt allows; any other robots error means do not read', async () => {
  expect(await text({ 'https://h.test/a': { body: 'A' } })('https://h.test/a')).toBe('A');
  const calls = [];
  await expect(text({ 'https://h.test/robots.txt': { status: 500 }, 'https://h.test/a': { body: 'A' } }, { calls })('https://h.test/a')).rejects.toThrow('robots.txt answered 500');
  expect(calls).toEqual(['https://h.test/robots.txt']);
});

test('a 403 or 429 is not retried and stops the host; queues are refused', async () => {
  const calls = [];
  const get = text({ 'https://h.test/a': { status: 429 }, 'https://h.test/b': { body: 'B' }, 'https://q.test/a': { status: 302, headers: { location: 'https://queue.test/wait' } } }, { calls });
  await expect(get('https://h.test/a')).rejects.toThrow('HTTP 429');
  await expect(get('https://h.test/b')).rejects.toThrow('refused');
  await expect(get('https://q.test/a')).rejects.toThrow('waiting queue');
  expect(calls.filter((u) => u.startsWith('https://h.test/a') || u.includes('queue.test') || u.endsWith('/b'))).toEqual(['https://h.test/a']);
});

test('request limit and one request a second per host', async () => {
  const waits = [];
  const fetcher = createFetcher({ fetch: site({ 'https://h.test/a': { body: 'A' } }), sleep: async (ms) => { waits.push(ms); }, limit: 2 });
  const get = fetcher();
  expect(await get('https://h.test/a')).toBe('A'); // robots + page
  await expect(get('https://h.test/a')).rejects.toThrow('request limit');
  expect(await fetcher({ counted: false })('https://h.test/a')).toBe('A');
  expect(waits.every((ms) => ms > 0 && ms <= 1000)).toBe(true);
  expect(waits.length).toBe(2);
});

test('text helpers', () => {
  expect(decodeEntities('Beb&eacute;s &amp; pais &#8211; &Aacute;gua &unknown;')).toBe('Bebés & pais – Água &unknown;');
  const find = areaFinder(AREAS);
  expect(find('lisboa').district).toBe('Lisboa');
  expect(find('Lagoa').district).toBe('Faro');
  expect(find('lagoa', 'Açores').name).toBe('Lagoa (Açores)');
  expect(find('Madrid')).toBeNull();
});

// --- orchestrator -------------------------------------------------------------------------------

test('published shape: horizon, area, ids, merged days', async () => {
  const r = await run([SOURCE('viral')], { viral: async () => [
    raw(1, { dates: ['2027-01-01', '2027-01-10', '2027-06-01'] }),
    raw(1, { dates: ['2027-01-11'] }),
    raw(2, { municipality: 'Madrid' }),
    raw(3, { dates: ['2027-04-03'] }),
  ] });
  expect(r.events).toEqual([{
    id: 'viral-ev-1', source: 'viral', title: 'Oficina 1', url: 'https://x.test/1', venue: null, municipality: 'Porto', district: 'Porto',
    dates: ['2027-01-10', '2027-01-11'], start: '2027-01-10', end: '2027-01-11', price: null, ages: [], setting: 'unknown', credit: 'Credit viral',
  }]);
  expect(r.bySource.viral).toMatchObject({ ok: true, records: 4, published: 1, unknownArea: 1, notForKids: 0, fetchedAt: NOW.toISOString() });
});

test('duplicates keep the lowest priority number', async () => {
  const same = (over) => async () => [raw(1, { title: 'Hora do Conto!', ...over })];
  const r = await run([SOURCE('viral', 5), SOURCE('porto', 2)], { viral: same(), porto: same({ title: 'hora do conto' }) });
  expect(r.events.map((e) => e.id)).toEqual(['porto-ev-1']);
  expect(r.bySource.viral).toMatchObject({ eligible: 1, published: 0 });
  const apart = await run([SOURCE('viral', 5), SOURCE('porto', 2)], { viral: same({ dates: ['2027-01-12'] }), porto: same() });
  expect(apart.events).toHaveLength(2);
  const venues = await run([SOURCE('viral')], { viral: async () => [raw(1, { title: 'Conto', venue: 'A' }), raw(2, { title: 'Conto', venue: 'B' }), raw(3, { title: 'Conto', venue: 'A' })] });
  expect(venues.events).toHaveLength(2);
});

test('each source falls back on its own; disabled sources are not read and lose their rows', async () => {
  const first = await run([SOURCE('viral'), SOURCE('porto')], { viral: async () => many(4), porto: async () => many(4, { municipality: 'Lisboa' }) });
  const previous = data(first.events, first.bySource);
  const broken = await run([SOURCE('viral'), SOURCE('porto')], { viral: async () => { throw new Error('boom'); }, porto: async () => many(1, { municipality: 'Lisboa' }) }, { previous });
  expect(broken.events).toHaveLength(8);
  expect(broken.bySource.viral).toMatchObject({ ok: false, error: 'boom', keptPrevious: 4, fetchedAt: NOW.toISOString() });
  expect(broken.bySource.porto.error).toBe('record count fell 4 -> 1');
  let read = false;
  const off = await run([SOURCE('viral', 5, { enabled: false }), SOURCE('aml', 4, { commercialUse: 'no' }), SOURCE('porto')], { viral: async () => { read = true; return []; }, porto: async () => many(4, { municipality: 'Lisboa' }) }, { previous });
  expect(read).toBe(false);
  expect(off.enabled).toEqual(['porto']);
  expect(off.events.every((e) => e.source === 'porto')).toBe(true);
});

test('past events never count towards the half rule', async () => {
  const old = await run([SOURCE('viral')], { viral: async () => many(10, { dates: ['2027-01-03'] }) });
  const later = await run([SOURCE('viral')], { viral: async () => many(1, { dates: ['2027-02-01'] }) }, { previous: data(old.events, old.bySource), now: new Date('2027-01-05T12:00:00Z') });
  expect(later.events).toHaveLength(1);
  expect(later.bySource.viral.ok).toBe(true);
});

test('fallback takes the newer of the release and the committed rows', async () => {
  const row = (id) => ({ id: `viral-ev-${id}`, source: 'viral', title: id, url: 'https://x.test/', venue: null, municipality: 'Porto', dates: ['2027-01-10'], ages: [] });
  const fail = { viral: async () => { throw new Error('unreachable'); } };
  const release = data([row('release')], { viral: { fetchedAt: '2027-01-01T00:00:00Z' } });
  const committed = data([row('local')], { viral: { fetchedAt: '2027-01-02T00:00:00Z' } });
  const r = await run([SOURCE('viral')], fail, { previous: release, committed });
  expect(r.events.map((e) => e.title)).toEqual(['local']);
  expect(r.bySource.viral.fetchedAt).toBe('2027-01-02T00:00:00Z');
  const older = await run([SOURCE('viral')], fail, { previous: committed, committed: release });
  expect(older.events.map((e) => e.title)).toEqual(['local']);
});

test('rows published before v0.10.0 are read as Agenda LX', async () => {
  const old = { id: 'lx-ev-9', title: 'Antigo', url: 'https://x.test/', venue: 'V', dates: ['2026-12-01', '2027-01-10'], ages: ['baby'], audience: ['bebes'], municipality: 'Lisboa', credit: 'old' };
  const r = await run([SOURCE('lx', 2)], { lx: async () => { throw new Error('down'); } }, { previous: { events: [old] } });
  expect(r.events).toEqual([{ id: 'lx-ev-9', source: 'lx', title: 'Antigo', url: 'https://x.test/', venue: 'V', municipality: 'Lisboa', district: 'Lisboa', dates: ['2027-01-10'], start: '2027-01-10', end: '2027-01-10', price: null, ages: ['baby'], setting: 'unknown', credit: 'Credit lx' }]);
});

test('a list over the size limit is cut to 60 days', async () => {
  const r = await run([SOURCE('viral')], { viral: async () => [
    ...many(2000, { title: undefined }).map((e, i) => ({ ...e, title: `${'x'.repeat(200)} ${i}` })),
    raw('late', { dates: ['2027-03-20'] }),
  ] });
  expect(r.horizonDays).toBe(60);
  expect(r.events.some((e) => e.id === 'viral-ev-late')).toBe(false);
  expect(Buffer.byteLength(JSON.stringify(r.events))).toBeGreaterThan(MAX_BYTES / 2);
});

// --- Agenda LX adapter and pipeline -------------------------------------------------------------

const lxItem = (id, audience, over = {}) => ({ id, title: { rendered: `T&#8211;${id}` }, link: `https://www.agendalx.pt/e/${id}/`, target_audience: Object.fromEntries(audience.map((a) => [a, {}])), venue: { v: { name: 'Sala' } }, occurences: ['2027-01-09'], price_cat: { p: { name: 'Grátis' } }, ...over });

test('lx reads to the last page and keeps only family audiences', async () => {
  const pages = [[lxItem(1, ['criancas']), lxItem(2, ['adultos'])], [lxItem(3, ['bebes'])], []];
  const urls = [];
  const out = await lx({ fetchText: async (url) => { urls.push(url); return JSON.stringify(pages[urls.length - 1]); }, source: { urls: ['https://l.test/e?per_page=50'] } });
  expect(urls).toEqual([1, 2, 3].map((n) => `https://l.test/e?per_page=50&page=${n}`));
  expect(out.map((e) => [e.sourceId, e.title, e.ageText])).toEqual([['1', 'T–1', null], ['3', 'T–3', 'Para bebés']]);
  await expect(lx({ fetchText: async () => '[]', source: { urls: ['https://l.test/e?a=1'] } })).rejects.toThrow('no family events');
  await expect(lx({ fetchText: async () => '{"code":"x"}', source: { urls: ['https://l.test/e?a=1'] } })).rejects.toThrow('unexpected');
});

test('pipeline writes per-source results and drops rows of a switched-off source from the safety net', async () => {
  const go = (previous, events) => runPipeline({ previous, adapters: { sources: {}, events }, run: { runId: 'local', runAttempt: 1, sha: null, ref: null }, now: NOW });
  const empty = { kind: 'committed', places: [], events: [], coverage: null, release: null };
  const A = await go(empty, () => run([SOURCE('viral'), SOURCE('porto')], { viral: async () => many(8), porto: async () => many(1, { municipality: 'Lisboa' }) }));
  expect(A.coverage.sources.events).toMatchObject({ ok: true, familyEvents: 9, horizonDays: 90 });
  expect(A.coverage.sources.events.bySource.viral.published).toBe(8);
  const prev = { kind: 'verified-release', places: [], events: A.events, coverage: A.coverage, release: A.release };
  const off = await go(prev, ({ previous }) => run([SOURCE('viral', 5, { enabled: false }), SOURCE('porto')], { porto: async () => many(1, { municipality: 'Lisboa' }) }, { previous }));
  expect(off.events.map((e) => e.source)).toEqual(['porto']);
  const dead = await go(prev, async () => { throw new Error('no areas'); });
  expect(dead.events).toHaveLength(9);
  expect(dead.coverage.sources.events).toMatchObject({ ok: false, error: 'no areas', fallbackReason: 'fetch-failed' });
  expect(dead.coverage.sources.events.bySource.viral.published).toBe(8);
});

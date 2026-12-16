// Plan 006 · Cascais events. Synthetic fixtures only; no network, no importer activation.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { checkVolume } from '../../scripts/audit.mjs';
import { normaliseRecord, normaliseFeed, crossMatch, combine, combineMany, upcoming, onDates, lisbonDay, assertReusable, familyAudience, adaptGepac, adaptJsonLdEvent, importFrom, GEPAC_SOURCE } from './normalise.mjs';

const sources = JSON.parse(readFileSync(new URL('./sources.json', import.meta.url), 'utf8'));
const prod = JSON.parse(readFileSync(new URL('../../public/data/events.json', import.meta.url), 'utf8'));

const raw = (uid, extra = {}) => ({ uid, title: `Evento ${uid}`, url: `https://example.org/e/${uid}`, venue: 'Sala Fictícia', audience: ['familias'], occurrences: [{ start: '2026-12-19' }], ...extra });
const lx = (id, title, dates, venue) => ({ id, title, venue, dates, start: dates[0], end: dates.at(-1), municipality: 'Lisboa', setting: 'unknown' });
const many = (n, prefix) => Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i}`, title: `T${i}`, dates: ['2026-12-20'], start: '2026-12-20', end: '2026-12-20', municipality: prefix === 'cs-ev-' ? 'Cascais' : 'Lisboa' }));

test.describe('sources.json assessment', () => {
  const VERDICTS = ['usable-with-attribution', 'needs-permission', 'forbidden', 'no-feed'];
  test('every source has the required fields, a verdict from the vocabulary and an assessment date', () => {
    expect(sources.assessed).toBe('2026-12-16');
    expect(sources.sources.length).toBeGreaterThanOrEqual(8);
    for (const s of sources.sources) {
      for (const k of ['id', 'publisher', 'url', 'feedType', 'robots', 'termsQuote', 'licence', 'familyRelevance', 'accessMethod', 'pagination', 'occurrenceSemantics', 'cancellationSignal', 'assessed', 'decision', 'verdict', 'reason']) expect(s[k], `${s.id}.${k}`).toBeTruthy();
      expect(s.url).toMatch(/^https:\/\//);
      expect(VERDICTS).toContain(s.verdict);
      expect(s.decision).toBe(s.verdict);
      expect(s.assessed).toBe('2026-12-16');
      expect(typeof s.reuse.automatedAllowed).toBe('boolean');
    }
    expect(new Set(sources.sources.map((s) => s.id)).size).toBe(sources.sources.length);
  });
  test('the municipal portal verdict quotes clauses 8.1 and 8.2 and is forbidden', () => {
    const m = sources.sources.find((s) => s.id === 'cascais360');
    expect(m.verdict).toBe('forbidden');
    expect(m.termsQuote).toContain('8.2.');
    expect(m.termsQuote).toContain('crawling');
    expect(m.termsQuote2).toContain('8.1.');
    expect(m.termsScope).toContain('360.cascais.pt');
    expect(sources.sources.find((s) => s.id === 'cascaisCultura').verdict).toBe('forbidden');
  });
  test('only a source with an express licence is usable, and no source is cleared to run automatically yet', () => {
    for (const s of sources.sources) {
      if (s.verdict === 'usable-with-attribution') {
        expect(s.licence, s.id).toMatch(/CC BY/);
        expect(s.condition, s.id).toBeTruthy();
        expect(s.reuse.licenceAllowsReuse, s.id).toBe(true);
      }
      if (s.verdict !== 'usable-with-attribution') expect(s.reuse.automatedAllowed, s.id).toBe(false);
      expect(s.reason.length, s.id).toBeGreaterThan(30);
    }
    expect(sources.importerActivated).toBe(false);
    expect(sources.sources.every((s) => s.reuse.automatedAllowed === false)).toBe(true);
  });
  test('robots disclosures are recorded', () => {
    expect(sources.disclosures.length).toBe(2);
    expect(sources.sources.find((s) => s.id === 'gepacEvents').robots).toContain('/umbraco/');
  });
  test('activation guard refuses any source not cleared for automated reuse', () => {
    for (const s of sources.sources) expect(() => assertReusable(s), s.id).toThrow(/not cleared/);
    expect(() => assertReusable({ id: 'ok', reuse: { automatedAllowed: true } })).not.toThrow();
    expect(() => assertReusable({ id: 'x', reuse: {} })).toThrow();
    expect(() => assertReusable(undefined)).toThrow();
  });
  test('permission request exists, has placeholders and no personal data', () => {
    const t = readFileSync(new URL('./permission-request.md', import.meta.url), 'utf8');
    expect(t).toContain('[NOME]');
    expect(t).toContain('CC BY');
    expect(t).not.toMatch(/bcosme|gmail|BCosmico/i);
    expect(t).toMatch(/NÃO ENVIADO|NOT SENT/);
  });
});

test.describe('normaliser', () => {
  test('source-prefixed IDs, Cascais municipality, unknown setting even at an indoor venue', () => {
    const { event } = normaliseRecord(raw('42', { venue: 'Biblioteca Indoor Fictícia', setting: 'indoor' }));
    expect(event.id).toBe('cs-ev-42');
    expect(event.municipality).toBe('Cascais');
    expect(event.setting).toBe('unknown');
    expect(event.ages).toEqual([]);
  });
  test('IDs cannot collide with Agenda LX IDs', () => {
    expect(prod.every((e) => e.id.startsWith('lx-ev-'))).toBe(true);
    expect(normaliseRecord(raw('241248')).event.id).not.toBe('lx-ev-241248');
  });
  test('only explicit family audiences qualify; baby audience adds the baby age', () => {
    expect(normaliseRecord(raw('a', { audience: ['adultos'] })).skipped).toBe('not-family');
    expect(normaliseRecord(raw('b', { audience: [] })).skipped).toBe('not-family');
    expect(normaliseRecord(raw('c', { audience: ['Crianças'] })).event.ages).toEqual([]);
    expect(normaliseRecord(raw('d', { audience: ['Bebés', 'Famílias'] })).event.ages).toEqual(['baby']);
    expect(familyAudience(['Todos os públicos']).family).toBe(false);
  });
  test('invalid records are skipped, never guessed', () => {
    expect(normaliseRecord(raw('e', { url: 'http://insecure.example' })).skipped).toBe('invalid');
    expect(normaliseRecord(raw('f', { title: '  ' })).skipped).toBe('invalid');
    expect(normaliseRecord(raw('g', { occurrences: [], start: undefined })).skipped).toBe('no-date');
  });
  test('duplicate occurrences and duplicate pages collapse; dates are sorted', () => {
    const { events, skipped } = normaliseFeed([
      raw('1', { occurrences: [{ start: '2026-12-20' }, { start: '2026-12-19' }, { start: '2026-12-19' }] }),
      raw('1', { occurrences: [{ start: '2026-12-21' }] }), // same uid on another page
    ]);
    expect(events).toHaveLength(1);
    expect(events[0].dates).toEqual(['2026-12-19', '2026-12-20', '2026-12-21']);
    expect(skipped).toEqual({});
  });
  test('cancellation: cancelled event is reported separately; a cancelled occurrence removes only that date', () => {
    const { events, cancelled } = normaliseFeed([
      raw('1', { status: 'cancelled' }),
      raw('2', { occurrences: [{ start: '2026-12-19' }, { start: '2026-12-20', status: 'cancelled' }] }),
      raw('3', { occurrences: [{ start: '2026-12-19', status: 'cancelled' }] }),
      raw('4'), raw('4', { status: 'cancelled' }), // cancellation seen on any page wins
    ]);
    expect(events.map((e) => e.id)).toEqual(['cs-ev-2']);
    expect(events[0].dates).toEqual(['2026-12-19']);
    expect(cancelled.map((c) => c.id).sort()).toEqual(['cs-ev-1', 'cs-ev-3', 'cs-ev-4']);
  });
  test('a missing page is not a cancellation: previous events survive per source', () => {
    const previous = [lx('lx-ev-1', 'A', ['2026-12-20']), ...many(3, 'cs-ev-')].filter(Boolean);
    const result = combine({
      lisbon: { events: [lx('lx-ev-1', 'A', ['2026-12-20'])], previous: [lx('lx-ev-1', 'A', ['2026-12-20'])], pagesOk: 3, pagesFailed: 0 },
      cascais: { events: [], previous: previous.filter((e) => e.id.startsWith('cs-')), pagesOk: 2, pagesFailed: 1 },
    });
    expect(result.health.cascais.ok).toBe(false);
    expect(result.events.filter((e) => e.id.startsWith('cs-ev-'))).toHaveLength(3);
  });
});

test.describe('Europe/Lisbon dates and daylight-saving changes', () => {
  test('summer evening in UTC is the next day in Lisbon', () => {
    expect(lisbonDay('2026-07-01T23:30:00Z')).toBe('2026-07-02');
    expect(lisbonDay('2026-12-01T23:30:00Z')).toBe('2026-12-01'); // winter: no shift
  });
  test('spring-forward night (2026-03-29, 01:00 UTC): both sides map to the right day', () => {
    expect(lisbonDay('2026-03-28T23:59:00Z')).toBe('2026-03-28'); // still WET
    expect(lisbonDay('2026-03-29T00:59:00Z')).toBe('2026-03-29');
    expect(lisbonDay('2026-03-29T01:00:00Z')).toBe('2026-03-29'); // now WEST 02:00
    expect(lisbonDay('2026-03-29T22:59:00Z')).toBe('2026-03-29');
    expect(lisbonDay('2026-03-29T23:00:00Z')).toBe('2026-03-30'); // 00:00 WEST next day
  });
  test('fall-back night (2026-10-25, 01:00 UTC): the repeated hour stays on one day', () => {
    expect(lisbonDay('2026-10-24T23:00:00Z')).toBe('2026-10-25'); // 00:00 WEST
    expect(lisbonDay('2026-10-25T00:30:00Z')).toBe('2026-10-25'); // 01:30 WEST
    expect(lisbonDay('2026-10-25T01:30:00Z')).toBe('2026-10-25'); // 01:30 WET (repeat)
    expect(lisbonDay('2026-10-25T23:30:00Z')).toBe('2026-10-25'); // 23:30 WET
    expect(lisbonDay('2026-10-26T00:00:00Z')).toBe('2026-10-26');
  });
  test('two sessions on the DST-change day are one date', () => {
    const { event } = normaliseRecord(raw('dst', { occurrences: [{ start: '2026-10-25T00:30:00Z' }, { start: '2026-10-25T01:30:00Z' }] }));
    expect(event.dates).toEqual(['2026-10-25']);
  });
  test('invalid date throws instead of guessing', () => {
    expect(() => lisbonDay('not-a-date')).toThrow(/invalid date/);
  });
  test('elapsed sessions are hidden, today stays', () => {
    const e = normaliseRecord(raw('x', { occurrences: [{ start: '2026-12-15' }, { start: '2026-12-16' }] })).event;
    expect(upcoming([e], '2026-12-16')).toHaveLength(1);
    expect(upcoming([e], '2026-12-17')).toHaveLength(0);
  });
});

test.describe('weekend spanning', () => {
  const weekend = ['2026-12-19', '2026-12-20'];
  test('event spanning a weekend without a weekend session does not match the weekend', () => {
    const { event } = normaliseRecord(raw('span', { start: '2026-12-18', end: '2026-12-21', occurrences: [{ start: '2026-12-18' }, { start: '2026-12-21' }] }));
    expect(event.start).toBe('2026-12-18');
    expect(event.end).toBe('2026-12-21');
    expect(event.dates).toEqual(['2026-12-18', '2026-12-21']);
    expect(onDates(event, weekend)).toBe(false);
  });
  test('range-only event is flagged and judged by its start, never expanded', () => {
    const { event } = normaliseRecord(raw('range', { occurrences: [], start: '2026-12-18', end: '2026-12-21' }));
    expect(event.occurrencesKnown).toBe(false);
    expect(event.dates).toEqual([]);
    expect(onDates(event, weekend)).toBe(false);
  });
  test('a real weekend session matches', () => {
    const { event } = normaliseRecord(raw('real', { occurrences: [{ start: '2026-12-18' }, { start: '2026-12-20T10:30:00Z' }] }));
    expect(onDates(event, weekend)).toBe(true);
  });
});

test.describe('deduplication against Agenda LX', () => {
  test('same title, date and venue is a duplicate and the Cascais copy is dropped', () => {
    const l = [lx('lx-ev-9', 'Conto de Natal', ['2026-12-19'], 'Sala Fictícia')];
    const c = [normaliseRecord(raw('9', { title: 'Conto de Natal', venue: 'sala ficticia', occurrences: [{ start: '2026-12-19' }] })).event];
    const out = crossMatch(l, c);
    expect(out.duplicates).toEqual([{ cascais: 'cs-ev-9', lisbon: 'lx-ev-9' }]);
    const merged = combine({ lisbon: { events: l, previous: l, pagesOk: 1, pagesFailed: 0 }, cascais: { events: c, previous: c, pagesOk: 1, pagesFailed: 0 } });
    expect(merged.events.map((e) => e.id)).toEqual(['lx-ev-9']);
  });
  test('same title and date but different venue is uncertain: both kept and listed for review', () => {
    const l = [lx('lx-ev-9', 'Conto de Natal', ['2026-12-19'], 'Teatro A')];
    const c = [normaliseRecord(raw('9', { title: 'Conto de Natal', venue: 'Teatro B' })).event];
    const merged = combine({ lisbon: { events: l, previous: l, pagesOk: 1, pagesFailed: 0 }, cascais: { events: c, previous: c, pagesOk: 1, pagesFailed: 0 } });
    expect(merged.uncertain).toEqual([{ cascais: 'cs-ev-9', lisbon: 'lx-ev-9' }]);
    expect(merged.events).toHaveLength(2);
  });
  test('unknown venue is uncertain, different dates are no match', () => {
    const l = [lx('lx-ev-9', 'Conto', ['2026-12-19'], null)];
    expect(crossMatch(l, [normaliseRecord(raw('1', { title: 'Conto', venue: null })).event]).uncertain).toHaveLength(1);
    expect(crossMatch(l, [normaliseRecord(raw('2', { title: 'Conto', occurrences: [{ start: '2026-12-20' }] })).event])).toEqual({ duplicates: [], uncertain: [] });
  });
});

test.describe('source health and volume rule (same rule as the production importer)', () => {
  const run = (cascaisNow, cascaisPrev) => combine({
    lisbon: { events: many(10, 'lx-ev-'), previous: many(10, 'lx-ev-'), pagesOk: 5, pagesFailed: 0 },
    cascais: { events: many(cascaisNow, 'cs-ev-'), previous: many(cascaisPrev, 'cs-ev-'), pagesOk: 4, pagesFailed: 0 },
  });
  test('a fall to 49% of the previous volume is rejected, previous events are kept', () => {
    const r = run(49, 100);
    expect(r.health.cascais.ok).toBe(false);
    expect(r.events.filter((e) => e.id.startsWith('cs-ev-'))).toHaveLength(100);
  });
  test('a fall to exactly 50% is accepted', () => {
    const r = run(50, 100);
    expect(r.health.cascais.ok).toBe(true);
    expect(r.events.filter((e) => e.id.startsWith('cs-ev-'))).toHaveLength(50);
  });
  test('the same 49%/50% boundary holds in the production checkVolume', () => {
    expect(() => checkVolume(49, 100)).toThrow(/fell/);
    expect(() => checkVolume(50, 100)).not.toThrow();
  });
  test('a failed Cascais feed leaves Lisbon intact and vice versa', () => {
    const failed = combine({
      lisbon: { events: many(10, 'lx-ev-'), previous: many(8, 'lx-ev-'), pagesOk: 5, pagesFailed: 0 },
      cascais: { events: [], previous: many(5, 'cs-ev-'), pagesOk: 0, pagesFailed: 4 },
    });
    expect(failed.health).toEqual({ lisbon: { ok: true }, cascais: { ok: false } });
    expect(failed.events.filter((e) => e.id.startsWith('lx-ev-'))).toHaveLength(10);
    expect(failed.events.filter((e) => e.id.startsWith('cs-ev-'))).toHaveLength(5);
    const lisbonFails = combine({
      lisbon: { events: [], previous: many(8, 'lx-ev-'), pagesOk: 0, pagesFailed: 12 },
      cascais: { events: many(5, 'cs-ev-'), previous: many(5, 'cs-ev-'), pagesOk: 2, pagesFailed: 0 },
    });
    expect(lisbonFails.events.filter((e) => e.id.startsWith('lx-ev-'))).toHaveLength(8);
    expect(lisbonFails.events.filter((e) => e.id.startsWith('cs-ev-'))).toHaveLength(5);
  });
  test('first run with no previous data accepts what the source returns', () => {
    const r = combine({
      lisbon: { events: many(3, 'lx-ev-'), previous: many(3, 'lx-ev-'), pagesOk: 1, pagesFailed: 0 },
      cascais: { events: many(2, 'cs-ev-'), previous: [], pagesOk: 1, pagesFailed: 0 },
    });
    expect(r.health.cascais.ok).toBe(true);
    expect(r.events).toHaveLength(5);
  });
});

test.describe('production data unchanged', () => {
  test('current events.json holds Lisbon events only, so this workstream changed nothing', () => {
    expect(prod.every((e) => e.municipality === 'Lisboa')).toBe(true);
  });
});

// Synthetic fixtures shaped like the real feeds (field names only; no copied third-party content).
const gepac = (n, extra = {}) => ({ Name: `Evento ${n}`, Who: 'Crianças,Jovens,Família,Adultos,Idosos', Type: 'Oficinas', Permanent: false, StartDate: '2026-12-19T10:22:02', EndDate: '2026-12-19T10:22:03', Location: 'Cascais', Where: '<p>Sala Fictícia</p>', Price: '<p>Gratuito</p>', Url: `http://culturaportugal.gov.pt/pt/conhecer/eventos/gepac-2026/evento-${n}/`, ...extra });
const ldNode = (n, extra = {}) => ({ '@type': 'TheaterEvent', name: `Espetáculo ${n}`, startDate: '2026-12-19T16:00:00+00:00', eventStatus: 'https://schema.org/EventScheduled', url: `https://example.org/espetaculos/e${n}`, location: { name: 'Sala Fictícia' }, ...extra });

test.describe('GEPAC adapter (CC BY, national)', () => {
  test('family event in Cascais is imported with a derived id, https url and credit', () => {
    const { events, skipped } = importFrom(adaptGepac, [gepac(1)], GEPAC_SOURCE);
    expect(skipped).toEqual({});
    expect(events).toHaveLength(1);
    expect(events[0].id).toBe('cs-ev-gepac-gepac-2026-evento-1');
    expect(events[0].url).toBe('https://culturaportugal.gov.pt/pt/conhecer/eventos/gepac-2026/evento-1/');
    expect(events[0].venue).toBe('Sala Fictícia');
    expect(events[0].credit).toMatch(/CC BY/);
    expect(events[0].setting).toBe('unknown');
    expect(events[0].municipality).toBe('Cascais');
  });
  test('adult-only, other-municipality, permanent, undated and school-only items are not imported', () => {
    const { events, skipped } = importFrom(adaptGepac, [
      gepac(2, { Who: 'Adultos' }), gepac(3, { Location: 'Lisboa' }), gepac(4, { Permanent: true }),
      gepac(5, { StartDate: null, EndDate: null }), gepac(6, { Who: 'Crianças,Comunidade Escolar' }),
    ], GEPAC_SOURCE);
    expect(events).toHaveLength(0);
    expect(skipped).toEqual({ 'not-family': 1, 'out-of-area': 1, permanent: 1, 'no-date': 1, 'school-only': 1 });
  });
  test('the time part is ignored; a range is not expanded; range-only event is flagged', () => {
    const { events } = importFrom(adaptGepac, [gepac(7, { StartDate: '2026-12-18T23:59:59', EndDate: '2027-01-10T00:00:01' })], GEPAC_SOURCE);
    expect(events[0].start).toBe('2026-12-18');
    expect(events[0].end).toBe('2027-01-10');
    expect(events[0].dates).toEqual([]);
    expect(events[0].occurrencesKnown).toBe(false);
    expect(onDates(events[0], ['2026-12-19', '2026-12-20'])).toBe(false);
  });
  test('Lisbon area can be added by the owner explicitly, never by default', () => {
    expect(importFrom(adaptGepac, [gepac(8, { Location: 'Lisboa' })], GEPAC_SOURCE, { municipalities: ['Lisboa'] }).events).toHaveLength(1);
    expect(importFrom(adaptGepac, [gepac(8, { Location: 'Lisboa' })], GEPAC_SOURCE).events).toHaveLength(0);
  });
  test('a "Famílias" label with no explicit baby label gives no ages', () => {
    expect(importFrom(adaptGepac, [gepac(9)], GEPAC_SOURCE).events[0].ages).toEqual([]);
  });
});

test.describe('schema.org JSON-LD adapter (theatre)', () => {
  test('a show without an explicit audience is skipped, however child-like its description', () => {
    const { events, skipped } = importFrom(adaptJsonLdEvent, [ldNode(1, { description: 'Um espetáculo para crianças com animais' })], { credit: 'Teatro' });
    expect(events).toHaveLength(0);
    expect(skipped).toEqual({ 'not-family': 1 });
  });
  test('explicit audience or a child age range qualifies; a cancelled session is reported', () => {
    const { events, cancelled } = importFrom(adaptJsonLdEvent, [
      ldNode(2, { audience: { audienceType: 'Famílias' } }),
      ldNode(3, { typicalAgeRange: '3-8' }),
      ldNode(4, { typicalAgeRange: '12-99' }),
      ldNode(5, { audience: { audienceType: 'Famílias' }, eventStatus: 'https://schema.org/EventCancelled' }),
    ], { credit: 'Teatro' });
    expect(events.map((e) => e.title).sort()).toEqual(['Espetáculo 2', 'Espetáculo 3']);
    expect(cancelled).toHaveLength(1);
  });
  test('postponed session removes only that date; instants map to the Lisbon day', () => {
    const fam = { audience: { audienceType: 'Famílias' } };
    const a = ldNode(6, { ...fam, startDate: '2026-07-01T23:30:00Z' });
    const b = { ...ldNode(6, fam), startDate: '2026-07-03T16:00:00+01:00', eventStatus: 'https://schema.org/EventPostponed' };
    const { events } = importFrom(adaptJsonLdEvent, [a, b], { credit: 'Teatro' });
    expect(events[0].dates).toEqual(['2026-07-02']);
  });
  test('non-event nodes and nodes without url are skipped', () => {
    expect(importFrom(adaptJsonLdEvent, [{ '@type': 'WebSite' }, { '@type': 'TheaterEvent', name: 'x', startDate: '2026-12-19' }], { credit: 'T' }).skipped).toEqual({ 'not-event': 1, invalid: 1 });
  });
});

test.describe('several independent sources', () => {
  const mk = (id, title, date, venue, uidPrefix = 'cs-ev-') => ({ id: uidPrefix + id, title, venue, dates: [date], start: date, end: date, municipality: 'Cascais', setting: 'unknown' });
  const block = (events, previous = events, pagesOk = 1, pagesFailed = 0) => ({ events, previous, pagesOk, pagesFailed });
  test('each source is judged alone: a failed GEPAC keeps its previous events and the theatre is unaffected', () => {
    const prevG = [mk('g1', 'A', '2026-12-19'), mk('g2', 'B', '2026-12-19')];
    const r = combineMany({
      lisbon: block(many(3, 'lx-ev-')),
      others: { gepac: block([], prevG, 0, 1), tgv: block([mk('t1', 'C', '2026-12-20')]) },
    });
    expect(r.health).toEqual({ lisbon: { ok: true }, gepac: { ok: false }, tgv: { ok: true } });
    expect(r.events.map((e) => e.id).sort()).toEqual(['cs-ev-g1', 'cs-ev-g2', 'cs-ev-t1', 'lx-ev-0', 'lx-ev-1', 'lx-ev-2']);
  });
  test('a 49% fall in one source is rejected and exactly 50% accepted, per source', () => {
    const r49 = combineMany({ lisbon: block(many(2, 'lx-ev-')), others: { gepac: block(many(49, 'cs-ev-'), many(100, 'cs-ev-'), 1, 0) } });
    expect(r49.health.gepac.ok).toBe(false);
    expect(r49.events.filter((e) => e.id.startsWith('cs-ev-'))).toHaveLength(100);
    const r50 = combineMany({ lisbon: block(many(2, 'lx-ev-')), others: { gepac: block(many(50, 'cs-ev-'), many(100, 'cs-ev-'), 1, 0) } });
    expect(r50.health.gepac.ok).toBe(true);
    expect(r50.events.filter((e) => e.id.startsWith('cs-ev-'))).toHaveLength(50);
  });
  test('a duplicate between two Cascais sources is dropped once; a Lisbon duplicate wins over both', () => {
    const lis = [lx('lx-ev-1', 'Conto', ['2026-12-19'], 'Sala')];
    const g = mk('g1', 'Conto', '2026-12-19', 'Sala');
    const t = mk('t1', 'Conto', '2026-12-19', 'Sala');
    const r = combineMany({ lisbon: block(lis), others: { gepac: block([g]), tgv: block([t]) } });
    expect(r.events.map((e) => e.id)).toEqual(['lx-ev-1']);
    const r2 = combineMany({ lisbon: block([]), others: { gepac: block([g]), tgv: block([t]) } });
    expect(r2.events.map((e) => e.id)).toEqual(['cs-ev-g1']);
  });
});

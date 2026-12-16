// Plan 006 · Cascais events. Synthetic fixtures only; no network, no importer activation.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { checkVolume } from '../../scripts/audit.mjs';
import { normaliseRecord, normaliseFeed, crossMatch, combine, upcoming, onDates, lisbonDay, assertReusable, familyAudience } from './normalise.mjs';

const sources = JSON.parse(readFileSync(new URL('./sources.json', import.meta.url), 'utf8'));
const prod = JSON.parse(readFileSync(new URL('../../public/data/events.json', import.meta.url), 'utf8'));

const raw = (uid, extra = {}) => ({ uid, title: `Evento ${uid}`, url: `https://example.org/e/${uid}`, venue: 'Sala Fictícia', audience: ['familias'], occurrences: [{ start: '2026-12-19' }], ...extra });
const lx = (id, title, dates, venue) => ({ id, title, venue, dates, start: dates[0], end: dates.at(-1), municipality: 'Lisboa', setting: 'unknown' });
const many = (n, prefix) => Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i}`, title: `T${i}`, dates: ['2026-12-20'], start: '2026-12-20', end: '2026-12-20', municipality: prefix === 'cs-ev-' ? 'Cascais' : 'Lisboa' }));

test.describe('sources.json assessment', () => {
  test('every source has the required fields and an assessment date', () => {
    expect(sources.assessed).toBe('2026-12-16');
    expect(sources.sources.length).toBeGreaterThanOrEqual(2);
    for (const s of sources.sources) {
      for (const k of ['id', 'publisher', 'url', 'licence', 'accessMethod', 'pagination', 'occurrenceSemantics', 'cancellationSignal', 'assessed', 'decision', 'reason']) expect(s[k], `${s.id}.${k}`).toBeTruthy();
      expect(s.url).toMatch(/^https:\/\//);
      expect(s.assessed).toBe('2026-12-16');
      expect(typeof s.reuse.automatedAllowed).toBe('boolean');
    }
  });
  test('a source is only "viable" if reuse is explicitly allowed and a machine-readable access exists', () => {
    for (const s of sources.sources) {
      if (s.decision === 'viable') {
        expect(s.reuse.automatedAllowed, s.id).toBe(true);
        expect(s.reuse.evidenceUrl, s.id).toMatch(/^https:\/\//);
      } else expect(s.reuse.automatedAllowed, s.id).not.toBe(true);
    }
  });
  test('unsuitable sources state why, and no importer is activated', () => {
    for (const s of sources.sources.filter((x) => x.decision !== 'viable')) expect(s.reason.length, s.id).toBeGreaterThan(30);
    expect(sources.importerActivated).toBe(false);
    expect(sources.sources.every((s) => !s.reuse.automatedAllowed)).toBe(sources.sources.every((s) => s.decision !== 'viable'));
  });
  test('activation guard refuses any source not cleared for automated reuse', () => {
    for (const s of sources.sources) {
      if (s.reuse.automatedAllowed) expect(() => assertReusable(s)).not.toThrow();
      else expect(() => assertReusable(s)).toThrow(/not cleared/);
    }
    expect(() => assertReusable({ id: 'x', reuse: {} })).toThrow();
    expect(() => assertReusable(undefined)).toThrow();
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

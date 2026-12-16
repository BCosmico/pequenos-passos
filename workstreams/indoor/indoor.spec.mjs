// Plan 004 · indoor venue candidates. Pure data/rule tests (no browser). Fixtures are synthetic.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { validateCandidate, activeOffers, indoorOffers, bucketMatches, ageFilter, eventSetting, overlapCandidates, CATEGORIES } from './rules.mjs';

const TODAY = '2026-12-16';
const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const data = read('./venues.json');
const places = read('../../public/data/places.json');
const byId = Object.fromEntries(data.candidates.map((c) => [c.id, c]));

const source = { url: 'https://example.org/p', kind: 'official', fetched: TODAY, claims: ['x'] };
const offer = (venue, slug, extra = {}) => ({ id: `${venue}#${slug}`, name: slug, type: 'permanent', setting: 'unknown', settingQuote: null, ages: null, price: { status: 'unknown', text: '' }, booking: { status: 'unknown', text: '' }, ...extra });
const venue = (slug, extra = {}) => ({ id: `indoor:${slug}`, status: 'listing_only', category: 'museum_science', setting: 'unknown', reviewed: TODAY, coordinates: null, sources: [source], reuse: { status: 'terms-not-read' }, offers: [], ...extra });

test.describe('venues.json', () => {
  test('has at least twelve investigated candidates in both municipalities and every category', () => {
    expect(data.candidates.length).toBeGreaterThanOrEqual(12);
    expect(new Set(data.candidates.map((c) => c.municipality))).toEqual(new Set(['Lisboa', 'Cascais']));
    expect(new Set(data.candidates.map((c) => c.category))).toEqual(new Set(CATEGORIES));
    expect(new Set(data.candidates.map((c) => c.id)).size).toBe(data.candidates.length);
  });
  test('every record is internally valid', () => {
    for (const c of data.candidates) expect(validateCandidate(c, TODAY), c.id).toEqual([]);
  });
  test('each hold or negative has a reason; each positive has an evidence link and date', () => {
    for (const c of data.candidates) {
      if (['hold', 'no_offer_found'].includes(c.status)) expect(c.holdReason?.length, c.id).toBeGreaterThan(20);
      else {
        expect(c.sources.some((s) => s.claims.length && s.fetched === TODAY && s.url.startsWith('https://')), c.id).toBe(true);
        for (const o of c.offers) if (o.ages) expect(o.ages.quote, o.id).toBeTruthy();
      }
    }
  });
  test('no coordinates were guessed', () => {
    for (const c of data.candidates) expect(c.coordinates, c.id).toBeNull();
  });
  test('shortlist is exactly the venues whose indoor setting is stated by the operator', () => {
    const shortlist = data.candidates.filter((c) => c.status === 'shortlist').map((c) => c.id).sort();
    expect(shortlist).toEqual(['indoor:anima-park-cascais', 'indoor:sandcastle-lisboa']);
    for (const c of data.candidates.filter((c) => c.status === 'shortlist')) expect(c.offers.every((o) => o.settingQuote)).toBe(true);
  });
  test('catalogue comparison: every computed overlap is documented, and co-located IDs exist', () => {
    const ids = new Set(places.map((p) => p.id));
    for (const c of data.candidates) {
      const documented = new Set(c.catalogue.matches.map((m) => m.id));
      for (const m of c.catalogue.matches) expect(ids.has(m.id), `${c.id} -> ${m.id}`).toBe(true);
      for (const o of overlapCandidates(c, places)) {
        if (['alto-do-duque-lisboa'].some((s) => c.id.endsWith(s))) continue; // generic words only; reviewed manually
        expect(documented.has(o.id), `${c.id} overlaps ${o.id} via ${o.via} but is not documented`).toBe(true);
      }
    }
  });
  test('same-operator links are never duplicated as venues', () => {
    expect(byId['indoor:mhnc-lisboa'].catalogue.matches[0]).toMatchObject({ id: 'lx-jd-4149', relation: 'same-operator' });
    expect(byId['indoor:gulbenkian-lisboa'].catalogue.matches[0]).toMatchObject({ id: 'lx-jd-4183', relation: 'same-operator' });
  });
});

test.describe('acceptance checks', () => {
  test('mixed venue: only the indoor offer reaches the Indoor filter, not the whole venue', () => {
    const v = byId['indoor:playbowling-cascais'];
    expect(v.setting).toBe('mixed');
    const hits = indoorOffers([v], TODAY);
    expect(hits).toEqual([{ venue: v.id, offer: 'indoor:playbowling-cascais#indoor-activities' }]);
  });
  test('mixed venue fixture: validator requires both an indoor and a non-indoor offer', () => {
    const v = venue('m', { setting: 'mixed', offers: [offer('indoor:m', 'room', { setting: 'indoor', settingQuote: 'sala interior' }), offer('indoor:m', 'garden')] });
    expect(validateCandidate(v, TODAY)).toEqual([]);
    v.offers.pop();
    expect(validateCandidate(v, TODAY).join()).toContain('mixed needs');
  });
  test('temporary workshop: appears until its last date, then expires; never makes the venue indoor', () => {
    const w = byId['indoor:museu-marioneta-lisboa'];
    expect(activeOffers(w, '2027-01-31')).toHaveLength(1);
    expect(activeOffers(w, '2027-02-01')).toHaveLength(0);
    expect(w.setting).toBe('unknown');
    expect(indoorOffers([w], TODAY)).toEqual([]);
    const fx = venue('ws', { offers: [offer('indoor:ws', 'wk', { type: 'dated', dates: ['2026-12-19'], setting: 'indoor', settingQuote: 'sala' })] });
    expect(indoorOffers([fx], '2026-12-19')).toHaveLength(1);
    expect(indoorOffers([fx], '2026-12-20')).toHaveLength(0);
    expect(activeOffers(fx, '2026-12-20')).toEqual([]);
  });
  test('family programme with unknown ages is hidden by any age filter and counted', () => {
    const l = byId['indoor:luca-teatro-lisboa'].offers;
    for (const b of ['baby', 'toddler', 'preschool', 'school']) expect(bucketMatches(l[0].ages, b)).toBe(false);
    const { shown, hidden } = ageFilter(l, ['toddler']);
    expect(shown).toHaveLength(0);
    expect(hidden).toHaveLength(1);
    expect(ageFilter(l, []).shown).toHaveLength(1); // no filter selected: not hidden
  });
  test('age buckets need the whole bucket covered by stated ages', () => {
    const sand = byId['indoor:sandcastle-lisboa'].offers[0].ages; // 1-7
    expect(['baby', 'toddler', 'preschool', 'school'].map((b) => bucketMatches(sand, b))).toEqual([false, true, true, false]);
    const anima = byId['indoor:anima-park-cascais'].offers[0].ages; // 4-14
    expect(['baby', 'toddler', 'preschool', 'school'].map((b) => bucketMatches(anima, b))).toEqual([false, false, false, true]);
    const baby = byId['indoor:oceanario-lisboa'].offers.find((o) => o.name.includes('Bebés')).ages; // 0-3
    expect(['baby', 'toddler', 'preschool'].map((b) => bucketMatches(baby, b))).toEqual([true, true, false]);
    expect(bucketMatches({ min: 6, max: null }, 'school')).toBe(true); // open-ended
  });
  test('event at an indoor venue does not inherit the venue or offer setting', () => {
    const sand = byId['indoor:sandcastle-lisboa'];
    expect(sand.setting).toBe('indoor');
    expect(eventSetting({ id: 'ev-1', venueId: sand.id, title: 'Festa', setting: 'indoor' })).toBe('unknown');
    expect(eventSetting({ id: 'ev-2', venueId: sand.id, setting: 'indoor', settingQuote: 'A sessão decorre na sala interior' })).toBe('indoor');
    expect(eventSetting({ id: 'ev-3', venueId: sand.id })).toBe('unknown');
  });
  test('library warning stays: libraries are not part of this feed and never satisfy a family indoor search', () => {
    expect(data.candidates.some((c) => c.id.includes('biblioteca'))).toBe(false);
    expect(places.filter((p) => p.kind === 'library').every((p) => !data.candidates.some((c) => c.id === 'indoor:' + p.id))).toBe(true);
  });
});

test.describe('validator rejects unsupported claims', () => {
  const bad = (v) => validateCandidate(v, TODAY).join(' | ');
  test('indoor without an operator quote', () => {
    expect(bad(venue('a', { setting: 'indoor', offers: [offer('indoor:a', 'x', { setting: 'indoor' })] }))).toContain('needs an operator quote');
  });
  test('press or non-official source is not evidence', () => {
    expect(bad(venue('b', { sources: [{ ...source, kind: 'press' }] }))).toContain('only official');
  });
  test('http source, future fetch date and missing claims', () => {
    expect(bad(venue('c', { sources: [{ ...source, url: 'http://example.org' }] }))).toContain('https');
    expect(bad(venue('d', { sources: [{ ...source, fetched: '2027-01-01' }] }))).toContain('fetched date');
    expect(bad(venue('e', { sources: [{ ...source, claims: [] }] }))).toContain('needs an official source with claims');
  });
  test('ages without quote, stated price without text, hold without reason, bad id', () => {
    expect(bad(venue('f', { offers: [offer('indoor:f', 'o', { ages: { min: 1, max: 3, statedBy: 'operator' } })] }))).toContain('ages need');
    expect(bad(venue('g', { offers: [offer('indoor:g', 'o', { price: { status: 'stated', text: '' } })] }))).toContain('stated price');
    expect(bad(venue('h', { status: 'hold' }))).toContain('hold needs a reason');
    expect(bad({ ...venue('i'), id: 'Indoor:I' })).toContain('id must match');
  });
  test('venue marked unknown but with an indoor offer must be mixed', () => {
    const v = venue('j', { offers: [offer('indoor:j', 'o', { setting: 'indoor', settingQuote: 'interior' })] });
    expect(bad(v)).toContain('use mixed');
  });
  test('coordinates need a source', () => {
    expect(bad(venue('k', { coordinates: { lat: 38.7, lon: -9.1 } }))).toContain('coordinates');
  });
});

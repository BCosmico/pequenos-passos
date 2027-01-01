// Deterministic, synthetic fixtures for plan 007. No real venue data, no real coordinates.
import { test as base, expect } from '@playwright/test';

export { expect };
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' });
export const dayOffset = (n) => fmt.format(new Date(Date.now() + n * 864e5));

const LONG = 'Parque-Infantil-Extraordinariamente-Comprido-Sem-Espacos-Para-Testar-Quebra-De-Linha-1234567890';
const base_ = { ages: [], address: 'Rua Fictícia 1', lat: 38.7, lon: -9.15, credit: 'Fixture (synthetic)' };
export const places = [
  { ...base_, id: 'fx-all', name: 'Fixture All Amenities', municipality: 'Lisboa', kind: 'park', setting: 'outdoor', ages: ['toddler'] },
  { ...base_, id: 'fx-indoor-lib', name: 'Fixture Library Indoor', municipality: 'Lisboa', kind: 'library', setting: 'indoor', website: 'https://example.org/lib' },
  { ...base_, id: 'fx-indoor-lib2', name: 'Fixture Library Two', municipality: 'Cascais', kind: 'library', setting: 'indoor', ages: ['baby', 'toddler'] },
  { ...base_, id: 'fx-play', name: 'Fixture Playground', municipality: 'Lisboa', kind: 'playground', setting: 'outdoor', ages: ['preschool'], equipment: ['slide', 'swing'] },
  { ...base_, id: 'fx-play-cas', name: 'Fixture Cascais Playground', municipality: 'Cascais', kind: 'playground', setting: 'outdoor', lat: 38.69, lon: -9.42 },
  { ...base_, id: 'fx-long', name: LONG, municipality: 'Lisboa', kind: 'playground', setting: 'outdoor', address: 'Avenida-Com-Nome-Muito-Comprido-E-Sem-Espacos-Para-Testar-Quebra-1234567890' },
  { ...base_, id: 'fx-unknown', name: 'Fixture Unknown Setting', municipality: 'Lisboa', kind: 'park', setting: 'unknown' },
];
// Pad so that "Show more" appears (page size is 40).
for (let i = 0; i < 45; i++) places.push({ ...base_, id: `fx-pad-${i}`, name: `Fixture Pad ${String(i).padStart(2, '0')}`, municipality: 'Lisboa', kind: 'playground', setting: 'outdoor' });

export const events = [
  { id: 'fx-ev-1', title: 'Fixture Event Today', url: 'https://example.org/ev1', venue: 'Fixture Hall', dates: [dayOffset(0)], start: dayOffset(0), end: dayOffset(0), price: null, ages: [], setting: 'unknown', municipality: 'Lisboa', credit: 'Fixture' },
  { id: 'fx-ev-2', title: 'Fixture Event Later', url: 'https://example.org/ev2', venue: null, dates: [dayOffset(10)], start: dayOffset(10), end: dayOffset(10), price: '5 €', ages: [], setting: 'unknown', municipality: 'Lisboa', credit: 'Fixture' },
];

const fact = (value) => ({ value, checked: '2026-12-15', url: 'https://example.org/evidence' });
export const amenities = {
  'fx-all': { parking: fact('free'), shade: fact('partial'), stroller: fact('accessible'), cafe: fact('onsite') },
  'fx-play': { parking: fact('paid'), shade: fact('none') },
};


/** Test with automatic external-request guard: nothing leaves localhost. */
export const test = base.extend({
  external: [async ({ context }, use) => {
    const hits = [];
    await context.route((url) => !/^(localhost|127\.0\.0\.1)$/.test(url.hostname), (route) => {
      hits.push(route.request().url());
      route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>stub</title>stubbed external page' });
    });
    await use(hits);
  }, { auto: true }],
});

/**
 * Routes data, weather and tiles, then opens the page.
 * opts: weather 'rain'|'hot'|'none'|'500'|'abort'|'garbage'|'null', tiles 'ok'|'abort',
 *       placesStatus, eventsStatus, geo 'denied'|'unavailable'|'timeout'|'ok'|undefined,
 *       storage 'blocked'|undefined, clipboard 'ok'|'fail', share boolean, theme, lang
 */
export async function open(page, opts = {}) {
  const { weather = 'none', tiles = 'ok', placesStatus = 200, eventsStatus = 200, geo, storage, clipboard = 'ok', share = false, lang } = opts;
  await page.route('**/data/places.json', (r) => placesStatus === 200 ? r.fulfill({ json: opts.places ?? places }) : r.fulfill({ status: placesStatus, body: 'x' }));
  await page.route('**/data/events.json', (r) => eventsStatus === 200 ? r.fulfill({ json: opts.events ?? events }) : r.fulfill({ status: eventsStatus, body: 'x' }));
  await page.route('**/forecast.json', (r) => {
    const day = (extra) => ({ data: [{ forecastDate: dayOffset(0), ...extra }] });
    if (weather === 'rain') return r.fulfill({ json: day({ precipitaProb: '80' }) });
    if (weather === 'hot') return r.fulfill({ json: day({ tMax: '31' }) });
    if (weather === '500') return r.fulfill({ status: 500, body: 'oops' });
    if (weather === 'abort') return r.abort('failed');
    if (weather === 'garbage') return r.fulfill({ status: 200, body: '<html>not json' });
    if (weather === 'null') return r.fulfill({ json: null });
    return r.fulfill({ json: day({}) });
  });
  await page.route('https://tiles.openfreemap.org/**', (route) => {
    if (tiles === 'abort') return route.abort();
    if (route.request().url().endsWith('/styles/positron')) {
      return route.fulfill({ json: {
        version: 8,
        sources: { openmaptiles: { type: 'vector', tiles: ['https://tiles.openfreemap.org/mock/{z}/{x}/{y}.pbf'] } },
        layers: [{ id: 'roads', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation' }],
      } });
    }
    return route.fulfill({ contentType: 'application/x-protobuf', body: Buffer.alloc(0) });
  });
  await page.route('**/pequenos-passos/', async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(/(<script[^>]+id="community"[^>]*>).*?<\/script>/s,
      '$1' + JSON.stringify({ amenities: opts.amenities ?? amenities, comments: {} }) + '</script>');
    await route.fulfill({ response, body });
  });
  await page.addInitScript(({ geo, storage, clipboard, share }) => {
    window.__calls = { geo: 0, share: [], clip: [] };
    if (geo) {
      const g = {
        getCurrentPosition: (ok, err) => {
          window.__calls.geo++;
          if (geo === 'ok') return ok({ coords: { latitude: 38.70, longitude: -9.15 } }); // synthetic point
          if (geo === 'denied') return err({ code: 1 });
          if (geo === 'timeout') return err({ code: 3 });
        },
      };
      if (geo === 'unavailable') Object.defineProperty(navigator, 'geolocation', { value: undefined, configurable: true });
      else Object.defineProperty(navigator, 'geolocation', { value: g, configurable: true });
    }
    if (storage === 'blocked') {
      Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); }, configurable: true });
    }
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: (t) => { window.__calls.clip.push(t); return clipboard === 'ok' ? Promise.resolve() : Promise.reject(new Error('denied')); },
    } });
    if (share) Object.defineProperty(navigator, 'share', { configurable: true, value: (d) => { window.__calls.share.push(d); return Promise.resolve(); } });
  }, { geo, storage, clipboard, share });
  if (lang) await page.addInitScript((l) => { try { localStorage.setItem('lang', JSON.stringify(l)); } catch {} }, lang);
  await page.goto('./');
  await expect(page.locator('#status')).toContainText(/\d/);
}

export const count = async (page) => Number((await page.locator('#status').innerText()).match(/^(\d+)/)[1]);

export const overflow = (page) => page.evaluate(() => {
  const w = document.documentElement.clientWidth;
  const wide = [...document.querySelectorAll('body *')].filter((el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && cs.visibility !== 'hidden' && (r.right > w + 1 || r.left < -1) && !el.closest('.sr, .leaflet-container');
  }).map((el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : ''));
  return { page: document.documentElement.scrollWidth > w, wide: wide.slice(0, 5) };
});

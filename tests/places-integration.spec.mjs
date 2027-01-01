import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { auditPlaces } from '../scripts/audit.mjs';
import { idAliases, checkAliases, resolveIds } from '../src/aliases.mjs';
import { prepareCommunity } from '../scripts/community.mjs';
import { openSearch, openAmenities } from './fixtures/plan012.mjs';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const places = read('../public/data/places.json');
const ids = new Set(places.map(p => p.id));
const today = () => new Intl.DateTimeFormat('en-CA', {timeZone: 'Europe/Lisbon'}).format(new Date());

test('plan 002: restored parks are published, duplicates and shared-pin records are not', () => {
  for (const id of ['lx-jd-4159', 'lx-jd-4239']) expect(ids.has(id), id).toBe(true);
  for (const id of ['lx-jd-4160', 'lx-bib-310', ...Object.keys(idAliases)]) expect(ids.has(id), id).toBe(false);
  for (const target of Object.values(idAliases)) expect(ids.has(target), target).toBe(true);
});

test('plan 002: allow-list needs the exact ID and name; the name regex is not loosened', () => {
  const park = (id, name) => ({ id, name, kind: 'park', ages: [], equipment: [] });
  const out = auditPlaces([
    park('lx-jd-1', 'Alameda Keil do Amaral'), // right name, wrong ID
    park('lx-jd-4159', 'Alameda Outro Nome'),   // right ID, wrong name
    park('lx-jd-4160', 'Alameda Keil do Amaral'),
    park('lx-jd-9', 'Praça Qualquer'),
    park('lx-jd-4159x-1', 'x'),
  ]);
  expect(out.places).toHaveLength(0);
  expect(auditPlaces([park('lx-jd-4159', 'Alameda Keil do Amaral'), park('lx-jd-4239', 'Praça Rainha Santa')]).places).toHaveLength(2);
});

test('plan 002: alias map is valid and rejects self, circular and missing targets', () => {
  expect(() => checkAliases(idAliases, ids)).not.toThrow();
  expect(() => checkAliases({ a: 'a' }, new Set(['a']))).toThrow(/self/);
  expect(() => checkAliases({ a: 'b', b: 'a' }, new Set(['a', 'b']))).toThrow(/chain or cycle/);
  expect(() => checkAliases({ a: 'b', b: 'c' }, new Set(['b', 'c']))).toThrow(/chain or cycle/);
  expect(() => checkAliases({ a: 'zzz' }, new Set(['a']))).toThrow(/missing target/);
  for (const [from, to] of Object.entries(idAliases)) expect(from).not.toBe(to);
});

test('plan 002: resolveIds migrates, dedupes and tolerates junk', () => {
  expect(resolveIds(['lx-jd-4158', 'x', 'lx-jd-4157', 'lx-jd-4237', 'lx-jd-4238', 7, null]))
    .toEqual(['lx-jd-4157', 'x', 'lx-jd-4238']);
  expect(resolveIds('nope')).toEqual([]);
  expect(resolveIds(['constructor', 'toString'])).toEqual(['constructor', 'toString']);
});

test('plan 002: amenities and comments keyed by an old ID resolve to the canonical ID', () => {
  const f = (value, url = 'https://example.org/a') => ({ value, url, checked: '2026-12-16', evidence: 'x' });
  const ps = [{ id: 'new' }];
  const { amenities, comments } = prepareCommunity(ps,
    { old: { parking: f('free'), cafe: f('onsite') }, new: { parking: f('paid') } },
    { old: [{ date: '2026-01-01', text: 'a' }], new: [{ date: '2026-02-01', text: 'b' }] },
    { old: 'new' });
  expect(amenities.new.parking.value).toBe('paid'); // canonical wins
  expect(amenities.new.cafe.value).toBe('onsite');
  expect(comments.new.map(c => c.text)).toEqual(['b', 'a']);
  expect(amenities.old).toBeUndefined();
});

test('plan 003: route labels are validated, only for pushchair facts', () => {
  const base = { value: 'accessible', url: 'https://example.org/a', checked: '2026-12-16', evidence: 'x' };
  const run = fact => prepareCommunity([{ id: 'p' }], { p: { stroller: fact } }, {});
  expect(run({ ...base, route: 'entrance_only', scope: 'pushchair', published: '2013-10-17' }).amenities.p.stroller.route).toBe('entrance_only');
  expect(() => run({ ...base, route: 'route_confirmed', scope: 'pushchair', published: '2013-10-17' })).toThrow();
  expect(() => run({ ...base, route: 'entrance_only' })).toThrow();
  expect(() => prepareCommunity([{ id: 'p' }], { p: { cafe: { ...base, value: 'onsite', route: 'entrance_only', scope: 's', published: '2013-10-17' } } }, {})).toThrow();
});

test('plan 003: only Ribeira dos Mochos carries a route label; generic-ramp places have no pushchair fact', () => {
  const { amenities } = prepareCommunity(places, read('../data/amenities.json'), {});
  const labelled = Object.entries(amenities).filter(([, a]) => a.stroller?.route).map(([id]) => id);
  expect(labelled).toEqual(['cs-pi-66']);
  expect(amenities['cs-pi-66'].stroller.route).toBe('entrance_only_sand');
  const pushchair = Object.entries(amenities).filter(([, a]) => ['easy', 'accessible'].includes(a.stroller?.value)).map(([id]) => id);
  expect(pushchair).toEqual(['cs-pi-66']);
  for (const id of ['cs-pi-29', 'cs-pi-33', 'cs-pi-84', 'cs-pi-120']) expect(amenities[id]?.stroller, id).toBeUndefined();
});

test('plan 002: a stored favourite under an old ID migrates to the canonical ID, deduped', async ({ page }) => {
  await page.route('**/forecast.json', r => r.fulfill({ json: { data: [{ forecastDate: today(), precipitaProb: '0' }] } }));
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('favs', JSON.stringify(['lx-jd-4158', 'lx-jd-4157', 'lx-jd-4237', 'cs-pi-66']));
    }
  });
  await page.goto('./');
  await expect(page.locator('.card').first()).toBeVisible();
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('favs')))).toEqual(['lx-jd-4157', 'lx-jd-4238', 'cs-pi-66']);
  await page.click('#favs');
  await expect(page.locator('#list .heart[aria-pressed=true]')).toHaveCount(3);
});

test('plan 002: broken or private storage does not break the app', async ({ page }) => {
  await page.route('**/forecast.json', r => r.fulfill({ json: { data: [] } }));
  await page.addInitScript(() => localStorage.setItem('favs', '{not json'));
  await page.goto('./');
  await expect(page.locator('.card').first()).toBeVisible();
});

test('plan 003: Ribeira dos Mochos shows the entrance-only label in PT and EN and still passes the filter', async ({ page }) => {
  await page.route('**/forecast.json', r => r.fulfill({ json: { data: [{ forecastDate: today(), precipitaProb: '0' }] } }));
  await page.goto('./');
  await openAmenities(page);
  await page.click('[data-amenity=stroller]');
  await openSearch(page);
  await page.fill('#q', 'Ribeira dos Mochos');
  const card = page.locator('.card', { hasText: 'Ribeira dos Mochos' });
  await expect(card).toHaveCount(1);
  const label = card.locator('[data-route=entrance_only_sand]');
  await expect(label).toHaveText('Entrada com carrinho confirmada, depois areia; percurso por confirmar');
  await expect(label).not.toContainText(/rampa/i);
  await page.click('#lang');
  await expect(label).toHaveText('Pushchair entrance confirmed, then sand; route not confirmed');
  await expect(label).not.toContainText(/ramp/i);
  // Torre dos Mochos has no such fact: filtered out
  await page.fill('#q', 'Torre dos Mochos');
  await expect(page.locator('.card')).toHaveCount(0);
});

test('plan 003: generic ramp or icon evidence never qualifies for the pushchair filter', async ({ page }) => {
  const fact = value => ({ value, checked: '2026-12-16', url: 'https://example.org/a' });
  const amenities = { entrance: { stroller: { ...fact('accessible'), route: 'entrance_only' } }, ramp: {}, no: { stroller: fact('no') } };
  const ps = Object.keys(amenities).map(id => ({
    id, name: id, municipality: 'Lisboa', ages: [], kind: 'playground', setting: 'outdoor', credit: 'Test',
    equipment: id === 'ramp' ? ['Rampa de acesso'] : [],
  }));
  await page.route('**/forecast.json', r => r.fulfill({ json: { data: [] } }));
  await page.route('**/data/places.json', r => r.fulfill({ json: ps }));
  await page.route('**/pequenos-passos/', async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace(/(<script[^>]+id="community"[^>]*>).*?<\/script>/s,
      '$1' + JSON.stringify({ amenities, comments: {} }) + '</script>');
    await route.fulfill({ response, body });
  });
  await page.goto('./');
  await expect(page.locator('.card')).toHaveCount(3);
  await openAmenities(page);
  await page.click('[data-amenity=stroller]');
  await expect(page.locator('.card h3')).toHaveText(['entrance']);
  await expect(page.locator('[data-route=entrance_only]')).toHaveText('Entrada com carrinho confirmada; percurso até ao parque infantil por confirmar');
});

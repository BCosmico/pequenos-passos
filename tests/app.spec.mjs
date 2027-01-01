import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { day, openPanel, openAmenities } from './fixtures/plan012.mjs';

const today = () => new Intl.DateTimeFormat('en-CA', {timeZone: 'Europe/Lisbon'}).format(new Date());

const count = async (page) => Number((await page.locator('#status').innerText()).match(/^(\d+)/)[1]);

test.beforeEach(async ({ page }) => {
  await page.route('**/forecast.json', (r) => r.fulfill({ json: { data: [{ forecastDate: today(), precipitaProb: '80' }] } }));
  await page.goto('./');
  await expect(page.locator('.card').first()).toBeVisible();
});

test('shows real municipal places in both municipalities', async ({ page }) => {
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  await expect(page.locator('footer .version')).toHaveText('v' + version);
  await expect(page.locator('.card').first()).toContainText('Parque infantil');
  expect(await count(page)).toBeGreaterThan(300);
  await openPanel(page);
  await page.selectOption('#muni', 'Cascais');
  await expect(page.locator('.card').first()).toContainText('Cascais');
});

test('school age alone never qualifies for preschool', async ({page}) => {
  const p = {id: 'school', name: 'Example', municipality: 'Lisboa', ages: ['school'], kind: 'playground', setting: 'outdoor', credit: 'Test'};
  await page.route('**/data/places.json', (r) => r.fulfill({json: [p, {...p, id: 'preschool', name: 'Preschool', ages: ['preschool']}]}));
  await page.reload();
  await expect(page.locator('.card')).toHaveCount(2);
  await openPanel(page);
  await page.click('[data-age=preschool]');
  await expect(page.locator('.card')).toHaveCount(1);
  await expect(page.locator('.card h3')).toHaveText('Preschool');
});

test('amenity filters require evidence, combine and work in English on a hot day', async ({page}) => {
  const fact = (value) => ({value, checked: '2026-12-15', url: 'https://example.org/data'});
  const all = {parking: fact('free'), shade: fact('partial'), stroller: fact('accessible'), cafe: fact('onsite')};
  const amenities = {all, absent: {parking: fact('none')}, unknown: {}};
  for (const key of Object.keys(all)) amenities[key] = {...all, [key]: fact(key === 'stroller' ? 'difficult' : 'none')};
  const places = Object.keys(amenities).map(id => ({
    id, name: id, municipality: 'Lisboa', ages: [], kind: 'park', setting: 'outdoor', credit: 'Test',
  }));
  await page.route('**/data/places.json', r => r.fulfill({json: places}));
  await page.route('**/pequenos-passos/', async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(/(<script[^>]+id="community"[^>]*>).*?<\/script>/s,
      '$1' + JSON.stringify({amenities, comments:{}}) + '</script>');
    await route.fulfill({response, body});
  });
  await page.route('**/forecast.json', r => r.fulfill({json: {data: [
    {forecastDate: '2000-01-01', precipitaProb: '99'}, {forecastDate: today(), tMax: '30'}
  ]}}));
  const soon = {id: 'ev', title: 'Evento', url: 'https://example.org/ev', venue: null, dates: [day(1)], start: day(1), end: day(1), price: null, ages: [], setting: 'unknown', municipality: 'Lisboa', credit: 'Test'};
  await page.route('**/data/events.json', r => r.fulfill({json: [soon]}));
  await page.reload();
  await expect(page.locator('#rain')).toContainText('30 °C');
  await page.click('#heat-btn');
  expect(await count(page)).toBe(4);
  await expect(page.locator('#rain')).toBeHidden();
  await openAmenities(page);
  for (const [key, expected] of [['parking', 3], ['stroller', 2], ['cafe', 1]]) {
    await page.click('[data-amenity=' + key + ']');
    expect(await count(page)).toBe(expected);
  }
  await expect(page.locator('.card h3')).toHaveText('all');
  // Cards carry no facility section. The caveat sits beside the filters.
  await expect(page.locator('.card').getByText('Planear a visita')).toHaveCount(0);
  await expect(page.locator('.card').getByText('Entrada com carrinho')).toHaveCount(0);
  await expect(page.locator('#amenities')).toContainText('não garantem essas condições na zona de brincar');
  await page.click('#lang');
  await expect(page.locator('#amenities')).toContainText('may not extend to the play area');
  await expect(page.locator('.card').getByText('Plan your visit')).toHaveCount(0);
  await expect(page.locator('#active-count')).toHaveText(/^\(?4\)?$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  // Amenities are place-only filters, and a used banner stays hidden.
  await expect(page.locator('#events-strip li.event')).toHaveCount(1);
  await expect(page.locator('#rain')).toBeHidden();
});

test('strict age filter hides unknown ages and says so', async ({ page }) => {
  const before = await count(page);
  await openPanel(page);
  await page.click('[data-age=toddler]');
  const after = await count(page);
  expect(after).toBeLessThan(before);
  await expect(page.locator('#status')).toContainText('ocultos');
  for (const b of await page.locator('.card .badge.ok').allInnerTexts()) expect(b).toContain('1–3');
});

test('indoor filter only shows indoor venues and never marks parks indoor', async ({ page }) => {
  await openPanel(page);
  await page.click('#indoor');
  const n = await count(page);
  expect(n).toBeGreaterThan(0);
  await expect(page.locator('.card .badge.outdoor')).toHaveCount(0);
  await expect(page.locator('.card').first()).toContainText('não confirmado');
});

test('rain forecast offers indoor filter', async ({ page }) => {
  await expect(page.locator('#rain')).toContainText('80%');
  await page.click('#rain-btn');
  await expect(page.locator('#indoor')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#rain')).toBeHidden();
});

test('events section hides indoor-unconfirmed events instead of guessing', async ({ page }) => {
  const soon = {id: 'ev', title: 'Evento sem local', url: 'https://example.org/ev', venue: null, dates: [day(1)], start: day(1), end: day(1), price: null, ages: [], setting: 'unknown', municipality: 'Lisboa', credit: 'Test'};
  await page.route('**/data/events.json', r => r.fulfill({json: [soon]}));
  await page.reload();
  await expect(page.locator('#events-strip li.event')).toHaveCount(1);
  await openPanel(page);
  await page.click('#indoor');
  await expect(page.locator('#events li.event:visible')).toHaveCount(0);
  await expect(page.locator('#events-unconfirmed')).toContainText(/\b1\b/);
  await expect(page.locator('#events-unconfirmed')).toContainText(/ambiente/i);
});

test('location denied keeps working with municipality filter', async ({ page, context }) => {
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (_ok, err) => err({ code: 1 });
  });
  await openPanel(page);
  await page.click('#near');
  await expect(page.locator('#status')).toContainText('Sem localização');
  await page.selectOption('#muni', 'Lisboa');
  expect(await count(page)).toBeGreaterThan(0);
});

test('saved ages persist and no horizontal scroll', async ({ page }) => {
  await openPanel(page);
  await page.click('[data-age=baby]');
  await page.reload();
  await expect(page.locator('[data-age=baby]')).toHaveAttribute('aria-pressed', 'true');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});

test('map opens', async ({ page }) => {
  await page.click('#toggle-map');
  await expect(page.locator('#map .leaflet-container, #map.leaflet-container')).toBeVisible();
});

test('theme toggle overrides system dark mode and persists', async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ colorScheme: 'dark', locale: 'pt-PT', baseURL });
  const page = await ctx.newPage();
  await page.goto('./');
  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(await bg()).toBe('rgb(29, 31, 36)');
  await page.click('#theme');
  expect(await bg()).toBe('rgb(255, 248, 239)');
  await page.reload();
  expect(await bg()).toBe('rgb(255, 248, 239)');
  await ctx.close();
});

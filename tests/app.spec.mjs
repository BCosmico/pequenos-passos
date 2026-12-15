import { test, expect } from '@playwright/test';

const count = async (page) => Number((await page.locator('#status').innerText()).match(/^(\d+)/)[1]);

test.beforeEach(async ({ page }) => {
  await page.route('**/api.ipma.pt/**', (r) => r.fulfill({ json: { data: [{ precipitaProb: '80' }] } }));
  await page.goto('./');
  await expect(page.locator('.card').first()).toBeVisible();
});

test('shows real municipal places in both municipalities', async ({ page }) => {
  expect(await count(page)).toBeGreaterThan(300);
  await page.selectOption('#muni', 'Cascais');
  await expect(page.locator('.card').first()).toContainText('Cascais');
});

test('strict age filter hides unknown ages and says so', async ({ page }) => {
  const before = await count(page);
  await page.click('[data-age=toddler]');
  const after = await count(page);
  expect(after).toBeLessThan(before);
  await expect(page.locator('#status')).toContainText('ocultos');
  for (const b of await page.locator('.card .badge.ok').allInnerTexts()) expect(b).toContain('1–3');
});

test('indoor filter only shows indoor venues and never marks parks indoor', async ({ page }) => {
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
});

test('events tab hides indoor-unconfirmed events instead of guessing', async ({ page }) => {
  await page.click('[data-tab=events]');
  await page.click('#indoor');
  await expect(page.locator('#status')).toContainText('sem local interior confirmado');
});

test('location denied keeps working with municipality filter', async ({ page, context }) => {
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (_ok, err) => err({ code: 1 });
  });
  await page.click('#near');
  await expect(page.locator('#status')).toContainText('Sem localização');
  await page.selectOption('#muni', 'Lisboa');
  expect(await count(page)).toBeGreaterThan(0);
});

test('saved ages persist and no horizontal scroll', async ({ page }) => {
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

test('theme toggle overrides system dark mode and persists', async ({ browser }) => {
  const ctx = await browser.newContext({ colorScheme: 'dark', locale: 'pt-PT', baseURL: 'http://localhost:4321/pequenos-passos/' });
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

// Privacy and credits pages (plan 015 S4). Run against the default build: ads off.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { sources } from '../src/sources.mjs';

const pages = [
  { path: 'privacidade/', pt: 'Política de privacidade', en: 'Privacy policy' },
  { path: 'creditos/', pt: 'Créditos e licenças', en: 'Credits and licences' },
];
const asEnglish = (page) => page.addInitScript(() => {
  if (!localStorage.getItem('lang')) localStorage.setItem('lang', JSON.stringify('en'));
});

for (const info of pages) {
  for (const lang of ['pt', 'en']) {
    test(`${info.path} in ${lang}: one heading, right language, nothing external, no IPMA or ad text`, async ({ page, baseURL }) => {
      const external = [];
      page.on('request', (r) => { if (new URL(r.url()).origin !== new URL(baseURL).origin) external.push(r.url()); });
      if (lang === 'en') await asEnglish(page);
      await page.goto(info.path);
      await page.waitForLoadState('networkidle');
      await expect(page.locator('html')).toHaveAttribute('lang', lang === 'pt' ? 'pt-PT' : 'en');
      await expect(page).toHaveTitle(`${info[lang]} · Pequenos Passos`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(info[lang]);
      await expect(page.locator(`main [data-lang="${lang === 'pt' ? 'en' : 'pt'}"]`)).toBeHidden();
      expect(external).toEqual([]);
      const html = await page.content();
      expect(html).not.toMatch(/IPMA|AdSense|adsbygoogle|OWNER:/);
    });
  }

  test(`${info.path}: every relative link resolves`, async ({ page, request }) => {
    await page.goto(info.path);
    const links = await page.locator('a[href], link[rel="icon"], link[rel="manifest"], img[src]').evaluateAll((els) =>
      els.map((el) => el.getAttribute('href') ?? el.getAttribute('src')).filter((h) => !/^(https?:|mailto:|#)/.test(h)));
    expect(links.length).toBeGreaterThan(3);
    for (const href of new Set(links)) {
      // Astro's own stylesheet links are root-relative; hand-written ones must not be.
      if (!href.includes('/_astro/')) expect(href).not.toMatch(/^\//);
      expect((await request.get(new URL(href, page.url()).href)).status(), href).toBe(200);
    }
  });

  test(`${info.path}: no sideways scrolling in light or dark, 44 px buttons`, async ({ page }) => {
    for (const scheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const lang of ['pt', 'en']) {
        await page.goto(info.path);
        if (lang === 'en') await page.locator('#lang').click();
        for (const width of [320, 360, 412]) {
          await page.setViewportSize({ width, height: 800 });
          expect(await page.evaluate(() => document.documentElement.scrollWidth), `${scheme} ${lang} ${width}`).toBeLessThanOrEqual(width);
        }
        for (const id of ['#lang', '#theme']) {
          const box = await page.locator(id).boundingBox();
          expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
        }
        if (lang === 'en') await page.locator('#lang').click();
      }
    }
  });
}

test('language and theme carry over to the other pages and back', async ({ page }) => {
  await page.goto('privacidade/');
  await page.locator('#lang').click();
  await page.locator('#theme').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.locator('a.back').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  // And the other way round, from choices made on the main page.
  await page.locator('#lang').click();
  await page.locator('#theme').click();
  await page.goto('creditos/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-PT');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('a browser in another language gets English, and blocked storage does not break the page', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, locale: 'de-DE' });
  await context.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('privacidade/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.locator('#lang').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-PT');
  await page.locator('#theme').click();
  expect(errors).toEqual([]);
  await context.close();
});

test('without JavaScript the Portuguese text is readable', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('privacidade/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Política de privacidade');
  await expect(page.locator('#lang')).toBeHidden();
  await context.close();
});

test('the privacy page names the storage keys, the host and the map service', async ({ page }) => {
  await page.goto('privacidade/');
  const text = page.locator('main [data-lang="pt"]');
  for (const key of ['lang', 'pp:theme', 'ages', 'favs']) await expect(text.locator('code', { hasText: new RegExp(`^${key}$`) })).toBeVisible();
  await expect(text).toContainText('GitHub Pages');
  await expect(text).toContainText('tiles.openfreemap.org');
});

test('credits show every source with publisher, licence link and change note in both languages', async ({ page }) => {
  await page.goto('creditos/');
  for (const lang of ['pt', 'en']) {
    const root = page.locator(`main [data-lang="${lang}"]`);
    await expect(root.locator('[data-source]')).toHaveCount(sources.length);
    for (const source of sources) {
      const box = root.locator(`[data-source="${source.id}"]`);
      await expect(box).toBeVisible();
      await expect(box.locator('[data-publisher]')).toHaveText(source.publisher);
      await expect(box.locator('[data-licence]')).toHaveAttribute('href', source.licenceUrl);
      await expect(box.locator('[data-changes]')).toHaveText(source.changes[lang]);
      if (source.id !== 'map') await expect(box.locator('h3 a')).toHaveAttribute('href', source.url);
    }
    const map = root.locator('[data-source="map"]');
    await expect(map.locator('h3')).toHaveText('OpenFreeMap © OpenMapTiles Data from OpenStreetMap');
    for (const href of ['https://openfreemap.org', 'https://www.openmaptiles.org/', 'https://www.openstreetmap.org/copyright', 'https://creativecommons.org/licenses/by/4.0/']) {
      await expect(map.locator(`a[href="${href}"]`)).toHaveCount(1);
    }
    await expect(root.locator('[data-source="dwd"]')).toContainText(`${lang === 'pt' ? 'Fonte' : 'Source'}: Deutscher Wetterdienst`);
    if (lang === 'pt') await page.locator('#lang').click();
  }
});

test('the licence file carries each shipped package’s copyright line', async ({ request }) => {
  const body = await (await request.get('licencas.txt')).text();
  for (const name of ['leaflet', 'maplibre-gl', '@maplibre/maplibre-gl-leaflet', '@fontsource-variable/fredoka', '@fontsource-variable/nunito-sans']) {
    const licence = readFileSync(new URL(`../node_modules/${name}/LICENSE${name === 'maplibre-gl' ? '.txt' : ''}`, import.meta.url), 'utf8');
    const lines = licence.split(/\r?\n/).filter((l) => l.startsWith('Copyright '));
    expect(lines.length, name).toBeGreaterThan(0);
    for (const line of lines) expect(body).toContain(line.trim());
  }
});

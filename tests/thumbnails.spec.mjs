import { test, expect } from '@playwright/test';
import { readFileSync, statSync } from 'node:fs';
import { forecast } from '../scripts/forecast.mjs';
import { thumbnail } from '../src/thumbnails.mjs';

test('an IPMA outage leaves no invented forecast', async () => {
  expect(await forecast(async () => { throw new Error('offline'); })).toEqual({ fetchedAt: null, data: [] });
});

const places = JSON.parse(readFileSync('public/data/places.json'));
const reviewedPhotos = JSON.parse(readFileSync('data/photos.json', 'utf8')).places;
const illustrated = places.filter(place => !Object.hasOwn(reviewedPhotos, place.id));
test('place illustrations use documented equipment and local assets', () => {
  const base = { kind: 'playground', source: 'cascaisPlay' };
  for (const [equipment, expected] of [
    [undefined, 'playground'], [['unknown'], 'playground'], [['rotativos'], 'spin'],
    [['trepar'], 'climb'], [['baloiços'], 'swing'], [['escorregas'], 'slide'],
    [['trepar', 'escorregas'], 'tower'], [['trepar', 'baloiços'], 'combo'],
    [['baloiços', 'escorregas'], 'duo'],
  ]) expect(thumbnail({ ...base, equipment })).toBe(expected);
  expect(thumbnail({ ...base, source: 'other', equipment: ['trepar'] })).toBe('playground');
  for (const place of places) expect(place.thumb, place.id).toBe(thumbnail(place));
  for (const id of new Set(places.map(p => p.thumb))) {
    expect(statSync('public/img/thumbs/' + id + '.webp').size).toBeLessThan(60000);
  }
});

for (const desktop of [false, true]) test('local thumbnails and external Maps searches ' + (desktop ? 'desktop' : 'mobile'), async ({ page, baseURL }) => {
  if (desktop) await page.setViewportSize({ width: 1280, height: 900 });
  const external = [];
  await page.context().route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === new URL(baseURL).origin) return route.continue();
    external.push(url.href);
    return route.fulfill({ body: 'External destination' });
  });
  const sample = Object.values(Object.groupBy(illustrated, p => p.source)).flatMap(group => group.slice(0, 4));
  for (const id of new Set(illustrated.map(p => p.thumb))) {
    if (!sample.some(p => p.thumb === id)) sample.push(illustrated.find(p => p.thumb === id));
  }
  await page.route('**/data/places.json', route => route.fulfill({ json: sample }));
  await page.goto('./');
  const first = page.locator('.thumb img').first();
  await expect(first).toHaveAttribute('alt', '');
  await expect(first).toHaveAttribute('loading', 'lazy');
  await expect.poll(() => first.evaluate(img => img.naturalWidth)).toBe(640);
  await expect(page.locator('figcaption').first()).toHaveText('Ilustração');
  await page.locator('#lang').click();
  await expect(page.locator('figcaption').first()).toHaveText('Illustration');
  const links = page.locator('.photo-search');
  await expect(links).toHaveCount(sample.length);
  for (const p of sample) {
    const link = page.locator('[data-fav="' + p.id + '"]').locator('..').locator('.photo-search');
    await expect(link.locator('../..').locator('img')).toHaveAttribute('src', 'img/thumbs/' + p.thumb + '.webp');
    const query = [p.name, p.address, p.municipality].filter(Boolean).join(', ');
    await expect(link).toHaveAttribute('href', 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query));
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await expect(link).toHaveAttribute('target', '_blank');
  }
  for (const mode of ['light', 'dark']) {
    await page.evaluate(theme => document.documentElement.dataset.theme = theme, mode);
    for (const id of new Set(sample.map(p => p.thumb))) {
      const img = page.locator('img[src="img/thumbs/' + id + '.webp"]').first();
      await img.scrollIntoViewIfNeeded();
      await img.evaluate(el => el.decode());
      expect(await img.evaluate(el => el.width <= el.closest('li').clientWidth)).toBe(true);
    }
  }
  expect(external).toEqual([]);
  const popup = page.waitForEvent('popup');
  await links.first().click();
  expect((await popup).url()).toContain('google.com/maps/search/');
});

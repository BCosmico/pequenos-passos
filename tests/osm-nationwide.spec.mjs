// Plan 019: places outside the four municipalities, screened from OpenStreetMap and loaded by district.
import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { screen, settingOf, shape, inside, municipalityShapes, buildRows, districtFiles, indexOf, slug, COVERED } from '../scripts/osm-places.mjs';

const dir = new URL('../public/data/osm/', import.meta.url);
const read = (name) => JSON.parse(readFileSync(new URL(name, dir), 'utf8'));
const areas = JSON.parse(readFileSync(new URL('../data/areas.json', import.meta.url), 'utf8'));
const square = (lat, lon, size = 1) => [[lat, lon], [lat, lon + size], [lat + size, lon + size], [lat + size, lon], [lat, lon]].map(([a, o]) => ({ lat: a, lon: o }));
const way = (id, tags, geometry) => ({ type: 'way', id, tags, geometry });
const node = (id, tags, lat = 40.5, lon = -8.5) => ({ type: 'node', id, tags, lat, lon });

test('only named, public, open places of the listed kinds pass', () => {
  const playground = { leisure: 'playground', name: 'Parque Infantil do Rio' };
  expect(screen(playground)).toBeNull();
  expect(screen({ leisure: 'playground' })).toBe('no-name');
  for (const access of ['private', 'customers', 'no', 'permit']) expect(screen({ ...playground, access })).toBe('no-public-access');
  expect(screen({ ...playground, name: 'Recreio da Escola Básica' })).toBe('school');
  expect(screen({ leisure: 'park', name: 'Jardim de Infância da Sé' })).toBe('school');
  expect(screen({ ...playground, disused: 'yes' })).toBe('closed');
  expect(screen({ tourism: 'museum', name: 'Museu do Linho (encerrado)' })).toBe('closed');
  expect(screen({ leisure: 'park', name: 'Largo da Feira' })).toBe('not-a-park');
  expect(screen({ leisure: 'park', name: 'Parque Industrial Norte' })).toBe('not-a-park');
  expect(screen({ amenity: 'cafe', name: 'Café' })).toBe('other-kind');
});

test('a museum is indoor only when mapped as a building', () => {
  expect(settingOf('museum', { building: 'yes' })).toBe('indoor');
  expect(settingOf('museum', {})).toBe('unknown');
  expect(settingOf('animals', {})).toBe('unknown');
  expect(settingOf('playground', {})).toBe('outdoor');
});

test('the four covered municipalities and school grounds are left out, island twins are told apart', () => {
  const municipality = (name, lat, lon) => ({ type: 'relation', id: 1, tags: { name }, members: [{ type: 'way', geometry: square(lat, lon) }] });
  const municipalities = municipalityShapes([municipality('Aveiro', 40, -9), municipality('Lisboa', 38, -9.5), municipality('Lagoa', 37, -28)], areas);
  expect(municipalities.map((m) => m.area.name)).toEqual(['Aveiro', 'Lisboa', 'Lagoa (Açores)']);
  const school = shape(way(9, {}, square(40.1, -8.9, 0.1)));
  expect(inside(school, 40.15, -8.85)).toBe(true);
  const name = { leisure: 'playground', name: 'Parque' };
  const { rows, dropped } = buildRows({
    municipalities, schools: [school],
    elements: [node(1, name), node(2, name, 40.15, -8.85), node(3, name, 38.5, -9), node(4, name, 10, 10)],
  });
  expect(rows.map((r) => [r.id, r.municipality, r.district])).toEqual([['osm-aveiro-n1', 'Aveiro', 'Aveiro']]);
  expect(dropped).toEqual({ school: 1, 'covered-municipality': 1, outside: 1 });
});

test('a refresh never replaces a district with fewer than half its rows', () => {
  const row = (id, district = 'Aveiro') => ({ id: `osm-${slug(district)}-n${id}`, name: `P${id}`, kind: 'park', district, municipality: district, setting: 'outdoor', lat: 40, lon: -8, address: null });
  const old = districtFiles([row(1), row(2), row(3), row(4), row(5, 'Beja')], {}, '2027-01-01').files;
  const next = districtFiles([row(1), row(5, 'Beja'), row(6, 'Beja')], old, '2027-02-01');
  expect(next.kept).toEqual(['aveiro']);
  expect(next.files.aveiro).toBe(old.aveiro);
  expect(next.files.beja.rows).toHaveLength(2);
  expect(districtFiles([row(1), row(2)], old, '2027-02-01').files.aveiro.rows).toHaveLength(2);
  expect(indexOf(next.files).districts.aveiro.snapshot).toBe('2027-01-01');
});

test('published district files carry the licence, unique IDs, known areas and none of the four municipalities', () => {
  const index = read('index.json');
  const names = new Map(areas.map((a) => [a.name, a.district]));
  const ids = new Set();
  for (const name of readdirSync(dir).filter((n) => n !== 'index.json')) {
    const file = read(name), key = name.slice(0, -5);
    expect(file.licence).toBe('ODbL-1.0');
    expect(index.districts[key].count).toBe(file.rows.length);
    expect(statSync(new URL(name, dir)).size).toBeLessThan(150_000);
    for (const row of file.rows) {
      const p = Object.fromEntries(file.fields.map((f, i) => [f, row[i]]));
      expect(p.id.startsWith(`osm-${key}-`)).toBe(true);
      expect(names.get(p.municipality)).toBe(file.district);
      expect(COVERED).not.toContain(p.municipality);
      expect(p.name.trim()).not.toBe('');
      ids.add(p.id);
    }
  }
  expect(ids.size).toBe(Object.values(index.districts).reduce((n, d) => n + d.count, 0));
  expect(statSync(new URL('index.json', dir)).size).toBeLessThan(20_000);
});

const open = async (page) => {
  const asked = [];
  page.on('request', (r) => { const m = /data\/osm\/([\w-]+)\.json/.exec(r.url()); if (m) asked.push(m[1]); });
  await page.goto('./');
  await expect(page.locator('#list .card').first()).toBeVisible();
  return asked;
};
const choose = async (page, value) => {
  await page.click('#filters-toggle');
  await page.selectOption('#muni', value);
};

test('a district is asked for only when chosen; its cards say they were not visited', async ({ page }) => {
  const asked = await open(page);
  await expect(page.locator('#elsewhere')).toBeVisible();
  expect(asked).toEqual(['index']);
  await choose(page, 'd:Porto');
  const card = page.locator('#list .card').first();
  await expect(card.locator('[data-unvisited]')).toHaveText('Do OpenStreetMap · não visitado');
  await expect(card).toContainText('Idades: desconhecido');
  await expect(card.locator('.src a')).toHaveAttribute('href', /openstreetmap\.org\/(node|way|relation)\/\d+$/);
  await expect(page.locator('#elsewhere')).toBeHidden();
  await expect(page.locator('#osm-credit')).toContainText('Sítios dos outros concelhos');
  expect(asked).toEqual(['index', 'porto']);
  await page.click('#lang');
  await expect(card.locator('[data-unvisited]')).toHaveText('From OpenStreetMap · not visited');
});

test('a saved place elsewhere is still there after reloading', async ({ page }) => {
  await open(page);
  await choose(page, 'Coimbra');
  const heart = page.locator('#list .card [data-unvisited]').first().locator('xpath=..').locator('.heart');
  const id = await heart.getAttribute('data-fav');
  await heart.click();
  await page.selectOption('#muni', '');
  await page.reload();
  await page.click('#favs');
  await expect(page.locator(`#list .heart[data-fav="${id}"]`)).toBeVisible();
});

test('near me adds the districts around the position', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, geolocation: { latitude: 41.15, longitude: -8.61 }, permissions: ['geolocation'], locale: 'pt-PT' });
  const page = await context.newPage();
  const asked = await open(page);
  await page.click('#filters-toggle');
  await page.click('#near');
  await expect(page.locator('#list .card').first()).toContainText('Porto');
  expect(asked).toContain('porto');
  expect(asked).not.toContain('faro');
  await context.close();
});

test('a district file that fails offers a retry and keeps the rest working', async ({ page }) => {
  await page.route('**/data/osm/porto.json', (r) => r.abort(), { times: 1 });
  await open(page);
  await choose(page, 'd:Porto');
  await page.click('#filters-done');
  await page.click('#retry');
  await expect(page.locator('#list .card [data-unvisited]').first()).toBeVisible();
});

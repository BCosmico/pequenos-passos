// Plan 017: events anywhere in Portugal, chosen by district or municipality. Synthetic, mocked data.
import { test, expect } from '@playwright/test';
import { day, openPanel } from './fixtures/plan012.mjs';

const place = (id, name, municipality) =>
  ({ id, name, municipality, kind: 'park', setting: 'outdoor', ages: [], address: null, lat: 38.7, lon: -9.15, credit: 'Fixture' });
const PLACES = [place('p-a', 'Alfa', 'Lisboa'), place('p-b', 'Bravo', 'Cascais')];
const event = (id, municipality, district, over = {}) => ({
  id, source: 'viral', title: `Evento ${id}`, url: `https://example.org/${id}`, venue: null, municipality, district,
  dates: [day(1)], start: day(1), end: day(1), price: null, ages: [], setting: 'unknown', credit: 'Fonte Fixture', ...over,
});
const EVENTS = [
  event('lx', 'Lisboa', 'Lisboa'),
  event('porto', 'Porto', 'Porto', { venue: 'Casa', ages: ['baby'], ageNote: { source: 'text', text: 'para bebés' } }),
  event('gaia', 'Vila Nova de Gaia', 'Porto'),
  event('guarda', 'Guarda', 'Guarda'),
  event('acores', 'Ponta Delgada', 'Açores'),
];

const T = {
  pt: { all: 'Todo o país', porto: 'Todo o distrito do Porto', acores: 'Todos os Açores', inPorto: /no\s+Porto/, inDistrict: /no\s+distrito do Porto/, noPlaces: 'Ainda não temos sítios no Porto.', ages: 'Idades indicadas: “para bebés”', more: 'Ver mais' },
  en: { all: 'All Portugal', porto: 'All of Porto district', acores: 'All of the Azores', inPorto: /in\s+Porto/, inDistrict: /in\s+Porto district/, noPlaces: 'We don’t have places in Porto yet.', ages: 'Ages as stated: “para bebés”', more: 'See more' },
};

async function open(page, { lang = 'pt', events = EVENTS, places = PLACES, stored } = {}) {
  await page.route('**/data/places.json', (r) => r.fulfill({ json: places }));
  await page.route('**/data/events.json', (r) => r.fulfill({ json: events }));
  await page.route('**/forecast.json', (r) => r.fulfill({ json: { data: [{ forecastDate: day(0), precipitaProb: 90 }] } }));
  await page.route('**/data/osm/index.json', (r) => r.fulfill({ json: { districts: {} } })); // no places elsewhere in this fixture
  await page.route('**/tiles.openfreemap.org/**', (r) => r.abort());
  await page.addInitScript(([l, area]) => {
    try {
      if (!localStorage.getItem('lang')) localStorage.setItem('lang', JSON.stringify(l));
      if (area !== null && !sessionStorage.getItem('seeded')) { localStorage.setItem('area', area); sessionStorage.setItem('seeded', '1'); }
    } catch { /* private mode */ }
  }, [lang, stored ?? null]);
  await page.goto('./');
  await expect(page.locator('#status')).toContainText(/\d/);
}
const choose = async (page, value) => { await openPanel(page); await page.selectOption('#muni', value); };
const shownIds = (page) => page.locator('#events li.event:visible').evaluateAll((els) => els.map((e) => e.dataset.event).sort());
const expectIds = (page, ids) => expect.poll(() => shownIds(page)).toEqual([...ids].sort());

for (const lang of ['pt', 'en']) {
  const t = T[lang];
  test(`area list is grouped by district and starts at the whole country (${lang})`, async ({ page }) => {
    await open(page, { lang });
    const select = page.locator('#muni');
    await expect(select).toHaveValue('');
    await expect(select.locator('option').first()).toHaveText(t.all);
    expect(await select.locator('optgroup').evaluateAll((els) => els.map((e) => e.label))).toEqual(['Açores', 'Guarda', 'Lisboa', 'Porto']);
    expect(await select.locator('optgroup[label=Porto] option').allTextContents()).toEqual([t.porto, 'Porto', 'Vila Nova de Gaia']);
    await expect(select.locator('option[value="d:Açores"]')).toHaveText(t.acores);
    await expect(page.locator('#rain')).toBeVisible();
    await expectIds(page, ['lx', 'porto', 'gaia', 'guarda', 'acores']);
    await expect(page.locator('#events li[data-event=gaia] .meta')).toHaveText('Vila Nova de Gaia');
    await expect(page.locator('#events li[data-event=porto]')).toContainText(t.ages);
  });

  test(`a municipality or district outside the four filters events and says there are no places (${lang})`, async ({ page }) => {
    await open(page, { lang });
    await choose(page, 'Porto');
    await expectIds(page, ['porto']);
    await expect(page.locator('#summary')).toContainText(t.inPorto);
    await expect(page.locator('#list li.empty')).toContainText(t.noPlaces);
    await expect(page.locator('#rain')).toBeHidden();
    await page.selectOption('#muni', 'd:Porto');
    await expectIds(page, ['porto', 'gaia']);
    await expect(page.locator('#summary')).toContainText(t.inDistrict);
    await page.selectOption('#muni', 'd:Lisboa');
    await expectIds(page, ['lx']);
    await expect(page.locator('#list li.card')).toHaveCount(2);
    await expect(page.locator('#rain')).toBeVisible();
  });

  test(`the chosen area is remembered until it is cleared (${lang})`, async ({ page }) => {
    await open(page, { lang });
    await choose(page, 'd:Porto');
    await page.reload();
    await expect(page.locator('#muni')).toHaveValue('d:Porto');
    await expectIds(page, ['porto', 'gaia']);
    await openPanel(page);
    await page.click('#filters-reset');
    await expect(page.locator('#muni')).toHaveValue('');
    await page.reload();
    await expect(page.locator('#muni')).toHaveValue('');
  });
}

test('a remembered area with nothing in it stays chosen; a damaged value is ignored', async ({ page }) => {
  await open(page, { stored: JSON.stringify('Beja') });
  await expect(page.locator('#muni')).toHaveValue('Beja');
  await expect(page.locator('#events-note')).toContainText('Ainda não temos eventos para Beja');
  await expect(page.locator('#list li.empty')).toContainText('Ainda não temos sítios em Beja.');
});

test('damaged storage falls back to the whole country', async ({ page }) => {
  await open(page, { stored: '"<img src=x>"' });
  await expect(page.locator('#muni')).toHaveValue('');
  await expectIds(page, ['lx', 'porto', 'gaia', 'guarda', 'acores']);
});

test('the strip shows 20 cards, the full list 40 and then more', async ({ page }) => {
  const many = Array.from({ length: 95 }, (_, i) => event(`n${i}`, 'Lisboa', 'Lisboa'));
  await open(page, { events: many });
  await expect(page.locator('#events-strip li.event')).toHaveCount(20);
  await expect(page.locator('#events-all')).toContainText('(95)');
  await page.click('#events-all');
  const list = page.locator('#events-list li.event'), more = page.locator('#events-more');
  await expect(list).toHaveCount(40);
  await expect(more).toHaveText('Ver mais');
  await more.click();
  await expect(list).toHaveCount(80);
  await more.click();
  await expect(list).toHaveCount(95);
  await expect(more).toBeHidden();
});

test('a run of consecutive days shows its first and last day', async ({ page }) => {
  await open(page, { events: [event('run', 'Lisboa', 'Lisboa', { dates: [day(1), day(2), day(3)] }), event('gap', 'Lisboa', 'Lisboa', { dates: [day(1), day(8)] })] });
  await expect(page.locator('#events li[data-event=run] .date')).toContainText('–');
  await expect(page.locator('#events li[data-event=gap] .date')).not.toContainText('–');
});

test('fits a 360 px phone with the longest area names', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await open(page, { events: [...EVENTS, event('long', 'Vila Nova de Foz Côa', 'Guarda', { venue: 'Centro Cultural de Nome Muito Comprido' })] });
  await choose(page, 'Vila Nova de Foz Côa');
  await expectIds(page, ['long']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('privacy page mentions the remembered area', async ({ page }) => {
  await page.goto('privacidade/');
  await expect(page.locator('code', { hasText: 'area' }).first()).toBeAttached();
});

// Plan 009 D2: Amadora in the interface, on mobile, in Portuguese and English.
// Uses a synthetic fixture injected with page.route, so these tests do not depend on committed data or the network.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { openPanel, openSearch } from './fixtures/plan012.mjs';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/ui/places-amadora.json', import.meta.url), 'utf8'));
const committed = JSON.parse(readFileSync(new URL('../public/data/places.json', import.meta.url), 'utf8'));
const AMADORA = fixture.filter((p) => p.municipality === 'Amadora');
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' });
const day = (n) => fmt.format(new Date(Date.now() + n * 864e5));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const event = { id: 'zz-ev-1', title: 'Evento Exemplo', url: 'https://example.org/ev', venue: null, dates: [day(1)], start: day(1), end: day(1), price: null, ages: [], setting: 'unknown', municipality: 'Lisboa', credit: 'Fixture' };

const S = {
  pt: {
    partial: 'Cobertura parcial: só parques infantis e jardins verificados, a partir do OpenStreetMap. Sem eventos, atividades interiores nem previsão local.',
    noEvents: 'Sem eventos para Amadora nesta versão.', cascaisNoEvents: 'Ainda não temos eventos para Cascais',
    credit: 'Todos os espaços em Amadora: © contribuidores do OpenStreetMap (ODbL). Dados e licença',
    hidden: 'ocultos por falta de idade confirmada', rain: 'Prevê-se chuva em Lisboa hoje', none: 'Nenhum resultado com estes filtros',
    unknownAges: 'Idades: desconhecido',
  },
  en: {
    partial: 'Partial coverage: verified playgrounds and parks only, from OpenStreetMap. No events, indoor activities or local forecast.',
    noEvents: 'No events for Amadora in this version.', cascaisNoEvents: 'We don’t have events for Cascais',
    credit: 'All places in Amadora: © OpenStreetMap contributors (ODbL). Data and licence',
    hidden: 'hidden: age not confirmed', rain: 'Rain is forecast in Lisbon today', none: 'No results with these filters',
    unknownAges: 'Ages: unknown',
  },
};

async function open(page, { lang, places = fixture, events = [event], rain = true, favs } = {}) {
  await page.route('**/data/places.json', (r) => r.fulfill({ json: places }));
  await page.route('**/data/events.json', (r) => r.fulfill({ json: events }));
  await page.route('**/forecast.json', (r) => r.fulfill({ json: { data: [{ forecastDate: day(0), precipitaProb: rain ? '80' : '0', tMax: '20' }] } }));
  await page.route('**/tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await page.addInitScript(({ lang, favs }) => {
    try {
      if (!localStorage.getItem('lang')) localStorage.setItem('lang', JSON.stringify(lang));
      if (favs && !localStorage.getItem('favs')) localStorage.setItem('favs', JSON.stringify(favs));
    } catch { /* private mode */ }
  }, { lang, favs });
  await page.goto('./');
  await expect(page.locator('.card').first()).toBeVisible();
  await openPanel(page);
}
const count = async (page) => Number((await page.locator('#status').innerText()).match(/^(\d+)/)[1]);
const names = (page) => page.locator('.card h3').allInnerTexts();

for (const lang of ['pt', 'en']) {
  test.describe(`Amadora (${lang})`, () => {
    test('selecting Amadora lists only its verified places, credited to OpenStreetMap', async ({ page }) => {
      await open(page, { lang });
      await expect(page.locator('#partial')).toBeHidden();
      await expect(page.locator('#muni option')).toHaveText([/./, 'Amadora', 'Cascais', 'Lisboa']);
      await page.selectOption('#muni', 'Amadora');
      expect(await count(page)).toBe(AMADORA.length);
      expect((await names(page)).sort()).toEqual(AMADORA.map((p) => p.name).sort());
      await expect(page.locator('.card .src')).toHaveText(Array(AMADORA.length).fill('OpenStreetMap contributors (ODbL)'));
      await expect(page.locator('#partial')).toHaveText(S[lang].partial);
      // Ages are unknown and nothing else is claimed.
      await expect(page.locator('.card').first()).toContainText(S[lang].unknownAges);
      await expect(page.locator('.card .badge.ok')).toHaveCount(0);
      await expect(page.locator('.card [data-route]')).toHaveCount(0);
      await page.selectOption('#muni', 'Lisboa');
      await expect(page.locator('#partial')).toBeHidden();
    });

    test('list and map agree, also after filtering', async ({ page }) => {
      await open(page, { lang });
      await page.selectOption('#muni', 'Amadora');
      await page.click('#toggle-map');
      const pins = page.locator('#map path.leaflet-interactive');
      await expect(pins).toHaveCount(AMADORA.length);
      await page.selectOption('#kind', 'park');
      await expect(page.locator('.card')).toHaveCount(1);
      await expect(pins).toHaveCount(1);
      await page.selectOption('#kind', '');
      await openSearch(page);
      await page.fill('#q', 'Sul');
      await expect(page.locator('.card')).toHaveCount(1);
      await expect(pins).toHaveCount(1);
      await pins.first().click();
      await expect(page.locator('.leaflet-popup-content strong')).toHaveText(await page.locator('.card h3').first().innerText());
      await page.fill('#q', '');
      await expect(pins).toHaveCount(AMADORA.length);
    });

    test('combined filters, empty results and clearing', async ({ page }) => {
      await open(page, { lang });
      await page.selectOption('#muni', 'Amadora');
      await page.selectOption('#kind', 'playground');
      expect(await count(page)).toBe(AMADORA.filter((p) => p.kind === 'playground').length);
      await openSearch(page);
      await page.fill('#q', 'Fantasia');
      expect(await count(page)).toBe(1);
      await page.selectOption('#kind', 'park');
      expect(await count(page)).toBe(0);
      await expect(page.locator('.empty')).toContainText(S[lang].none);
      await openPanel(page);
      await page.click('#indoor');
      await page.click('#clear');
      expect(await count(page)).toBe(fixture.length);
      await expect(page.locator('#muni')).toHaveValue('');
      await expect(page.locator('#kind')).toHaveValue('');
      await expect(page.locator('#q')).toHaveValue('');
      await expect(page.locator('#indoor')).toHaveAttribute('aria-pressed', 'false');
      await expect(page.locator('#partial')).toBeHidden();
    });

    test('a selected age hides and counts unknown Amadora places, even when none remain', async ({ page }) => {
      await open(page, { lang });
      await page.selectOption('#muni', 'Amadora');
      await page.click('[data-age=toddler]');
      expect(await count(page)).toBe(0);
      await expect(page.locator('#status')).toContainText(`${AMADORA.length} ${S[lang].hidden}`);
      await expect(page.locator('.empty')).toContainText(S[lang].none);
      await expect(page.locator('.card')).toHaveCount(0);
      await page.click('#clear');
      await expect(page.locator('[data-age=toddler]')).toHaveAttribute('aria-pressed', 'false');
      expect(await count(page)).toBe(fixture.length);
    });

    test('a saved Amadora place is kept after reload', async ({ page }) => {
      await open(page, { lang });
      await page.selectOption('#muni', 'Amadora');
      const heart = page.locator('.card', { hasText: 'Parque Exemplo Sul' }).locator('.heart');
      await heart.click();
      await expect(heart).toHaveAttribute('aria-pressed', 'true');
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem('favs')))).toEqual(['zz-pi-2']);
      await page.reload();
      await expect(page.locator('.card').first()).toBeVisible();
      await page.click('#favs');
      await expect(page.locator('.card')).toHaveCount(1);
      await expect(page.locator('.card h3')).toHaveText('Parque Exemplo Sul');
      await expect(page.locator('.card .heart')).toHaveAttribute('aria-pressed', 'true');
    });

    test('the forecast stays labelled Lisbon when Amadora is selected', async ({ page }) => {
      await open(page, { lang });
      await page.selectOption('#muni', 'Amadora');
      await expect(page.locator('#rain')).toBeVisible();
      await expect(page.locator('#rain')).toContainText(S[lang].rain);
      await expect(page.locator('#rain')).not.toContainText('Amadora');
      await expect(page.locator('#partial')).toContainText(lang === 'pt' ? 'previsão local' : 'local forecast');
    });

    test('events: Amadora explains the gap without an agenda link; Cascais keeps its own message', async ({ page }) => {
      await open(page, { lang });
      const section = page.locator('#events');
      await expect(page.locator('#events-strip li.event')).toHaveCount(1);
      await page.selectOption('#muni', 'Amadora');
      await expect(section.locator('li.event')).toHaveCount(0);
      await expect(section).toContainText(S[lang].noEvents);
      await expect(section.locator('a')).toHaveCount(0);
      await expect(page.locator('#partial')).toHaveText(S[lang].partial);
      await page.selectOption('#muni', 'Cascais');
      await expect(section).toContainText(S[lang].cascaisNoEvents);
      await expect(section.locator('a')).toHaveAttribute('href', /^https:\/\/360\.cascais\.pt\//);
    });

    test('credits: OpenStreetMap and ODbL notices, relative licence link, map attribution', async ({ page }) => {
      await open(page, { lang });
      const credit = page.locator('#osm-credit');
      await expect(credit).toBeVisible();
      await expect(credit).toHaveText(S[lang].credit);
      await expect(credit.locator('a')).toHaveCount(3);
      await expect(credit.locator('a').nth(0)).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');
      await expect(credit.locator('a').nth(1)).toHaveAttribute('href', 'https://opendatacommons.org/licenses/odbl/1-0/');
      await expect(credit.locator('a').nth(2)).toHaveAttribute('href', 'data/LICENCE.md');
      await page.click('#toggle-map');
      const attribution = page.locator('.leaflet-control-attribution a[href="https://www.openstreetmap.org/copyright"]');
      await expect(attribution).toHaveText('OpenStreetMap contributors');
      // Paths stay relative so the site works under its sub-path.
      for (const href of await page.locator('footer a').evaluateAll((as) => as.map((a) => a.getAttribute('href')))) expect(href).not.toMatch(/^\//);
    });
  });
}

test('the OpenStreetMap credit and partial note are data-driven: absent when no Amadora row is published', async ({ page }) => {
  await open(page, { lang: 'pt', places: fixture.filter((p) => p.municipality !== 'Amadora') });
  await expect(page.locator('#osm-credit')).toBeHidden();
  await expect(page.locator('#muni option')).toHaveText([/./, 'Cascais', 'Lisboa']);
});

test.describe('Lisbon and Cascais are unchanged on the committed snapshot', () => {
  const real = committed.filter((p) => p.municipality === 'Lisboa' || p.municipality === 'Cascais');
  const by = (m, rows = real) => rows.filter((p) => p.municipality === m).length;
  const favs = [real.find((p) => p.municipality === 'Lisboa').id, real.find((p) => p.municipality === 'Cascais').id];

  for (const withAmadora of [false, true]) {
    test(`results and favourites ${withAmadora ? 'with Amadora rows added' : 'as committed'}`, async ({ page }) => {
      const places = withAmadora ? [...real, ...AMADORA] : real;
      await open(page, { lang: 'pt', places, favs });
      expect(await count(page)).toBe(places.length);
      for (const m of ['Lisboa', 'Cascais']) {
        await page.selectOption('#muni', m);
        expect(await count(page)).toBe(by(m));
        await expect(page.locator('#partial')).toBeHidden();
      }
      await page.selectOption('#muni', '');
      await page.click('#favs');
      await expect(page.locator('.card')).toHaveCount(2);
      await expect(page.locator('.card .heart')).toHaveCount(2);
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem('favs')))).toEqual(favs);
    });
  }
});

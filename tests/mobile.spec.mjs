// Plan 007 fixes, promoted from workstreams/mobile-quality. Uses its synthetic fixtures and route mocks,
// so nothing leaves localhost. Runs against the root config's baseURL.
import { test, expect, open, count, events } from '../workstreams/mobile-quality/fixtures.mjs';
import { openPanel, openSearch, openAmenities, lisbonToday } from './fixtures/plan012.mjs';

test.use({ launchOptions: { args: ['--enable-unsafe-swiftshader'] } });

// Pin the forecast so the banner appears only when a test asks for it.
const forecast = (page, extra = {}) => page.route('**/forecast.json', (r) => r.fulfill({ json: { data: [{ forecastDate: lisbonToday(), ...extra }] } }));
test.beforeEach(async ({ page }) => { await forecast(page); });

const LANGS = [['pt', 'pt-PT'], ['en', 'en-GB']];
const T = {
  pt: { err: /Erro/, retry: /Tentar novamente/, clear: /Limpar filtros/, save: 'Guardar', none: /guardou nenhum/, tiles: /Mapa indisponível/, denied: /Sem localização/, one: /^1 resultado(?!s)/ },
  en: { err: /Failed/, retry: /Retry/, clear: /Clear filters/, save: 'Save', none: /Nothing saved/, tiles: /Map unavailable/, denied: /Location unavailable/, one: /^1 result(?!s)/ },
};

// ---------------------------------------------------------------- C-01 contrast (WCAG 1.4.3)
const measure = () => {
  const parse = (c) => { const m = c.match(/[\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m[3] ?? 1 }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
  const bgOf = (el) => {
    const stack = [];
    for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c.a > 0) { stack.push(c); if (c.a === 1) break; } }
    let base = { r: 255, g: 255, b: 255 };
    for (const c of stack.reverse()) base = { r: c.r * c.a + base.r * (1 - c.a), g: c.g * c.a + base.g * (1 - c.a), b: c.b * c.a + base.b * (1 - c.a) };
    return base;
  };
  const samples = { 'header button': '.top #lang', 'theme button': '.top #theme', 'selected chip': '.chip[aria-pressed=true]', 'card link': '.card .links a', version: 'footer .version', meta: '.card .meta', status: '#status', footer: 'footer p' };
  const out = {};
  for (const [label, sel] of Object.entries(samples)) {
    const el = document.querySelector(sel); if (!el) continue;
    const L1 = lum(parse(getComputedStyle(el).color)), L2 = lum(bgOf(el));
    out[label] = +((Math.max(L1, L2) + .05) / (Math.min(L1, L2) + .05)).toFixed(2);
  }
  return out;
};
for (const [lang, locale] of LANGS) for (const scheme of ['light', 'dark']) {
  test(`[C-01] text and brand colours reach 4.5:1 (${lang}, ${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await open(page, { lang });
    await openPanel(page);
    await page.click('[data-age=baby]');
    await page.click('#indoor');
    const brand = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--brand').trim());
    expect(brand).toBe('#23786d');
    const ratios = await page.evaluate(measure);
    console.log(`C-01 ${lang} ${scheme}: ${JSON.stringify(ratios)}`);
    for (const [label, ratio] of Object.entries(ratios)) expect(ratio, label).toBeGreaterThanOrEqual(4.5);
  });
}

// ---------------------------------------------------------------- D-01 independent datasets
for (const [lang] of LANGS) {
  test(`[D-01] events.json failing keeps places online and flags only events (${lang})`, async ({ page }) => {
    await open(page, { eventsStatus: 500, lang });
    await expect(page.locator('.card').first()).toBeVisible();
    await expect(page.locator('#status')).not.toContainText(T[lang].err);
    await expect(page.locator('#events')).toContainText(T[lang].err);
    await expect(page.locator('#events button#retry')).toContainText(T[lang].retry);
    await expect(page.locator('#retry')).toHaveCount(1);
    await expect(page.locator('.card').first()).toBeVisible();
  });

  test(`[D-01] places.json failing keeps events online (${lang})`, async ({ page }) => {
    await open(page, { placesStatus: 500, lang }).catch(() => {});
    await expect(page.locator('#status')).toContainText(T[lang].err);
    await expect(page.locator('#events-strip li.event').first()).toBeVisible();
    await expect(page.locator('#events')).not.toContainText(T[lang].err);
  });

  test(`[D-02] retry reloads a failed dataset (${lang})`, async ({ page }) => {
    let fail = true;
    await page.route('**/data/places.json', (r) => fail ? r.fulfill({ status: 500, body: 'x' }) : r.fallback());
    await open(page, { lang, placesStatus: 200 }).catch(() => {});
    await page.unroute('**/data/places.json');
    await page.route('**/data/places.json', (r) => fail ? r.fulfill({ status: 500, body: 'x' }) : r.fulfill({ json: [] }));
    await page.reload();
    await expect(page.locator('#retry')).toBeVisible();
    fail = false;
    await page.click('#retry');
    await expect(page.locator('#retry')).toHaveCount(0);
    await expect(page.locator('#status')).not.toContainText(T[lang].err);
  });
}

// ---------------------------------------------------------------- R-01 / R-02 drafts survive re-renders
for (const [lang] of LANGS) {
  const openDraft = async (page) => {
    const card = page.locator('.card').first();
    await card.locator('[data-community] summary').click();
    await expect(card.locator('form')).toBeVisible();
    return card;
  };
  test(`[R-01] draft survives Saved toggling, language switch and show-more (${lang})`, async ({ page }) => {
    await open(page, { lang });
    const card = await openDraft(page);
    await card.locator('textarea').fill('Não percas isto');
    await card.locator('select[name=hasShade]').selectOption({ index: 2 });
    await page.click('#favs'); await page.click('#favs');
    const again = page.locator('.card').first();
    await expect(again.locator('textarea')).toHaveValue('Não percas isto');
    await expect(again.locator('select[name=hasShade]')).toHaveJSProperty('selectedIndex', 2);
    await page.click('#lang');
    await expect(page.locator('.card').first().locator('textarea')).toHaveValue('Não percas isto');
    await page.click('#more');
    await expect(page.locator('.card').first().locator('textarea')).toHaveValue('Não percas isto');
  });
  test(`[R-02] draft survives searching while the card stays listed (${lang})`, async ({ page }) => {
    await open(page, { lang });
    const card = await openDraft(page);
    const name = await card.locator('h3').innerText();
    await card.locator('textarea').fill('Texto longo escrito aqui');
    await openSearch(page);
    await page.fill('#q', name.slice(0, 12));
    await expect(page.locator('.card', { hasText: name }).locator('textarea')).toHaveValue('Texto longo escrito aqui');
  });
}
test('drafts are not written to localStorage or sessionStorage', async ({ page }) => {
  await open(page);
  const card = page.locator('.card').first();
  await card.locator('[data-community] summary').click();
  await card.locator('textarea').fill('segredo-do-rascunho');
  const dump = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
  expect(dump).not.toContain('segredo-do-rascunho');
});

// ---------------------------------------------------------------- H-01 focus not hidden by sticky header
test('[H-01] focused element is never hidden under the sticky header', async ({ page }) => {
  await open(page);
  await page.locator('#more').scrollIntoViewIfNeeded();
  await page.locator('#more').focus();
  const hidden = [];
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press('Shift+Tab');
    hidden.push(await page.evaluate(() => {
      const el = document.activeElement.getBoundingClientRect();
      const top = document.querySelector('.top').getBoundingClientRect().bottom;
      return el.top < top - 1 && el.bottom > 0 ? document.activeElement.tagName : null;
    }));
  }
  expect(hidden.filter(Boolean)).toEqual([]);
  expect(await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop))).toBeGreaterThanOrEqual(80);
});
test('[K-01] unsaving in the Saved view keeps keyboard focus in the page', async ({ page }) => {
  await open(page);
  await page.locator('#list .heart').nth(1).click();
  await page.click('#favs');
  await expect(page.locator('.card')).toHaveCount(1);
  await page.locator('#list .heart').first().focus();
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => document.activeElement.tagName)).not.toBe('BODY');
});

// ---------------------------------------------------------------- A-01 / A-02 / A-03
for (const [lang] of LANGS) {
  test(`[A-01] each favourite button is named after its place (${lang})`, async ({ page }) => {
    await open(page, { lang });
    const names = await page.locator('#list .heart').evaluateAll((els) => els.slice(0, 6).map((e) => e.getAttribute('aria-label')));
    expect(new Set(names).size).toBe(names.length);
    expect(names[0]).toMatch(new RegExp(`^${T[lang].save} Fixture`));
    const card = page.locator('.card').first();
    const name = await card.locator('h3').innerText();
    await expect(card.getByRole('button', { name: `${T[lang].save} ${name}` })).toHaveAttribute('aria-pressed', 'false');
    await card.getByRole('button', { name: `${T[lang].save} ${name}` }).click();
    await expect(card.getByRole('button', { name: `${T[lang].save} ${name}` })).toHaveAttribute('aria-pressed', 'true');
  });
  test(`[A-01] event favourites are named after the event (${lang})`, async ({ page }) => {
    await open(page, { lang });
    await expect(page.locator('#events-strip .heart').first()).toHaveAttribute('aria-label', `${T[lang].save} ${events[0].title}`);
  });
}
test('[A-02] language button name contains its visible text; [A-03] weather banner is a live region', async ({ page }) => {
  await forecast(page, { precipitaProb: '80' });
  await open(page);
  await expect(page.locator('#rain')).toBeVisible();
  expect((await page.locator('#lang').getAttribute('aria-label')).toLowerCase()).toContain((await page.locator('#lang').innerText()).toLowerCase());
  await page.click('#lang');
  expect((await page.locator('#lang').getAttribute('aria-label')).toLowerCase()).toContain((await page.locator('#lang').innerText()).toLowerCase());
  await expect(page.locator('#rain')).toHaveAttribute('role', 'status');
});

// ---------------------------------------------------------------- F-01 / F-05 / F-02 / R-03
for (const [lang] of LANGS) {
  test(`[F-01] zero results offers "Clear filters" that resets filters but not favourites (${lang})`, async ({ page }) => {
    await open(page, { lang });
    await page.locator('#list .heart').first().click();
    await openAmenities(page);
    await page.click('#indoor');
    await page.click('[data-age=baby]');
    await page.click('[data-amenity=parking]');
    await page.selectOption('#muni', 'Cascais');
    await openSearch(page);
    await page.fill('#q', 'zzzzzz');
    expect(await count(page)).toBe(0);
    await page.locator('#clear').click();
    await expect(page.locator('#clear')).toHaveCount(0);
    for (const sel of ['#indoor', '[data-age=baby]', '[data-amenity=parking]']) await expect(page.locator(sel)).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#q')).toHaveValue('');
    await expect(page.locator('#muni')).toHaveValue('');
    await expect(page.locator('#active-count')).toHaveText(/^(0|\(0\))?$/);
    expect(await count(page)).toBe(52);
    await expect(page.locator('#list .heart[aria-pressed=true]')).toHaveCount(1);
    // the stored age filter is reset too
    await page.reload();
    await expect(page.locator('[data-age=baby]')).toHaveAttribute('aria-pressed', 'false');
  });
  test(`[F-01] clear button label (${lang})`, async ({ page }) => {
    await open(page, { lang });
    await openSearch(page);
    await page.fill('#q', 'zzzzzz');
    await expect(page.locator('#clear')).toHaveText(T[lang].clear);
  });
  test(`[F-05] zero events for a municipality is explained (${lang})`, async ({ page }) => {
    await open(page, { lang });
    await openPanel(page);
    await page.selectOption('#muni', 'Cascais');
    const section = page.locator('#events');
    await expect(section.locator('li.event')).toHaveCount(0);
    await expect(section).toContainText('Cascais');
    await expect(section).toContainText(lang === 'pt' ? 'Ainda não temos eventos' : 'We don’t have events');
    const agenda = section.locator('a');
    await expect(agenda).toHaveText(lang === 'pt' ? 'Ver a agenda infantil oficial' : 'See the official children’s agenda');
    await expect(agenda).toHaveAttribute('href', /^https:\/\/360\.cascais\.pt\//);
    await expect(agenda).toHaveAttribute('rel', 'noopener');
    await openPanel(page);
    await page.click('#filters-reset');
    await expect(page.locator('#events-all')).toContainText('(2)');
  });
  test(`[F-02/F-03] singular result count (${lang})`, async ({ page }) => {
    await open(page, { lang });
    await openSearch(page);
    await page.fill('#q', 'Extraordinariamente');
    await expect(page.locator('#status')).toHaveText(T[lang].one);
  });
  test(`[R-03] empty Saved view explains itself (${lang})`, async ({ page }) => {
    await open(page, { lang });
    await page.click('#favs');
    await expect(page.locator('#list .empty')).toContainText(T[lang].none);
    await expect(page.locator('#events')).toBeHidden();
  });
}

// ---------------------------------------------------------------- L-01 / L-02
for (const [lang] of LANGS) {
  test(`[L-01] denied location keeps the results count (${lang})`, async ({ page }) => {
    await open(page, { geo: 'denied', lang });
    await openPanel(page);
    await page.click('#near');
    await expect(page.locator('#status')).toContainText(/^\d+ (resultados|results)/);
    await expect(page.locator('#status')).toContainText(T[lang].denied);
  });
}
test('[L-02] Near me exposes its state and switches off', async ({ page }) => {
  await open(page, { geo: 'ok' });
  await openPanel(page);
  await expect(page.locator('#near')).toHaveAttribute('aria-pressed', 'false');
  await page.click('#near');
  await expect(page.locator('#near')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.card .meta', { hasText: 'km' }).first()).toBeVisible();
  await page.click('#near');
  await expect(page.locator('#near')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.card .meta', { hasText: 'km' })).toHaveCount(0);
});

// ---------------------------------------------------------------- M-01 tiles, T-01 link size
for (const [lang] of LANGS) {
  test(`[M-01] failed map tiles show a notice; list and directions stay (${lang})`, async ({ page }) => {
    await open(page, { tiles: 'abort', lang });
    await page.click('#toggle-map');
    await expect(page.locator('#map .map-note')).toBeVisible();
    await expect(page.locator('#map .map-note')).toContainText(T[lang].tiles);
    await expect(page.locator('.card').first()).toBeVisible();
    await expect(page.locator('.card .links a').first()).toHaveAttribute('href', /google\.com\/maps\/dir/);
  });
}
test('[M-01] no notice when tiles load', async ({ page }) => {
  await open(page);
  const tile = page.waitForResponse('https://tiles.openfreemap.org/mock/**');
  await page.click('#toggle-map');
  await tile;
  await expect(page.locator('#map.leaflet-container')).toBeVisible();
  await expect(page.locator('#map .map-note')).toBeHidden();
});
test('[T-01] card and footer links are at least 24px high; theme button 44px wide', async ({ page }) => {
  await open(page);
  const small = await page.evaluate(() => [...document.querySelectorAll('.card .links a, footer a')].filter((a) => a.getBoundingClientRect().height < 24).length);
  expect(small).toBe(0);
  expect((await page.locator('#theme').boundingBox()).width).toBeGreaterThanOrEqual(44);
});

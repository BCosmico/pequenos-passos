// Plan 007 · mobile usability and accessibility. Runs against the CURRENT site build.
// Tests wrapped in `known(...)` assert the EXPECTED behaviour and are marked test.fail():
// the suite stays green while each real bug stays tracked. When a fix lands, the test
// "unexpectedly passes" and Playwright fails it: promote it to tests/ and remove the marker.
import { test, expect, open, count, overflow, places, events } from './fixtures.mjs';

const known = (id, title, fn) => test(`[${id}] ${title}`, async ({ page, external }, info) => { if (!process.env.RAW) info.fail(true, id); await fn({ page, external }); });

const WIDTHS = [320, 360, 412];
const LOCALES = [['pt', 'pt-PT'], ['en', 'en-GB']];
const THEMES = ['light', 'dark'];
const CLEAN = { page: false, wide: [] };

// ---------------------------------------------------------------- matrix
for (const width of WIDTHS) for (const [lang, locale] of LOCALES) for (const scheme of THEMES) {
  test.describe(`${width}px ${lang} ${scheme}`, () => {
    test.use({ viewport: { width, height: 800 }, locale, colorScheme: scheme });

    test('layout: no horizontal overflow with every panel open', async ({ page }) => {
      await open(page, { weather: 'rain' });
      await expect(page.locator('html')).toHaveAttribute('lang', lang === 'pt' ? 'pt-PT' : 'en');
      await page.locator('#amenities summary').click();
      await page.click('#toggle-map');
      await expect(page.locator('#map.leaflet-container')).toBeVisible();
      await page.locator('.card').first().locator('[data-community] summary').click();
      await expect(page.locator('.card form').first()).toBeVisible();
      await page.click('[data-tab=events]');
      await page.selectOption('#when', 'weekend');
      await page.click('[data-tab=places]');
      const o = await overflow(page);
      expect(o, JSON.stringify(o)).toEqual(CLEAN);
    });

    test('layout: long unbreakable names and addresses wrap inside the card', async ({ page }) => {
      await open(page);
      await page.fill('#q', 'Extraordinariamente');
      await expect(page.locator('.card')).toHaveCount(1);
      const o = await overflow(page);
      expect(o, JSON.stringify(o)).toEqual(CLEAN);
    });

    test('a11y: every control has an accessible name and a 44px-high touch target', async ({ page }) => {
      await open(page, { weather: 'rain' });
      await page.locator('#amenities summary').click();
      const bad = await page.evaluate(() => {
        const out = [];
        for (const el of document.querySelectorAll('button, select, input, summary, a[href]')) {
          if (el.closest('[hidden]') || el.hidden || el.closest('.sr')) continue;
          const r = el.getBoundingClientRect();
          if (!r.width) continue;
          const name = (el.getAttribute('aria-label') || el.innerText || el.value || el.placeholder || '').trim();
          const id = el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.dataset?.fav ? '[data-fav]' : '');
          if (!name) out.push(`${id}: no accessible name`);
          if (el.tagName !== 'A' && el.tagName !== 'SUMMARY' && (r.height < 43.5 || r.width < 40)) out.push(`${id}: ${Math.round(r.width)}x${Math.round(r.height)}`);
        }
        return out;
      });
      expect(bad).toEqual([]);
    });

    test('[C-01] selected chips, links and header buttons reach text contrast (WCAG 1.4.3)', async ({ page }) => {
      if (!process.env.RAW) test.fail(true, "C-01 brand teal #2f8f83 with white text is below 4.5:1");
      await open(page, { weather: 'rain' });
      await page.click('[data-age=baby]');
      await page.click('#indoor');
      const failing = await page.evaluate(() => {
        const parse = (c) => { const m = c.match(/[\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m[3] ?? 1 }; };
        const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b); };
        const bgOf = (el) => {
          const stack = [];
          for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c.a > 0) { stack.push(c); if (c.a === 1) break; } }
          let base = { r: 255, g: 255, b: 255 };
          for (const c of stack.reverse()) base = { r: c.r * c.a + base.r * (1 - c.a), g: c.g * c.a + base.g * (1 - c.a), b: c.b * c.a + base.b * (1 - c.a) };
          return base;
        };
        const samples = { 'header button': '.top #lang', 'selected chip': '.chip[aria-pressed=true]', 'card link': '.card .links a', 'meta': '.card .meta', 'status': '#status', 'footer': 'footer p', 'version': '.brand small' };
        const out = [];
        for (const [label, sel] of Object.entries(samples)) {
          const el = document.querySelector(sel); if (!el) continue;
          const cs = getComputedStyle(el);
          const fg = parse(cs.color), bg = bgOf(el);
          const L1 = lum(fg), L2 = lum(bg);
          const ratio = (Math.max(L1, L2) + .05) / (Math.min(L1, L2) + .05);
          const px = parseFloat(cs.fontSize), bold = Number(cs.fontWeight) >= 700;
          const need = px >= 24 || (px >= 18.66 && bold) ? 3 : 4.5;
          if (ratio < need) out.push(`${label}: ${ratio.toFixed(2)}:1 < ${need}`);
        }
        return out;
      });
      expect(failing).toEqual([]);
    });
  });
}

test('[T-01] text links in the card footer are at least 24px high (WCAG 2.5.8)', async ({ page }) => {
  if (!process.env.RAW) test.fail(true, "T-01 links are 20-22px high; spacing exception is borderline");
  await open(page);
  const small = await page.evaluate(() => [...document.querySelectorAll('.card .links a, footer a')].filter((a) => a.getBoundingClientRect().height < 24).length);
  expect(small).toBe(0);
});

// ---------------------------------------------------------------- zoom / text size
test.describe('zoom and text size at 320px', () => {
  test.use({ viewport: { width: 320, height: 700 } });
  test('viewport meta does not block pinch zoom', async ({ page }) => {
    await open(page);
    const content = await page.locator('meta[name=viewport]').getAttribute('content');
    expect(content).not.toMatch(/user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?\b/);
  });
  for (const pct of [150, 200]) {
    test(`text enlarged to ${pct}% reflows without horizontal scrolling`, async ({ page }) => {
      await open(page, { weather: 'rain' });
      await page.addStyleTag({ content: `html{font-size:${pct}% !important}` });
      await page.locator('#amenities summary').click();
      await page.locator('.card').first().locator('[data-community] summary').click();
      const o = await overflow(page);
      expect(o, JSON.stringify(o)).toEqual(CLEAN);
    });
  }
  known('Z-01', 'body text scales with the browser default font size (body must not fix 16px)', async ({ page }) => {
    await open(page);
    await page.addStyleTag({ content: 'html{font-size:200% !important}' });
    const px = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('#status')).fontSize));
    expect(px).toBeGreaterThan(24);
  });
});

// ---------------------------------------------------------------- keyboard
test.describe('keyboard', () => {
  test('tab order is logical and every stop shows a focus indicator', async ({ page }) => {
    await open(page, { weather: 'rain' });
    const stops = [];
    for (let i = 0; i < 22; i++) {
      await page.keyboard.press('Tab');
      stops.push(await page.evaluate(() => {
        const el = document.activeElement; const cs = getComputedStyle(el);
        return { id: el.id || el.dataset.tab || el.dataset.age || el.tagName.toLowerCase(), outline: cs.outlineStyle === 'auto' || (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2) };
      }));
    }
    expect(stops.slice(0, 6).map((s) => s.id)).toEqual(['theme', 'lang', 'rain-btn', 'places', 'events', 'indoor']);
    expect(stops.filter((s) => !s.outline).map((s) => s.id)).toEqual([]);
  });
  test('chips toggle with Enter and Space and keep focus', async ({ page }) => {
    await open(page);
    await page.focus('[data-age=baby]');
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-age=baby]')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Space');
    await expect(page.locator('[data-age=baby]')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('[data-age=baby]')).toBeFocused();
  });
  test('details panels open from the keyboard', async ({ page }) => {
    await open(page);
    await page.focus('#amenities summary');
    await page.keyboard.press('Enter');
    await expect(page.locator('#amenities')).toHaveAttribute('open', '');
    await expect(page.locator('[data-amenity=parking]')).toBeVisible();
  });
  known('H-01', 'focused element is never hidden under the sticky header (WCAG 2.4.11)', async ({ page }) => {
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
  });
  known('K-01', 'unsaving a favourite in the Saved view keeps keyboard focus in the page', async ({ page }) => {
    await open(page);
    await page.locator('.heart').nth(1).click();
    await page.click('#favs');
    await expect(page.locator('.card')).toHaveCount(1);
    await page.locator('.heart').first().focus();
    await page.keyboard.press('Enter');
    const active = await page.evaluate(() => document.activeElement.tagName);
    expect(active).not.toBe('BODY');
  });
  test('Tab leaves the map instead of trapping the user', async ({ page }) => {
    await open(page);
    await page.click('#toggle-map');
    await page.focus('#map');
    for (let i = 0; i < 12; i++) await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement.closest('#map'))).toBe(false);
  });
});

// ---------------------------------------------------------------- accessible names
test.describe('accessible names', () => {
  known('A-01', 'favourite buttons name the place they save (not the generic "Guardados")', async ({ page }) => {
    await open(page);
    const names = await page.locator('.heart').evaluateAll((els) => els.slice(0, 5).map((e) => e.getAttribute('aria-label')));
    expect(new Set(names).size).toBe(names.length);
    expect(names[0]).toContain('Fixture');
  });
  known('A-02', 'language button accessible name contains its visible text (WCAG 2.5.3)', async ({ page }) => {
    await open(page);
    const visible = (await page.locator('#lang').innerText()).trim();
    const name = await page.locator('#lang').getAttribute('aria-label');
    expect(name.toLowerCase()).toContain(visible.toLowerCase());
  });
  test('heart and filter buttons expose pressed state', async ({ page }) => {
    await open(page);
    await expect(page.locator('.heart').first()).toHaveAttribute('aria-pressed', 'false');
    await page.locator('.heart').first().click();
    await expect(page.locator('.heart').first()).toHaveAttribute('aria-pressed', 'true');
    for (const sel of ['[data-tab=places]', '[data-tab=events]', '#indoor', '[data-age=baby]', '#favs']) {
      expect(['true', 'false']).toContain(await page.locator(sel).getAttribute('aria-pressed'));
    }
  });
  test('results are announced via a polite status region', async ({ page }) => {
    await open(page);
    await expect(page.locator('#status')).toHaveAttribute('role', 'status');
    await expect(page.locator('#status')).toHaveAttribute('aria-live', 'polite');
  });
  test('landmarks and heading order', async ({ page }) => {
    await open(page);
    expect(await page.locator('main').count()).toBe(1);
    expect(await page.locator('h1').count()).toBe(1);
    const levels = await page.locator('h1, h2, h3').evaluateAll((hs) => hs.map((h) => +h.tagName[1]));
    for (let i = 1; i < levels.length; i++) expect(levels[i] - levels[i - 1]).toBeLessThanOrEqual(1);
  });
  known('A-03', 'weather banner is announced when it appears (not a live region)', async ({ page }) => {
    await open(page, { weather: 'rain' });
    const live = await page.locator('#rain').evaluate((e) => e.getAttribute('role') || e.getAttribute('aria-live'));
    expect(live).toBeTruthy();
  });
  test('English UI shows no Portuguese chrome strings', async ({ page }) => {
    await open(page, { lang: 'en', weather: 'rain' });
    await page.locator('#amenities summary').click();
    await page.locator('.card').first().locator('[data-community] summary').click();
    const joined = (await page.locator('header, .panel, #status, #rain, footer, .card form').allInnerTexts()).join('\n');
    for (const pt of ['Locais', 'Eventos', 'Guardados', 'Perto de mim', 'Pesquisar', 'Mostrar', 'Estacionamento', 'Nenhum resultado', 'Comentário']) expect(joined).not.toContain(pt);
  });
});

// ---------------------------------------------------------------- finding outings
test.describe('finding an outing', () => {
  test('indoor option: only indoor venues; library keeps its warning', async ({ page }) => {
    await open(page);
    const before = await count(page);
    await page.click('#indoor');
    const n = await count(page);
    expect(n).toBe(2);
    expect(n).toBeLessThan(before);
    await expect(page.locator('.card .badge.outdoor')).toHaveCount(0);
    await expect(page.locator('.card .badge.indoor')).toHaveCount(2);
    await expect(page.locator('#indoor')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.card', { hasText: 'Library Indoor' })).toContainText('não confirmado');
  });

  test('all four amenity filters combine; the count stays visible when the panel is closed', async ({ page }) => {
    await open(page);
    await page.locator('#amenities summary').click();
    for (const k of ['parking', 'shade', 'stroller', 'cafe']) await page.click(`[data-amenity=${k}]`);
    expect(await count(page)).toBe(1);
    await expect(page.locator('.card h3')).toHaveText('Fixture All Amenities');
    await expect(page.locator('#active-count')).toHaveText('(4)');
    await page.locator('#amenities summary').click();
    await expect(page.locator('#active-count')).toBeVisible();
    await expect(page.locator('#active-count')).toHaveText('(4)');
    await page.locator('#amenities summary').click();
    await page.click('[data-amenity=cafe]');
    await expect(page.locator('#active-count')).toHaveText('(3)');
    for (const k of ['parking', 'shade', 'stroller']) await page.click(`[data-amenity=${k}]`);
    await expect(page.locator('#active-count')).toHaveText('');
    expect(await count(page)).toBe(places.length);
  });

  test('indoor + four amenities that cannot match gives zero results with the coverage message', async ({ page }) => {
    await open(page);
    await page.click('#indoor');
    await page.locator('#amenities summary').click();
    for (const k of ['parking', 'shade', 'stroller', 'cafe']) await page.click(`[data-amenity=${k}]`);
    expect(await count(page)).toBe(0);
    await expect(page.locator('.empty')).toContainText('não significa');
  });

  test('empty search can be cleared and the list recovers', async ({ page }) => {
    await open(page);
    await page.fill('#q', 'zzzzzz');
    expect(await count(page)).toBe(0);
    await expect(page.locator('.empty')).toBeVisible();
    await page.fill('#q', '');
    expect(await count(page)).toBe(places.length);
    await page.fill('#q', 'LIBRARY');
    expect(await count(page)).toBe(2);
    await page.locator('#q').press('Control+a');
    await page.locator('#q').press('Backspace');
    expect(await count(page)).toBe(places.length);
  });

  test('accent-insensitive search', async ({ page }) => {
    await open(page);
    await page.fill('#q', 'ficticia'); // address "Rua Fictícia 1" (all but the long-address fixture)
    expect(await count(page)).toBe(places.length - 1);
  });

  known('F-01', 'zero-results state offers a one-tap way to clear the filters', async ({ page }) => {
    await open(page);
    await page.fill('#q', 'zzzzzz');
    await expect(page.locator('.empty button, .empty a')).toBeVisible({ timeout: 1000 });
  });

  known('F-02', 'result count uses the correct singular in Portuguese ("1 resultado")', async ({ page }) => {
    await open(page);
    await page.fill('#q', 'Extraordinariamente');
    await expect(page.locator('#status')).toHaveText(/^1 resultado(?!s)/);
  });

  known('F-03', 'result count uses the correct singular in English ("1 result")', async ({ page }) => {
    await open(page, { lang: 'en' });
    await page.fill('#q', 'Extraordinariamente');
    await expect(page.locator('#status')).toHaveText(/^1 result(?!s)/);
  });

  test('switching places ↔ events keeps filters understandable', async ({ page }) => {
    await open(page);
    await page.click('#indoor');
    await page.click('[data-age=baby]');
    await page.click('[data-tab=events]');
    await expect(page.locator('[data-tab=events]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-tab=places]')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#amenities')).toBeHidden();
    await expect(page.locator('#kind')).toBeHidden();
    await expect(page.locator('#when')).toBeVisible();
    await expect(page.locator('#status')).toContainText('sem local interior confirmado');
    await page.click('#indoor');
    await page.click('[data-age=baby]');
    expect(await count(page)).toBe(2);
    await page.click('[data-tab=places]');
    await expect(page.locator('#kind')).toBeVisible();
    await expect(page.locator('#when')).toBeHidden();
    expect(await count(page)).toBe(places.length);
  });

  test('events: today filter; indoor never inherits a venue setting', async ({ page }) => {
    await open(page);
    await page.click('[data-tab=events]');
    await page.selectOption('#when', 'today');
    expect(await count(page)).toBe(1);
    await expect(page.locator('.card .badge').first()).toContainText(/desconhecido|unknown/);
    await page.click('#indoor');
    expect(await count(page)).toBe(0);
  });

  known('F-04', 'a place-only filter hidden on the Events tab (category) is disclosed or reset', async ({ page }) => {
    await open(page);
    await page.selectOption('#kind', 'library');
    await page.click('[data-tab=events]');
    const status = await page.locator('#status').innerText();
    expect((await page.locator('#kind').isVisible()) || /bibliotec|librar/i.test(status)).toBe(true);
  });

  known('F-05', 'zero events for a municipality explains the cause', async ({ page }) => {
    await open(page);
    await page.click('[data-tab=events]');
    await page.selectOption('#muni', 'Cascais');
    expect(await count(page)).toBe(0);
    await expect(page.locator('.empty')).toContainText(/Cascais|município|municipality/i);
  });

  test('"Show more" reveals the remaining places', async ({ page }) => {
    await open(page);
    await expect(page.locator('.card')).toHaveCount(40);
    await page.click('#more');
    await expect(page.locator('.card')).toHaveCount(places.length);
    await expect(page.locator('#more')).toBeHidden();
  });
});

// ---------------------------------------------------------------- degraded environments
test.describe('degraded environments keep browsing and directions usable', () => {
  const browsing = async (page) => {
    expect(await count(page)).toBeGreaterThan(0);
    await page.fill('#q', 'Playground');
    expect(await count(page)).toBe(2);
    await page.fill('#q', '');
    await page.click('#indoor');
    expect(await count(page)).toBe(2);
    await page.click('#indoor');
  };
  const directions = async (page, external) => {
    const a = page.locator('.card .links a', { hasText: /Direções|Directions/ }).first();
    await expect(a).toHaveAttribute('href', /^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=-?\d+\.\d+,-?\d+\.\d+$/);
    await expect(a).toHaveAttribute('rel', /noopener/);
    await expect(a).toHaveAttribute('target', '_blank');
    const [popup] = await Promise.all([page.waitForEvent('popup'), a.click()]);
    await popup.waitForLoadState('domcontentloaded').catch(() => {});
    expect(external.some((u) => u.startsWith('https://www.google.com/maps/dir/'))).toBe(true);
    await popup.close();
  };

  for (const geo of ['denied', 'unavailable', 'timeout']) {
    test(`location ${geo}: message, municipality fallback, list and directions work`, async ({ page, external }) => {
      await open(page, { geo });
      await page.click('#near');
      await expect(page.locator('#status')).toContainText(/Sem localização/);
      await page.selectOption('#muni', 'Cascais');
      expect(await count(page)).toBe(2);
      await expect(page.locator('.card .meta', { hasText: /km/ })).toHaveCount(0);
      await directions(page, external);
      expect(await page.evaluate(() => window.__calls.geo)).toBeLessThanOrEqual(1); // only our stub was asked
    });
  }

  test('location granted (synthetic point) sorts by distance', async ({ page }) => {
    await open(page, { geo: 'ok' });
    await page.click('#near');
    await expect(page.locator('.card .meta').first()).toContainText('km');
  });

  known('L-01', 'denied-location message does not replace the results count', async ({ page }) => {
    await open(page, { geo: 'denied' });
    await page.click('#near');
    await expect(page.locator('#status')).toContainText(/\d+ (resultados|results)/);
  });

  known('L-02', '"Near me" exposes its state (aria-pressed) and can be switched off after success', async ({ page }) => {
    await open(page, { geo: 'ok' });
    await page.click('#near');
    await expect(page.locator('#near')).toHaveAttribute('aria-pressed', /true|false/);
  });

  for (const weather of ['500', 'abort', 'garbage', 'null', 'none']) {
    test(`weather ${weather}: no banner, no error, app usable`, async ({ page, external }) => {
      await open(page, { weather });
      await expect(page.locator('#rain')).toBeHidden();
      await expect(page.locator('#status')).not.toContainText('Erro');
      await browsing(page);
      await directions(page, external);
    });
  }

  test('rain banner offers indoor and hides on the Events tab', async ({ page }) => {
    await open(page, { weather: 'rain' });
    await expect(page.locator('#rain')).toContainText('80%');
    await page.click('#rain-btn');
    expect(await count(page)).toBe(2);
    await page.click('[data-tab=events]');
    await expect(page.locator('#rain')).toBeHidden();
  });

  test('failed map tiles: map shows markers; list and directions remain', async ({ page, external }) => {
    await open(page, { tiles: 'abort' });
    await page.click('#toggle-map');
    await expect(page.locator('#map.leaflet-container')).toBeVisible();
    await expect(page.locator('#map path.leaflet-interactive').first()).toBeAttached();
    await browsing(page);
    await directions(page, external);
    expect(await overflow(page)).toEqual(CLEAN);
  });

  known('M-01', 'failed tiles are explained to the user instead of leaving a blank map', async ({ page }) => {
    await open(page, { tiles: 'abort' });
    await page.click('#toggle-map');
    await expect(page.locator('#map')).toContainText(/indispon|unavailable|não foi possível|could not/i, { timeout: 2000 });
  });

  test('blocked storage: app boots; filters, language, theme and favourites work in-session', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await open(page, { storage: 'blocked' });
    await page.click('[data-age=toddler]');
    expect(await count(page)).toBe(2);
    await page.locator('.heart').first().click();
    await expect(page.locator('.heart').first()).toHaveAttribute('aria-pressed', 'true');
    await page.click('#favs');
    await expect(page.locator('.card')).toHaveCount(1);
    await page.click('#lang');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    const before = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await page.click('#theme');
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).not.toBe(before);
    expect(errors).toEqual([]);
  });

  test('blocked storage: nothing persists after reload and nothing crashes', async ({ page }) => {
    await open(page, { storage: 'blocked' });
    await page.click('[data-age=baby]');
    await page.reload();
    await expect(page.locator('[data-age=baby]')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.card').first()).toBeVisible();
  });

  known('D-01', 'one failing data file (events.json) must not take places offline', async ({ page }) => {
    await open(page, { eventsStatus: 500 });
    await expect(page.locator('.card').first()).toBeVisible({ timeout: 3000 });
  });

  test('places.json failure shows an error message and no crash', async ({ page }) => {
    await page.route('**/data/places.json', (r) => r.fulfill({ status: 500, body: 'x' }));
    await page.route('**/data/events.json', (r) => r.fulfill({ json: events }));
    await page.route('**/api.ipma.pt/**', (r) => r.abort());
    await page.goto('./');
    await expect(page.locator('#status')).toContainText('Erro');
  });

  known('D-02', 'data load error offers a retry action', async ({ page }) => {
    await page.route('**/data/places.json', (r) => r.fulfill({ status: 500, body: 'x' }));
    await page.route('**/api.ipma.pt/**', (r) => r.abort());
    await page.goto('./');
    await expect(page.locator('#status')).toContainText('Erro');
    await expect(page.locator('button:has-text("Tentar"), button:has-text("Retry")').first()).toBeVisible({ timeout: 1000 });
  });
});

// ---------------------------------------------------------------- contribution drafts and favourites
test.describe('contribution draft and favourites', () => {
  const openDraft = async (page, n = 0) => {
    const card = page.locator('.card').nth(n);
    await card.locator('[data-community] summary').click();
    await expect(card.locator('form')).toBeVisible();
    return card;
  };

  test('typed text and selects survive toggling a favourite on the same card', async ({ page }) => {
    await open(page);
    const card = await openDraft(page);
    await card.locator('textarea').fill('Tem sombra de manhã.');
    await card.locator('select[name=hasShade]').selectOption({ index: 1 });
    await card.locator('.heart').click();
    await expect(card.locator('.heart')).toHaveAttribute('aria-pressed', 'true');
    await expect(card.locator('textarea')).toHaveValue('Tem sombra de manhã.');
    await expect(card.locator('select[name=hasShade]')).not.toHaveValue('');
    await card.locator('.heart').click();
    await expect(card.locator('textarea')).toHaveValue('Tem sombra de manhã.');
  });

  test('typed text survives toggling a favourite on another card', async ({ page }) => {
    await open(page);
    const card = await openDraft(page);
    await card.locator('textarea').fill('rascunho');
    await page.locator('.card').nth(2).locator('.heart').click();
    await expect(card.locator('textarea')).toHaveValue('rascunho');
  });

  test('empty submit shows a prompt; copy writes only to the clipboard stub', async ({ page, external }) => {
    await open(page, { clipboard: 'ok' });
    const card = await openDraft(page);
    await card.locator('button[value=copy]').click();
    await expect(card.locator('[role=alert]')).toBeVisible();
    await card.locator('textarea').fill('Nota de teste');
    await card.locator('button[value=copy]').click();
    await expect(card.locator('output')).toContainText(/copiada|copied/i);
    const clip = await page.evaluate(() => window.__calls.clip);
    expect(clip).toHaveLength(1);
    expect(clip[0]).toContain('Nota de teste');
    expect(clip[0]).toContain(await card.locator('h3').innerText());
    expect(external).toEqual([]);
    expect(await page.locator('a[href^="mailto:"]').count()).toBe(0);
  });

  test('clipboard failure falls back to a selectable read-only text box with a name', async ({ page }) => {
    await open(page, { clipboard: 'fail' });
    const card = await openDraft(page);
    await card.locator('textarea').fill('Nota');
    await card.locator('button[value=copy]').click();
    const fallback = card.locator('output textarea[readonly]');
    await expect(fallback).toBeVisible();
    await expect(fallback).toHaveAttribute('aria-label', /Copiar|Copy/);
    expect(await fallback.inputValue()).toContain('Nota');
  });

  test('without Web Share and without contact address the primary send button is hidden', async ({ page }) => {
    await open(page);
    const card = await openDraft(page);
    await expect(card.locator('form .chip')).toBeHidden();
  });

  test('with Web Share the draft goes to the share stub, never to email or network', async ({ page, external }) => {
    await open(page, { share: true });
    const card = await openDraft(page);
    await card.locator('textarea').fill('Partilhar isto');
    await card.locator('form .chip').click();
    await expect.poll(() => page.evaluate(() => window.__calls.share.length)).toBe(1);
    expect((await page.evaluate(() => window.__calls.share[0])).text).toContain('Partilhar isto');
    expect(external).toEqual([]);
  });

  test('draft form fits at 320px in English without overflow', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await open(page, { lang: 'en' });
    await openDraft(page);
    expect(await overflow(page)).toEqual(CLEAN);
  });

  known('R-01', 'a draft is kept when an unrelated control re-renders the list', async ({ page }) => {
    await open(page);
    const card = await openDraft(page);
    await card.locator('textarea').fill('Não percas isto');
    await page.click('#favs');
    await page.click('#favs');
    await expect(page.locator('.card').first().locator('textarea')).toHaveValue('Não percas isto');
  });

  known('R-02', 'a draft is kept while the user searches and the card remains in the list', async ({ page }) => {
    await open(page);
    const card = await openDraft(page);
    await card.locator('textarea').fill('Texto longo escrito aqui');
    await page.fill('#q', 'Fixture');
    await expect(page.locator('.card').first().locator('textarea')).toHaveValue('Texto longo escrito aqui');
  });

  test('favourites persist across reload and the Saved view lists only them', async ({ page }) => {
    await open(page);
    await page.locator('.heart').nth(1).click();
    await page.reload();
    await expect(page.locator('.card').first()).toBeVisible();
    await expect(page.locator('.heart[aria-pressed=true]')).toHaveCount(1);
    await page.click('#favs');
    expect(await count(page)).toBe(1);
    await expect(page.locator('#favs')).toHaveAttribute('aria-pressed', 'true');
  });

  known('R-03', 'Saved view with nothing saved explains itself, not the coverage message', async ({ page }) => {
    await open(page);
    await page.click('#favs');
    expect(await count(page)).toBe(0);
    await expect(page.locator('.empty')).toContainText(/guard|sav/i);
  });

  test('external links open in a new tab with noopener; the app is never navigated away', async ({ page, external }) => {
    await open(page);
    const ext = page.locator('a[href^="http"]');
    expect(await ext.count()).toBeGreaterThan(0);
    for (const a of await ext.all()) {
      await expect(a).toHaveAttribute('target', '_blank');
      await expect(a).toHaveAttribute('rel', /noopener/);
    }
    const [popup] = await Promise.all([page.waitForEvent('popup'), ext.first().click()]);
    await popup.close();
    expect(page.url()).toContain('localhost:4333');
    expect(external.length).toBeGreaterThan(0);
  });
});

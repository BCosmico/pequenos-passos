// Plan 012: filter summary, collapsible panel, and events above places on one page.
// Everything is synthetic and mocked; fixture dates are relative to today in Europe/Lisbon.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { day, openPanel, openSearch, openAmenities } from './fixtures/plan012.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

const place = (id, name, municipality, kind, setting, ages) =>
  ({ id, name, municipality, kind, setting, ages, address: null, lat: 38.7, lon: -9.15, credit: 'Fixture' });
const PLACES = [
  place('p-a', 'Alfa', 'Lisboa', 'park', 'outdoor', ['toddler']),
  place('p-b', 'Bravo', 'Lisboa', 'library', 'indoor', []),
  place('p-c', 'Charlie', 'Cascais', 'playground', 'outdoor', ['toddler', 'preschool']),
  place('p-d', 'Delta', 'Lisboa', 'playground', 'unknown', ['school']),
  place('p-e', 'Eco', 'Amadora', 'playground', 'outdoor', []),
];

const event = (id, n, ages, setting, over = {}) => ({
  id, title: `Evento ${id}`, url: `https://example.org/${id}`, venue: null, dates: [day(n)], start: day(n), end: day(n),
  price: null, ages, setting, municipality: 'Lisboa', credit: 'Fixture', ...over,
});
const EVENTS = [
  event('past', -1, ['toddler'], 'indoor'),
  event('ok', 0, ['toddler'], 'indoor', { venue: 'Sala Alfa', price: '5 €' }),
  event('nothing', 1, [], 'unknown'),
  event('noage', 2, [], 'indoor'),
  event('school', 3, ['school'], 'unknown'),
  event('outside', 3, [], 'outdoor'),
  event('noset', 6, ['toddler'], 'unknown'), // last day of the seven-day window
  event('later', 7, ['toddler'], 'indoor'),  // first day after it
];
const THIS_WEEK = ['ok', 'nothing', 'noage', 'school', 'outside', 'noset'];
const UPCOMING = [...THIS_WEEK, 'later'];

const T = {
  pt: { week: 'Esta semana', upcoming: 'Próximos eventos', all: /Ver todos \(7\)/, show: /^Ver/, hide: /^Esconder/, err: /Erro/, age: /idade/i, setting: /ambiente/i, cascais: 'Ainda não temos eventos para Cascais', amadora: 'Sem eventos para Amadora', sentence: [/todas as idades/i, /qualquer zona/i, /interior ou exterior/i] },
  en: { week: 'This week', upcoming: 'Upcoming events', all: /See all \(7\)/, show: /^Show/, hide: /^Hide/, err: /Failed/, age: /\bage/i, setting: /setting|indoor|outdoor/i, cascais: 'We don’t have events for Cascais', amadora: 'No events for Amadora', sentence: [/all ages/i, /anywhere/i, /indoor or outdoor/i] },
};
const LANGS = ['pt', 'en'];

/** opts: lang, places, events, forecast (today's IPMA fields), amenities, fail: {places, events} (mutable). */
async function open(page, opts = {}) {
  const { lang = 'pt', places = PLACES, events = EVENTS, forecast = {}, amenities = {}, fail = {} } = opts;
  await page.route('**/data/places.json', (r) => fail.places ? r.fulfill({ status: 500, body: 'x' }) : r.fulfill({ json: places }));
  await page.route('**/data/events.json', (r) => fail.events ? r.fulfill({ status: 500, body: 'x' }) : r.fulfill({ json: events }));
  await page.route('**/forecast.json', (r) => r.fulfill({ json: { data: [{ forecastDate: day(0), ...forecast }] } }));
  await page.route('**/tile.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'image/png', body: PNG }));
  await page.route('**/pequenos-passos/', async (route) => {
    const response = await route.fetch();
    const body = (await response.text()).replace(/(<script[^>]+id="community"[^>]*>).*?<\/script>/s,
      '$1' + JSON.stringify({ amenities, comments: {} }) + '</script>');
    await route.fulfill({ response, body });
  });
  await page.addInitScript((l) => {
    try { if (!localStorage.getItem('lang')) localStorage.setItem('lang', JSON.stringify(l)); } catch { /* private mode */ }
  }, lang);
  await page.goto('./');
  await expect(page.locator('#status')).toContainText(fail.places ? T[lang].err : /\d/);
}

const count = async (page) => Number((await page.locator('#status').innerText()).match(/^(\d+)/)[1]);
const idsOf = async (locator) => (await locator.evaluateAll((els) => els.map((e) => e.dataset.event))).sort();
// Polls, because the page re-renders after each action.
const expectIds = (locator, ids) => expect.poll(() => idsOf(locator)).toEqual([...ids].sort());
const strip = (page) => page.locator('#events-strip li.event:not([data-unconfirmed])');
const listed = (page) => page.locator('#events-list li.event:not([data-unconfirmed])');
const revealed = (page) => page.locator('#events li.event[data-unconfirmed]:visible');
const shown = (page) => page.locator('#events li.event:visible');
const pick = async (page, ...selectors) => { await openPanel(page); for (const s of selectors) await page.click(s); };
const tokens = async (page) => Object.fromEntries(await revealed(page).evaluateAll((els) =>
  els.map((e) => [e.dataset.event, e.dataset.unconfirmed.split(/\s+/).filter(Boolean).sort().join(' ')])));

// ------------------------------------------------------------------ panel and focus
test('panel is closed on load, opens from the toggle, keeps focus there and is not remembered', async ({ page }) => {
  await open(page);
  const toggle = page.locator('#filters-toggle');
  await expect(page.locator('#filters-panel')).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toHaveAttribute('aria-controls', 'filters-panel');
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#filters-panel')).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(toggle).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#filters-panel')).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeFocused();
  await toggle.click();
  await page.reload();
  await expect(page.locator('#status')).toContainText(/\d/);
  await expect(page.locator('#filters-panel')).toBeHidden();
});

for (const [group, first] of [['age', '[data-age=baby]'], ['muni', '#muni'], ['setting', '#indoor']]) {
  test(`the ${group} button in the sentence opens the panel and focuses its group, clear of the header`, async ({ page }) => {
    await open(page);
    expect(await page.locator('#summary [data-open-filter]').evaluateAll((els) => els.map((e) => e.dataset.openFilter)))
      .toEqual(['age', 'muni', 'setting']);
    await page.click(`[data-open-filter=${group}]`);
    await expect(page.locator('#filters-panel')).toBeVisible();
    await expect(page.locator('#filters-toggle')).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator(first)).toBeFocused();
    const gap = await page.evaluate(() => document.activeElement.getBoundingClientRect().top - document.querySelector('.top').getBoundingClientRect().bottom);
    expect(gap).toBeGreaterThanOrEqual(-1);
  });
}

for (const lang of LANGS) {
  test(`the done button gives the place count, closes the panel and focuses the status (${lang})`, async ({ page }) => {
    await open(page, { lang });
    await openPanel(page);
    const done = page.locator('#filters-done');
    await expect(done).toHaveText(lang === 'pt' ? 'Ver 5 sítios' : 'Show 5 places');
    await page.selectOption('#muni', 'Cascais');
    await expect(done).toHaveText(lang === 'pt' ? 'Ver 1 sítio' : 'Show 1 place');
    await done.click();
    await expect(page.locator('#filters-panel')).toBeHidden();
    await expect(page.locator('#status')).toBeFocused();
  });
}

test('clearing resets every filter including search and keeps focus in the page', async ({ page }) => {
  await open(page);
  await pick(page, '#outdoor', '[data-age=baby]');
  await openSearch(page);
  await page.fill('#q', 'zzzz');
  await page.click('#list #clear');
  await expect(page.locator('#status')).toBeFocused();
  await expect(page.locator('#q')).toHaveValue('');
  expect(await count(page)).toBe(5);
  await pick(page, '#indoor', '[data-age=toddler]');
  await page.selectOption('#muni', 'Lisboa');
  await openSearch(page);
  await page.fill('#q', 'Alfa');
  await openPanel(page);
  await page.click('#filters-reset');
  for (const sel of ['#indoor', '#outdoor', '[data-age=toddler]']) await expect(page.locator(sel)).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#muni')).toHaveValue('');
  await expect(page.locator('#q')).toHaveValue('');
  expect(await count(page)).toBe(5);
  expect(await page.evaluate(() => document.activeElement.tagName)).not.toBe('BODY');
});

// ------------------------------------------------------------------ sentence and setting
for (const lang of LANGS) {
  test(`the sentence follows the active filters (${lang})`, async ({ page }) => {
    const [anyAge, anywhere, either] = T[lang].sentence;
    await open(page, { lang, amenities: { 'p-a': { parking: { value: 'free', checked: '2026-12-15', url: 'https://example.org/a' } } } });
    const summary = page.locator('#summary');
    await expect(summary).toBeVisible();
    for (const text of [anyAge, anywhere, either]) await expect(summary).toContainText(text);
    const extras = lang === 'pt' ? [/jardi(m|ns)/i, /estacionamento/i] : [/garden/i, /parking/i];
    for (const text of extras) await expect(summary).not.toContainText(text);

    await pick(page, '[data-age=toddler]');
    await expect(summary).toContainText(lang === 'pt' ? /1–3 anos/ : /1–3 yrs/);
    await expect(summary).not.toContainText(anyAge);
    await page.click('[data-age=preschool]');
    await expect(summary).toContainText(lang === 'pt' ? /1–3( anos)?\s+e\s+3–6 anos/ : /1–3( yrs)?\s+and\s+3–6 yrs/);
    await page.selectOption('#muni', 'Cascais');
    await expect(summary).toContainText('Cascais');
    await expect(summary).not.toContainText(anywhere);
    await page.click('#indoor');
    await expect(summary).toContainText(lang === 'pt' ? /interior/i : /indoor/i);
    await expect(summary).not.toContainText(lang === 'pt' ? /exterior/i : /outdoor/i);
    await page.click('#outdoor');
    await expect(summary).toContainText(lang === 'pt' ? /exterior/i : /outdoor/i);
    await expect(summary).not.toContainText(lang === 'pt' ? /interior/i : /indoor/i);

    await page.selectOption('#kind', 'park');
    await openAmenities(page);
    await page.click('[data-amenity=parking]');
    for (const text of extras) await expect(summary).toContainText(text);
    await openSearch(page);
    await page.fill('#q', 'Zebra');
    await expect(summary).not.toContainText('Zebra');
  });

  test(`saved ages show in the sentence after a reload with the panel closed (${lang})`, async ({ page }) => {
    await open(page, { lang });
    await pick(page, '[data-age=toddler]', '[data-age=preschool]');
    await page.reload();
    await expect(page.locator('#status')).toContainText(/\d/);
    await expect(page.locator('#filters-panel')).toBeHidden();
    await expect(page.locator('#summary')).toContainText(lang === 'pt' ? /1–3( anos)?\s+e\s+3–6 anos/ : /1–3( yrs)?\s+and\s+3–6 yrs/);
    expect(await count(page)).toBe(1);
  });

  test(`the sentence changes language with the page (${lang})`, async ({ page }) => {
    await open(page, { lang });
    await page.click('#lang');
    for (const text of T[lang === 'pt' ? 'en' : 'pt'].sentence) await expect(page.locator('#summary')).toContainText(text);
  });
}

test('Interior and Exterior exclude each other, and pressing the active one clears it', async ({ page }) => {
  await open(page);
  await openPanel(page);
  const indoor = page.locator('#indoor');
  const outdoor = page.locator('#outdoor');
  const state = async (a, b, n) => {
    await expect(indoor).toHaveAttribute('aria-pressed', a);
    await expect(outdoor).toHaveAttribute('aria-pressed', b);
    await expect(page.locator('#list li.card')).toHaveCount(n);
  };
  await state('false', 'false', 5);
  await indoor.click();
  await state('true', 'false', 1);
  await outdoor.click();
  await state('false', 'true', 3); // the unknown setting never counts as outdoor
  await outdoor.click();
  await state('false', 'false', 5);
  await indoor.click();
  await indoor.click();
  await state('false', 'false', 5);
});

// ------------------------------------------------------------------ evidence rule for events
for (const lang of LANGS) {
  test(`an age and a setting hide unconfirmed events, count them and reveal them labelled (${lang})`, async ({ page }) => {
    await open(page, { lang });
    await expect(page.locator('#events-unconfirmed')).toBeHidden();
    await pick(page, '[data-age=toddler]', '#indoor');
    await expectIds(strip(page), ['ok']);
    await expectIds(shown(page), ['ok']);
    const line = page.locator('#events-unconfirmed');
    await expect(line).toContainText(/\b3\b/);
    await expect(page.locator('#events-all')).toContainText('(2)');
    const toggle = page.locator('#show-unconfirmed');
    await expect(toggle).toHaveText(T[lang].show);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    await expect(toggle).toHaveText(T[lang].hide);
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect.poll(() => tokens(page)).toEqual({ nothing: 'age setting', noage: 'age', noset: 'setting' });
    const card = (id) => page.locator(`#events li.event[data-event=${id}]:visible`);
    await expect(card('nothing')).toContainText(T[lang].age);
    await expect(card('nothing')).toContainText(T[lang].setting);
    await expect(card('noage')).toContainText(T[lang].age);
    await expect(card('noage')).not.toContainText(lang === 'pt' ? /ambiente/i : /setting/i);
    await expect(card('noset')).toContainText(T[lang].setting);
    // Documented mismatches are neither shown nor counted, and the confirmed event stays.
    for (const id of ['school', 'outside']) await expect(page.locator(`#events li.event[data-event=${id}]:visible`)).toHaveCount(0);
    await expectIds(strip(page), ['ok']);
    await expectIds(shown(page), ['ok', 'nothing', 'noage', 'noset']);
    await toggle.click();
    await expectIds(shown(page), ['ok']);
  });
}

for (const [selector, confirmed, unconfirmed, token] of [
  ['[data-age=toddler]', ['ok', 'noset'], ['nothing', 'noage', 'outside'], 'age'],
  ['#indoor', ['ok', 'noage'], ['nothing', 'school', 'noset'], 'setting'],
  ['#outdoor', ['outside'], ['nothing', 'school', 'noset'], 'setting'],
]) {
  test(`only the selected filter is judged and named (${selector})`, async ({ page }) => {
    await open(page);
    await pick(page, selector);
    await expectIds(strip(page), confirmed);
    await expect(page.locator('#events-unconfirmed')).toContainText(new RegExp(`\\b${unconfirmed.length}\\b`));
    await page.click('#show-unconfirmed');
    await expect.poll(() => tokens(page)).toEqual(Object.fromEntries(unconfirmed.map((id) => [id, token])));
    await expectIds(shown(page), [...confirmed, ...unconfirmed]);
  });
}

test('several ages must all match, for events and places', async ({ page }) => {
  const events = [
    event('both', 1, ['toddler', 'preschool'], 'indoor'),
    event('one', 1, ['toddler'], 'indoor'),
    event('unknown', 1, [], 'indoor'),
  ];
  await open(page, { events });
  await pick(page, '[data-age=toddler]', '[data-age=preschool]');
  await expect(page.locator('#list li.card h3')).toHaveText(['Charlie']);
  await expect(page.locator('#status')).toContainText('2 ocultos por falta de idade confirmada');
  await expectIds(strip(page), ['both']);
  await expect(page.locator('#events-unconfirmed')).toContainText(/\b1\b/);
  await page.click('#show-unconfirmed');
  await expectIds(shown(page), ['both', 'unknown']);
});

test('a week with only unconfirmed events keeps them behind the count; with only mismatches it falls back', async ({ page }) => {
  const events = [event('unknown', 1, [], 'unknown'), event('wrong', 1, ['school'], 'unknown'), event('far', 10, ['toddler'], 'indoor')];
  await open(page, { events });
  await pick(page, '[data-age=toddler]');
  await expect(page.locator('#events-title')).toHaveText(T.pt.week);
  await expectIds(strip(page), []);
  await expect(page.locator('#events-unconfirmed')).toContainText(/\b1\b/);
  await page.click('[data-age=toddler]');
  await page.click('[data-age=baby]'); // now both events this week are mismatches or unknown
  await expect(page.locator('#events-unconfirmed')).toContainText(/\b1\b/);
  await page.unroute('**/data/events.json');
  await page.route('**/data/events.json', (r) => r.fulfill({ json: events.slice(1) }));
  await page.reload();
  await expect(page.locator('#status')).toContainText(/\d/);
  await page.click('#filters-toggle');
  await page.click('[data-age=baby]');
  await page.click('[data-age=toddler]');
  await expect(page.locator('#events-title')).toHaveText(T.pt.upcoming);
  await expectIds(strip(page), ['far']);
  await expect(page.locator('#events-unconfirmed')).toBeHidden();
});

// ------------------------------------------------------------------ strip, full list, areas, failures
for (const lang of LANGS) {
  test(`this week runs from today to day six, and "see all" lists every upcoming event once (${lang})`, async ({ page }) => {
    await open(page, { lang });
    await expect(page.locator('#events-title')).toHaveText(T[lang].week);
    await expectIds(strip(page), THIS_WEEK);
    const all = page.locator('#events-all');
    await expect(all).toHaveText(T[lang].all);
    await expect(all).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#when')).toBeHidden();
    const ok = page.locator('#events-strip li.event[data-event=ok]');
    await expect(ok.locator('a')).toHaveAttribute('href', 'https://example.org/ok');
    await expect(ok).toContainText('Sala Alfa');
    await expect(ok).toContainText('5 €');
    await expect(page.locator('#events li.card')).toHaveCount(0);
    await expect(page.locator('#list li.event')).toHaveCount(0);
    await all.click();
    await expect(all).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#events-strip')).toBeHidden();
    await expectIds(shown(page), UPCOMING);
    await all.click();
    await expect(page.locator('#events-list')).toBeHidden();
    await expectIds(shown(page), THIS_WEEK);
  });

  test(`with nothing this week the strip shows upcoming events (${lang})`, async ({ page }) => {
    await open(page, { lang, events: [event('past', -1, [], 'unknown'), event('a', 7, [], 'unknown'), event('b', 20, [], 'unknown')] });
    await expect(page.locator('#events-title')).toHaveText(T[lang].upcoming);
    await expectIds(strip(page), ['a', 'b']);
    await expect(page.locator('#events-all')).toContainText('(2)');
  });

  test(`an area without events is explained in one line (${lang})`, async ({ page }) => {
    await open(page, { lang });
    await openPanel(page);
    const section = page.locator('#events');
    await page.selectOption('#muni', 'Cascais');
    await expect(section).toBeVisible();
    await expect(section).toContainText(T[lang].cascais);
    await expect(section.locator('a')).toHaveAttribute('href', /^https:\/\/360\.cascais\.pt\//);
    await expect(section.locator('li.event')).toHaveCount(0);
    await page.selectOption('#muni', 'Amadora');
    await expect(section).toContainText(T[lang].amadora);
    await expect(section.locator('a')).toHaveCount(0);
    await expect(page.locator('#partial')).toBeVisible();
    await openSearch(page);
    await page.selectOption('#muni', '');
    await page.fill('#q', 'zzzz');
    await expect(section).toBeHidden();
  });

  test(`a failed events file keeps places and offers a retry (${lang})`, async ({ page }) => {
    const fail = { events: true };
    await open(page, { lang, fail });
    await expect(page.locator('#list li.card')).toHaveCount(5);
    await expect(page.locator('#status')).not.toContainText(T[lang].err);
    await expect(page.locator('#events')).toContainText(T[lang].err);
    await expect(page.locator('#retry')).toHaveCount(1);
    fail.events = false;
    await page.click('#events #retry');
    await expectIds(strip(page), THIS_WEEK);
    await expect(page.locator('#retry')).toHaveCount(0);
  });

  test(`a failed places file keeps events and offers a retry (${lang})`, async ({ page }) => {
    const fail = { places: true };
    await open(page, { lang, fail });
    await expect(page.locator('#retry')).toHaveCount(1);
    await expectIds(strip(page), THIS_WEEK);
    await expect(page.locator('#events')).not.toContainText(T[lang].err);
    fail.places = false;
    await page.click('#list #retry');
    await expect(page.locator('#list li.card')).toHaveCount(5);
    await expect(page.locator('#retry')).toHaveCount(0);
  });

  test(`both files failing gives a single retry in the list (${lang})`, async ({ page }) => {
    const fail = { places: true, events: true };
    await open(page, { lang, fail });
    await expect(page.locator('#retry')).toHaveCount(1);
    await expect(page.locator('#list #retry')).toBeVisible();
    fail.places = fail.events = false;
    await page.click('#retry');
    await expect(page.locator('#list li.card')).toHaveCount(5);
    await expectIds(strip(page), THIS_WEEK);
    await expect(page.locator('#retry')).toHaveCount(0);
  });
}

test('the date filter applies to the full list only and survives an empty date', async ({ page }) => {
  await open(page);
  await page.click('#events-all');
  const isWeekend = (iso) => [0, 6].includes(new Date(iso + 'T12:00:00Z').getUTCDay());
  const weekend = [0, 1, 2, 3, 4, 5, 6, 7].map(day).filter(isWeekend).slice(0, 2);
  const onWeekend = EVENTS.filter((e) => weekend.includes(e.dates[0])).map((e) => e.id);
  await page.selectOption('#when', 'today');
  await expectIds(listed(page), ['ok']);
  await page.selectOption('#when', 'tomorrow');
  await expectIds(listed(page), ['nothing']);
  await page.selectOption('#when', 'weekend');
  await expectIds(listed(page), onWeekend);
  await expect(page.locator('#events-all')).toContainText('(7)'); // independent of the date filter
  await page.click('#events-all');
  await expectIds(strip(page), THIS_WEEK);
});

test('a date with no events says so and keeps the date filter usable', async ({ page }) => {
  await open(page, { events: [event('a', 3, [], 'unknown')] });
  await page.click('#events-all');
  await page.selectOption('#when', 'today');
  await expect(page.locator('#events-list li.event')).toHaveCount(0);
  await expect(page.locator('#when')).toBeVisible();
  await expect(page.locator('#events-list').getByText('Sem eventos nesta data.')).toBeVisible();
  await page.selectOption('#when', '');
  await expectIds(listed(page), ['a']);
});

test('the unconfirmed count follows the date-filtered full list', async ({ page }) => {
  await open(page);
  await pick(page, '[data-age=toddler]', '#indoor');
  await page.click('#events-all');
  await expectIds(listed(page), ['ok', 'later']);
  await expect(page.locator('#events-unconfirmed')).toContainText(/\b3\b/);
  await page.selectOption('#when', 'tomorrow');
  await expect(page.locator('#events-unconfirmed')).toContainText(/\b1\b/);
  await page.selectOption('#when', 'today');
  await expect(page.locator('#events-unconfirmed')).toBeHidden();
});

// ------------------------------------------------------------------ which filters reach which section
test('search filters both sections, and closing it clears the term', async ({ page }) => {
  await open(page);
  const toggle = page.locator('#search-toggle');
  await expect(page.locator('#q')).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#q')).toBeFocused();
  await page.fill('#q', 'Alfa'); // a place name and an event venue
  await expect(page.locator('#list li.card h3')).toHaveText(['Alfa']);
  await expectIds(strip(page), ['ok']);
  await toggle.click();
  await expect(page.locator('#q')).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeFocused();
  await expect(page.locator('#q')).toHaveValue('');
  await expect(page.locator('#list li.card')).toHaveCount(5);
  await expectIds(strip(page), THIS_WEEK);
});

test('saved filters both sections and unsaving there keeps focus', async ({ page }) => {
  await open(page);
  await page.click('#list .heart[data-fav=p-b]');
  await page.click('#events-strip .heart[data-fav=nothing]');
  const favs = page.locator('#favs');
  await favs.click();
  await expect(favs).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#list li.card h3')).toHaveText(['Bravo']);
  await expectIds(strip(page), ['nothing']);
  await page.locator('#events-strip .heart[data-fav=nothing]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#events')).toBeHidden();
  expect(await page.evaluate(() => document.activeElement.tagName)).not.toBe('BODY');
  await favs.click();
  await expect(favs).toHaveAttribute('aria-pressed', 'false');
  await expectIds(strip(page), THIS_WEEK);
});

test('type, amenities and near me never hide events', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 38.7, longitude: -9.15 });
  await open(page, { amenities: { 'p-b': { parking: { value: 'free', checked: '2026-12-15', url: 'https://example.org/a' } } } });
  await openPanel(page);
  await page.selectOption('#kind', 'library');
  await openAmenities(page);
  await page.click('[data-amenity=parking]');
  await page.click('#near');
  await expect(page.locator('#near')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#list li.card h3')).toHaveText(['Bravo']);
  await expectIds(strip(page), THIS_WEEK);
  await expect(page.locator('#events-unconfirmed')).toBeHidden();
  await expect(page.locator('#summary')).toContainText(/perto/i);
});

// ------------------------------------------------------------------ zero places, banners, layout
for (const lang of LANGS) {
  test(`zero places with an age offers all ages and keeps the other filters (${lang})`, async ({ page }) => {
    await open(page, { lang });
    await pick(page, '#indoor', '[data-age=toddler]');
    await page.selectOption('#muni', 'Lisboa');
    const empty = page.locator('#list li.empty');
    await expect(empty.locator('#clear')).toBeVisible();
    await expect(empty).toContainText(/\b1\b/); // the library, hidden because its age is unconfirmed
    await empty.locator('#any-age').click();
    await expect(page.locator('#list li.card h3')).toHaveText(['Bravo']);
    await expect(page.locator('[data-age=toddler]')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#indoor')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#muni')).toHaveValue('Lisboa');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ages') ?? '[]'))).toEqual([]);
    expect(await page.evaluate(() => document.activeElement.tagName)).not.toBe('BODY');
  });
}

test('without an age, zero places offers no "all ages" button', async ({ page }) => {
  await open(page);
  await openSearch(page);
  await page.fill('#q', 'zzzz');
  await expect(page.locator('#list li.empty #clear')).toBeVisible();
  await expect(page.locator('#any-age')).toHaveCount(0);
});

test('the rain banner hides once used, and returns when the filter is off', async ({ page }) => {
  await open(page, { forecast: { precipitaProb: '80' } });
  await page.click('#rain-btn');
  await expect(page.locator('#rain')).toBeHidden();
  await openPanel(page);
  await expect(page.locator('#indoor')).toHaveAttribute('aria-pressed', 'true');
  await page.click('#indoor');
  await expect(page.locator('#rain')).toBeVisible();
});

test('the heat banner sets shade and hides once used', async ({ page }) => {
  await open(page, { forecast: { tMax: '31' }, amenities: { 'p-a': { shade: { value: 'partial', checked: '2026-12-15', url: 'https://example.org/a' } } } });
  await page.click('#heat-btn');
  await expect(page.locator('#rain')).toBeHidden();
  await expect(page.locator('[data-amenity=shade]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#list li.card h3')).toHaveText(['Alfa']);
});

test('the version is in the footer', async ({ page }) => {
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  await open(page);
  await expect(page.locator('footer .version')).toHaveText('v' + version);
  await expect(page.locator('.top')).not.toContainText('v' + version);
});

for (const lang of LANGS) {
  test(`with filters closed and no banner the first event starts above 260 px (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 839 });
    await open(page, { lang });
    await expect(page.locator('#rain')).toBeHidden();
    await expect(page.locator('#partial')).toBeHidden();
    await expect(page.locator('#filters-panel')).toBeHidden();
    await page.evaluate(() => document.fonts.ready);
    const first = await page.locator('#events-strip li.event').first().boundingBox();
    expect(first.y).toBeLessThan(260);
    const places = await page.locator('#list').boundingBox();
    expect(first.y).toBeLessThan(places.y);
  });
}

for (const width of [320, 360, 412]) for (const lang of LANGS) {
  test(`no horizontal page scroll and 44 px targets at ${width} px (${lang})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 839 });
    await open(page, { lang });
    const noScroll = async (when) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), when).toBeLessThanOrEqual(0);
    const big = async (...selectors) => {
      for (const selector of selectors) {
        for (const el of await page.locator(selector).all()) {
          const box = await el.boundingBox();
          expect(box, selector).not.toBeNull();
          expect(Math.round(box.height), `${selector} height`).toBeGreaterThanOrEqual(44);
          expect(Math.round(box.width), `${selector} width`).toBeGreaterThanOrEqual(44);
        }
      }
    };
    await noScroll('on load');
    await big('#search-toggle', '#favs', '#theme', '#lang', '#filters-toggle', '[data-open-filter]', '#events-all', '#toggle-map');
    await openSearch(page);
    await noScroll('search open');
    await openPanel(page);
    await noScroll('panel open');
    await big('#indoor', '#outdoor', '[data-age]', '#muni', '#kind', '#near', '#filters-reset', '#filters-done');
    await page.click('#indoor');
    await page.click('[data-age=toddler]');
    await big('#show-unconfirmed', '#any-age');
    await page.click('#show-unconfirmed');
    await noScroll('unconfirmed revealed');
    await page.click('#events-all');
    await noScroll('all events');
  });
}

test('the events strip can be reached and scrolled with the keyboard', async ({ page }) => {
  await open(page);
  await page.locator('#filters-toggle').focus();
  let inside = false;
  for (let i = 0; i < 12 && !inside; i++) {
    await page.keyboard.press('Tab');
    inside = await page.evaluate(() => !!document.activeElement.closest('#events-strip'));
  }
  expect(inside).toBe(true);
  await page.locator('#events-strip').focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => page.locator('#events-strip').evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
});

// ------------------------------------------------------------------ review findings (S3)
test('the week and "tomorrow" count calendar days across the clock change', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-03-27T23:30:00Z')); // 23:30 in Lisbon, clocks go forward that night
  const on = (date) => event(date, 0, [], 'unknown', { dates: [date], start: date, end: date });
  await open(page, { events: ['2027-03-26', '2027-03-27', '2027-03-28', '2027-04-02', '2027-04-03'].map(on) });
  await expectIds(strip(page), ['2027-03-27', '2027-03-28', '2027-04-02']);
  await page.click('#events-all');
  await page.selectOption('#when', 'tomorrow');
  await expectIds(listed(page), ['2027-03-28']);
});

test('the date filter stays reachable when every event is unconfirmed', async ({ page }) => {
  await open(page, { events: [event('a', 0, [], 'unknown')] });
  await pick(page, '#indoor');
  await expect(page.locator('#events-all')).toHaveText('Ver todos'); // no count: nothing is confirmed
  await page.click('#events-all');
  await expect(page.locator('#when')).toBeVisible();
  await expect(shown(page)).toHaveCount(0);
  await page.click('#show-unconfirmed');
  await expect(revealed(page)).toHaveCount(1);
});

for (const bad of ['{}', '"toddler"', 'null', '[1,"nope","toddler"]', '{broken']) {
  test(`unexpected saved ages do not stop the page: ${bad}`, async ({ page }) => {
    await page.addInitScript((v) => localStorage.setItem('ages', v), bad);
    await open(page);
    expect(await count(page)).toBe(bad.startsWith('[') ? 2 : 5);
    await expect(page.locator('#summary')).toContainText(bad.startsWith('[') ? '1–3 anos' : 'todas as idades');
  });
}

test('a retry for events cannot break places already loaded', async ({ page }) => {
  const fail = { events: true };
  await open(page, { fail });
  Object.assign(fail, { events: false, places: true });
  await page.click('#retry');
  await expectIds(strip(page), THIS_WEEK);
  await expect(page.locator('#status')).toContainText('5 resultados');
  await expect(page.locator('#list li.card')).toHaveCount(5);
});

test('a slow retry does not take focus from where the user went', async ({ page }) => {
  const fail = { events: true };
  await open(page, { fail });
  let release;
  const gate = new Promise((done) => { release = done; });
  await page.route('**/data/events.json', async (r) => { await gate; await r.fulfill({ json: EVENTS }); });
  await page.click('#retry');
  await openSearch(page);
  release();
  await expectIds(strip(page), THIS_WEEK);
  await expect(page.locator('#q')).toBeFocused();
});

test('a late location is ignored after clearing, and keeps focus on the card in use', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (ok) => { window.locate = () => ok({ coords: { latitude: 38.7, longitude: -9.15 } }); };
  });
  await open(page);
  await pick(page, '#near');
  await page.click('#filters-reset');
  await page.evaluate(() => window.locate());
  await expect(page.locator('#near')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#list')).not.toContainText(' km');

  await page.click('#near');
  await page.locator('#list .heart[data-fav=p-c]').focus();
  await page.evaluate(() => window.locate());
  await expect(page.locator('#near')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#list .heart[data-fav=p-c]')).toBeFocused();
});

test('the result count is not announced again when it has not changed', async ({ page }) => {
  await open(page);
  await openSearch(page);
  await page.fill('#q', 'zz');
  await expect(page.locator('#status')).toHaveText('0 resultados');
  await page.evaluate(() => { window.writes = 0; new MutationObserver((m) => { window.writes += m.length; }).observe(document.querySelector('#status'), { childList: true, characterData: true, subtree: true }); });
  await page.fill('#q', 'zzz');
  await page.fill('#q', 'zzzz');
  expect(await page.evaluate(() => window.writes)).toBe(0);
});

test('the full list is titled as upcoming, and a search hides the no-events line', async ({ page }) => {
  await open(page);
  await page.click('#events-all');
  await expect(page.locator('#events-title')).toHaveText('Próximos eventos');
  await page.click('#events-all');
  await expect(page.locator('#events-title')).toHaveText('Esta semana');
  await openPanel(page);
  await page.selectOption('#muni', 'Cascais');
  await expect(page.locator('#events-note')).toBeVisible();
  await openSearch(page);
  await page.fill('#q', 'Charlie');
  await expect(page.locator('#events')).toBeHidden();
});

// A location answer and an events answer that the test releases by hand.
const lateLocation = (page) => page.addInitScript(() => {
  navigator.geolocation.getCurrentPosition = (ok) => { window.locate = () => ok({ coords: { latitude: 38.7, longitude: -9.15 } }); };
});

test('two retry taps send one request', async ({ page }) => {
  await open(page, { fail: { events: true } });
  let release, calls = 0;
  const gate = new Promise((done) => { release = done; });
  await page.route('**/data/events.json', async (r) => { calls++; await gate; await r.fulfill({ json: EVENTS }); });
  await page.click('#retry');
  await page.click('#retry');
  release();
  await expectIds(strip(page), THIS_WEEK);
  expect(calls).toBe(1);
  await expect(page.locator('#events-title')).toBeFocused(); // the focused button is gone
});

test('a slow retry leaves focus alone after the user clicks elsewhere', async ({ page }) => {
  await open(page, { fail: { events: true } });
  let release;
  const gate = new Promise((done) => { release = done; });
  await page.route('**/data/events.json', async (r) => { await gate; await r.fulfill({ json: EVENTS }); });
  await page.click('#retry');
  await page.locator('#list h3').first().click();
  release();
  await expectIds(strip(page), THIS_WEEK);
  await expect(page.locator('#events-title')).not.toBeFocused();
});

test('a late location keeps a note being written, with its cursor', async ({ page }) => {
  await lateLocation(page);
  await open(page);
  await pick(page, '#near');
  const host = page.locator('#list [data-community=p-c]');
  await host.locator('summary').click();
  await host.locator('textarea').fill('Boa sombra');
  await host.locator('textarea').evaluate((el) => el.setSelectionRange(3, 3));
  await page.evaluate(() => window.locate());
  await expect(page.locator('#near')).toHaveAttribute('aria-pressed', 'true');
  await expect(host.locator('textarea')).toBeFocused();
  await expect(host.locator('textarea')).toHaveValue('Boa sombra');
  expect(await host.locator('textarea').evaluate((el) => el.selectionStart)).toBe(3);
});

test('a late location keeps focus in the filter sentence', async ({ page }) => {
  await lateLocation(page);
  await open(page);
  await pick(page, '#near');
  await page.locator('[data-open-filter=age]').focus();
  await page.evaluate(() => window.locate());
  await expect(page.locator('#near')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-open-filter=age]')).toBeFocused();
});

import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { idAliases } from '../src/aliases.mjs';
import { licenceUrlFor, photoFor, validatePhotos } from '../src/photos.mjs';
import { thumbnail } from '../src/thumbnails.mjs';
import { openAmenities, openPanel, openSearch } from './fixtures/plan012.mjs';

const real = JSON.parse(readFileSync('data/photos.json', 'utf8'));

// Small valid document: one CC BY photo with a park and a playground, one public-domain photo without an author.
const fixture = () => ({
  schema: 1,
  photos: {
    p: { file: 'A.jpg', source: 'https://commons.wikimedia.org/wiki/File:A.jpg', author: 'Ana', licence: 'CC BY 4.0', licenceUrl: 'https://creativecommons.org/licenses/by/4.0/', taken: '2020', focus: [0.5, 0.5], reviewed: '2027-01-01' },
    q: { file: 'B.jpg', source: 'https://commons.wikimedia.org/wiki/File:B.jpg', licence: 'Public domain', licenceUrl: 'https://creativecommons.org/publicdomain/mark/1.0/', taken: null, focus: [0, 1], reviewed: '2027-01-01' },
  },
  places: { a: { photo: 'p' }, b: { photo: 'p', of: 'a' }, c: { photo: 'q' } },
});

test('the real photo data validates', () => {
  expect(validatePhotos(structuredClone(real))).toBeUndefined();
});

test('the fixture is valid and validatePhotos returns nothing', () => {
  expect(validatePhotos(fixture())).toBeUndefined();
});

test('emptying places is a valid rollback', () => {
  expect(() => validatePhotos({ ...fixture(), places: {} })).not.toThrow();
});

test('public domain may omit the author, CC0 must name one', () => {
  const d = fixture();
  d.photos.z = { ...d.photos.q, file: 'Z.jpg', source: 'https://commons.wikimedia.org/wiki/File:Z.jpg', licence: 'CC0 1.0', licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/' };
  d.photos.n = { ...d.photos.q, file: 'N.jpg', source: 'https://commons.wikimedia.org/wiki/File:N.jpg', author: null };
  d.places.z = { photo: 'z' };
  d.places.n = { photo: 'n' };
  expect(() => validatePhotos(d)).toThrow(/author/);
  d.photos.z.author = 'Ana';
  expect(() => validatePhotos(d)).not.toThrow();
});

test('photoFor returns a park without "of", using the real data', () => {
  const id = Object.keys(real.places).find((k) => !Object.hasOwn(real.places[k], 'of'));
  test.skip(!id, 'no park entries in the data yet');
  const entry = real.places[id];
  const photo = real.photos[entry.photo];
  expect(photoFor(id)).toEqual({
    src: `img/photos/${entry.photo}.webp`,
    of: null,
    author: photo.author ?? null,
    licence: photo.licence,
    licenceUrl: photo.licenceUrl,
    source: photo.source,
    taken: photo.taken,
  });
});

test('photoFor returns the park for a playground with "of"', () => {
  const id = Object.keys(real.places).find((k) => Object.hasOwn(real.places[k], 'of'));
  test.skip(!id, 'no playground uses "of" yet');
  const { of } = real.places[id];
  expect(real.places[of].photo).toBe(real.places[id].photo);
  const got = photoFor(id);
  expect(got.of).toBe(of);
  expect(got.src).toBe(photoFor(of).src);
  expect(got.src.startsWith('img/photos/')).toBe(true);
});

test('photoFor returns null for unknown IDs, including prototype names', () => {
  for (const id of ['nope', 'constructor', '__proto__', 'toString', '', undefined, null]) {
    expect(photoFor(id), String(id)).toBeNull();
  }
});

const accepted = {
  'CC BY 1.0': 'https://creativecommons.org/licenses/by/1.0/',
  'CC BY-SA 2.0': 'https://creativecommons.org/licenses/by-sa/2.0/',
  'CC BY 2.5 nl': 'https://creativecommons.org/licenses/by/2.5/nl/',
  'CC BY-SA 3.0': 'https://creativecommons.org/licenses/by-sa/3.0/',
  'CC BY-SA 3.0 de': 'https://creativecommons.org/licenses/by-sa/3.0/de/',
  'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/',
  'CC BY-SA 4.0': 'https://creativecommons.org/licenses/by-sa/4.0/',
  'CC0 1.0': 'https://creativecommons.org/publicdomain/zero/1.0/',
  'Public domain': 'https://creativecommons.org/publicdomain/mark/1.0/',
};
for (const [licence, url] of Object.entries(accepted)) {
  test(`licenceUrlFor accepts ${licence}`, () => {
    expect(licenceUrlFor(licence)).toBe(url);
  });
}

for (const licence of ['CC BY-NC 4.0', 'CC BY-ND 3.0', 'CC BY-NC-SA 3.0', 'GFDL 1.3', 'No restrictions',
  'CC BY 4.0 de', 'CC BY 5.0', 'CC BY 3.0 DE', 'CC BY 3.0 deu', 'cc by 3.0', 'CC0', 'CC BY 4.0 ', '', null, undefined]) {
  test(`licenceUrlFor rejects ${JSON.stringify(licence)}`, () => {
    expect(licenceUrlFor(licence)).toBeNull();
  });
}

// Each row breaks one rule of the fixture. The message must name that rule.
const broken = [
  ['schema 2', (d) => { d.schema = 2; }, /schema must be 1/],
  ['unknown top-level key', (d) => { d.extra = {}; }, /unknown top-level key "extra"/],
  ['missing places', (d) => { delete d.places; }, /"places" must be an object/],
  ['photos is an array', (d) => { d.photos = []; }, /"photos" must be an object/],
  ['places is null', (d) => { d.places = null; }, /"places" must be an object/],
  ['photo ID with a capital', (d) => { d.photos.P = d.photos.p; delete d.photos.p; d.places.a.photo = 'P'; d.places.b.photo = 'P'; }, /photo ID "P"/],
  ['photo ID with a space', (d) => { d.photos['p x'] = d.photos.p; delete d.photos.p; d.places.a.photo = 'p x'; d.places.b.photo = 'p x'; }, /photo ID "p x"/],
  ['photo that is not an object', (d) => { d.photos.p = 'x'; }, /must be an object/],
  ['unknown photo key', (d) => { d.photos.p.extra = 1; }, /unknown key "extra"/],
  ['missing file', (d) => { delete d.photos.p.file; }, /missing key "file"/],
  ['missing focus', (d) => { delete d.photos.p.focus; }, /missing key "focus"/],
  ['missing author on CC BY', (d) => { delete d.photos.p.author; }, /missing key "author"/],
  ['null author on CC BY', (d) => { d.photos.p.author = null; }, /author is required/],
  ['blank author', (d) => { d.photos.p.author = ' '; }, /author must be a name/],
  ['numeric author on public domain', (d) => { d.photos.q.author = 7; }, /author must be a name/],
  ['NC licence', (d) => { d.photos.p.licence = 'CC BY-NC 4.0'; d.photos.p.licenceUrl = 'https://creativecommons.org/licenses/by-nc/4.0/'; }, /licence "CC BY-NC 4.0" is not accepted/],
  ['GFDL licence', (d) => { d.photos.p.licence = 'GFDL 1.3'; }, /not accepted/],
  ['No restrictions licence', (d) => { d.photos.p.licence = 'No restrictions'; }, /not accepted/],
  ['null licence', (d) => { d.photos.p.licence = null; }, /not accepted/],
  ['country code on CC BY 4.0', (d) => { d.photos.p.licence = 'CC BY 4.0 de'; }, /not accepted/],
  ['licence URL that does not match', (d) => { d.photos.p.licenceUrl = 'https://creativecommons.org/licenses/by-sa/4.0/'; }, /licenceUrl must be https:\/\/creativecommons.org\/licenses\/by\/4.0\//],
  ['source not on Commons', (d) => { d.photos.p.source = 'https://example.com/A.jpg'; }, /source must start with/],
  ['source with no file name', (d) => { d.photos.p.source = 'https://commons.wikimedia.org/wiki/File:'; }, /source must start with/],
  ['source of another file', (d) => { d.photos.p.source = 'https://commons.wikimedia.org/wiki/File:B.jpg'; }, /source must link to the page of "A.jpg"/],
  ['source with a broken escape', (d) => { d.photos.p.source = 'https://commons.wikimedia.org/wiki/File:%E0%A4%A.jpg'; }, /source must link to the page/],
  ['taken without a year', (d) => { d.photos.p.taken = 'summer 2009'; }, /taken must be null or start with a year/],
  ['taken as a number', (d) => { d.photos.p.taken = 2009; }, /taken must be null or start with a year/],
  ['focus above 1', (d) => { d.photos.p.focus = [1.2, 0.5]; }, /focus must be two numbers/],
  ['focus with one number', (d) => { d.photos.p.focus = [0.5]; }, /focus must be two numbers/],
  ['focus with NaN', (d) => { d.photos.p.focus = [NaN, 0.5]; }, /focus must be two numbers/],
  ['reviewed without dashes', (d) => { d.photos.p.reviewed = '20270101'; }, /reviewed must be a date/],
  ['reviewed impossible date', (d) => { d.photos.p.reviewed = '2027-02-30'; }, /reviewed must be a date/],
  ['place with unknown key', (d) => { d.places.a.note = 'x'; }, /unknown key "note"/],
  ['place naming a missing photo', (d) => { d.places.a.photo = 'nope'; }, /existing photo/],
  ['place naming constructor as photo', (d) => { d.places.a.photo = 'constructor'; }, /existing photo/],
  ['of naming an unknown place', (d) => { d.places.b.of = 'zz'; }, /"of" names unknown place "zz"/],
  ['of naming constructor', (d) => { d.places.b.of = 'constructor'; }, /"of" names unknown place "constructor"/],
  ['of naming the place itself', (d) => { d.places.a.of = 'a'; }, /"of" must name another place/],
  ['of naming a place with another photo', (d) => { d.places.b.of = 'c'; }, /uses a different photo/],
  ['of naming a place that has its own of', (d) => { d.places.x = { photo: 'p', of: 'b' }; }, /must not have its own "of"/],
  ['photo no place uses', (d) => { d.photos.r = { ...d.photos.q, file: 'C.jpg', source: 'https://commons.wikimedia.org/wiki/File:C.jpg' }; }, /photo "r" is not used by any place/],
];

for (const [name, mutate, message] of broken) {
  test(`validatePhotos rejects ${name}`, () => {
    const d = fixture();
    mutate(d);
    expect(() => validatePhotos(d)).toThrow(message);
  });
}

const published = JSON.parse(readFileSync('public/data/places.json', 'utf8'));
const publishedById = new Map(published.map(place => [place.id, place]));
const photoFolder = 'public/img/photos';

test('photo mappings refer to known places and identify the pictured park', () => {
  for (const [id, entry] of Object.entries(real.places)) {
    expect(publishedById.has(id) || Object.hasOwn(idAliases, id), id).toBe(true);
    if (!entry.of) continue;
    const park = publishedById.get(idAliases[entry.of] ?? entry.of);
    expect(park?.kind, entry.of).toBe('park');
    expect(real.places[entry.of]?.photo, id).toBe(entry.photo);
  }
});

function webpDimensions(bytes) {
  const format = bytes.toString('ascii', 12, 16);
  switch (format) {
    case 'VP8 ': // Lossy frame header
      return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
    case 'VP8L': { // Lossless frame header
      const dimensions = bytes.readUInt32LE(21);
      return [(dimensions & 0x3fff) + 1, ((dimensions >>> 14) & 0x3fff) + 1];
    }
    case 'VP8X': // Extended canvas header
      return [bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1];
    default:
      throw new Error(`Unexpected WebP format: ${format}`);
  }
}

test('the local WebP files match the photo manifest and fit the asset budget', () => {
  const photoIds = Object.keys(real.photos);
  const files = photoIds.map(id => `${id}.webp`).sort();
  const used = [...new Set(Object.values(real.places).map(entry => entry.photo))].sort();
  if (Object.keys(real.places).length) expect(used).toEqual([...photoIds].sort());
  expect(readdirSync(photoFolder).sort()).toEqual([...files, 'LICENCE.md'].sort());

  const licences = readFileSync(`${photoFolder}/LICENCE.md`, 'utf8');
  const credited = [...licences.matchAll(/^\| ([a-z0-9-]+\.webp) \|/gm)].map(match => match[1]).sort();
  expect(credited).toEqual(files);

  let total = 0;
  for (const file of files) {
    const bytes = readFileSync(`${photoFolder}/${file}`);
    expect(bytes.length, file).toBeLessThanOrEqual(60_000);
    expect(bytes.toString('ascii', 0, 4), file).toBe('RIFF');
    expect(bytes.toString('ascii', 8, 12), file).toBe('WEBP');
    expect(webpDimensions(bytes), file).toEqual([640, 394]);
    total += bytes.length;
  }
  expect(total).toBeLessThanOrEqual(4_000_000);
});

const directPhotos = published.filter(place => Object.hasOwn(real.places, place.id) && !real.places[place.id].of);
const parkPhoto = published.find(place => {
  const parent = real.places[place.id]?.of;
  return place.kind === 'playground' && parent && publishedById.has(parent);
});
const cardFor = (page, place) => page.locator('#list .card').filter({
  has: page.locator(`[data-fav="${place.id}"]`),
});
const decodedSize = image => image.evaluate(async img => {
  await img.decode();
  return [img.naturalWidth, img.naturalHeight];
});

for (const width of [320, 360, 412]) {
  test(`reviewed photos and credits fit at ${width} px in both languages and themes`, async ({ page, context, baseURL }) => {
    const examples = [directPhotos[0], parkPhoto].filter(Boolean);
    test.skip(!examples.length, 'the manifest has no published photo examples');
    const sample = new Map(examples.map(place => [place.id, place]));
    if (parkPhoto) {
      const parent = real.places[parkPhoto.id].of;
      sample.set(parent, publishedById.get(parent));
    }
    const external = [];
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === new URL(baseURL).origin) return route.continue();
      external.push(url.href);
      return route.fulfill({ body: 'External destination' });
    });
    await page.route('**/data/places.json', route => route.fulfill({ json: [...sample.values()] }));
    await page.setViewportSize({ width, height: 839 });
    await page.goto('./');

    for (const english of [false, true]) {
      if (english) await page.locator('#lang').click();
      for (const theme of ['light', 'dark']) {
        await page.evaluate(mode => document.documentElement.dataset.theme = mode, theme);
        for (const place of examples) {
          const { of, photo: id } = real.places[place.id];
          const photo = real.photos[id];
          const card = cardFor(page, place);
          const figure = card.locator('.thumb');
          const image = figure.locator('img');
          const name = of ? publishedById.get(of).name : place.name;
          const label = of ? (english ? 'Photo of the park' : 'Foto do parque') : (english ? 'Photo' : 'Fotografia');
          const altPrefix = of ? label : (english ? 'Photo of' : 'Fotografia de');

          await expect(figure).toHaveAttribute('data-photo', of ? 'park' : 'place');
          await expect(figure.locator('figcaption')).toHaveText(label);
          await expect(image).toHaveAttribute('alt', `${altPrefix} ${name}`);
          await expect(image).toHaveAttribute('src', `img/photos/${id}.webp`);
          await expect(image).toHaveAttribute('loading', 'lazy');
          await image.scrollIntoViewIfNeeded();
          expect(await decodedSize(image)).toEqual([640, 394]);

          const credit = card.locator('.photo-credit');
          await expect(credit).toBeVisible();
          await expect(credit).toContainText(photo.file.replace(/\.[^.]+$/, ''));
          await expect(credit).toContainText(photo.author ?? (english ? 'unknown author' : 'autor desconhecido'));
          await expect(credit).toContainText(english ? 'cropped' : 'recortada');
          await expect(credit.getByRole('link', { name: photo.licence })).toHaveAttribute('href', photo.licenceUrl);
          await expect(credit.getByRole('link', { name: 'Wikimedia Commons' })).toHaveAttribute('href', photo.source);
          expect(await image.evaluate(img => img.width <= img.closest('.card').clientWidth)).toBe(true);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      }
    }
    expect(external).toEqual([]);

    if (width === 360) {
      const { photo: id } = real.places[examples[0].id];
      const photo = real.photos[id];
      const credit = cardFor(page, examples[0]).locator('.photo-credit');
      for (const [name, url] of [[photo.licence, photo.licenceUrl], ['Wikimedia Commons', photo.source]]) {
        const link = credit.getByRole('link', { name });
        await expect(link).toHaveAttribute('target', '_blank');
        await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
        const popup = page.waitForEvent('popup');
        await link.click();
        const opened = await popup;
        await expect(opened).toHaveURL(url);
        await opened.close();
      }
    }
  });
}

test('a playground keeps its illustration when the parent park is missing', async ({ page }) => {
  test.skip(!parkPhoto, 'no playground using a park photo');
  await page.route('**/data/places.json', route => route.fulfill({ json: [parkPhoto] }));
  await page.goto('./');
  const card = cardFor(page, parkPhoto);
  await expect(card.locator('.thumb img')).toHaveAttribute('src', `img/thumbs/${thumbnail(parkPhoto)}.webp`);
  await expect(card.locator('figcaption')).toHaveText('Ilustração');
  await expect(card.locator('.photo-credit')).toHaveCount(0);
});

test('a failed photo becomes a local illustration and loses its credit', async ({ page }) => {
  const place = directPhotos[0];
  test.skip(!place, 'the manifest has no published direct photo');
  const { photo } = real.places[place.id];
  await page.route('**/data/places.json', route => route.fulfill({ json: [place] }));
  await page.route(`**/img/photos/${photo}.webp`, route => route.fulfill({ status: 404 }));
  await page.goto('./');

  const card = cardFor(page, place);
  const figure = card.locator('.thumb');
  await card.scrollIntoViewIfNeeded();
  await expect(figure.locator('img')).toHaveAttribute('src', `img/thumbs/${thumbnail(place)}.webp`);
  await expect(figure).not.toHaveAttribute('data-photo');
  await expect(figure.locator('img')).toHaveAttribute('alt', '');
  expect(await decodedSize(figure.locator('img'))).toEqual([640, 394]);
  await expect(card.locator('.photo-credit')).toHaveCount(0);
  await expect(figure.locator('figcaption')).toHaveText('Ilustração');
  await page.locator('#lang').click();
  await expect(figure.locator('figcaption')).toHaveText('Illustration');
  await expect(card.locator('.photo-credit')).toHaveCount(0);
});

test('photo priority applies only to the default list and keeps order within each group', async ({ page, context }) => {
  const [first, second] = directPhotos;
  test.skip(!first, 'the manifest has no published direct photo');
  const fixture = (id, name, lat) => ({
    ...first, id, name: `Teste ${name}`, kind: 'park', setting: 'indoor', ages: ['toddler'],
    municipality: 'Lisboa', lat, lon: -9.15,
  });
  const a = fixture('photo-test-a', 'Alfa', 38.70);
  const b = fixture(first.id, 'Bravo', 38.73);
  const c = fixture('photo-test-c', 'Charlie', 38.72);
  const d = second ? fixture(second.id, 'Delta', 38.71) : null;
  const normal = [a, b, c, d].filter(Boolean);
  const withPhotosFirst = [b, d, a, c].filter(Boolean);
  const nearest = [a, d, c, b].filter(Boolean);
  const amenities = Object.fromEntries(normal.map(({ id }) => [id, {
    shade: { value: 'partial', checked: '2026-12-15', url: 'https://example.org/a' },
  }]));

  await page.route('**/data/osm/index.json', (r) => r.fulfill({ json: { districts: {} } })); // no places elsewhere in this fixture
  // Deliberately reverse input order and give each card the same kind and amenities.
  await page.route('**/data/places.json', route => route.fulfill({ json: [...normal].reverse() }));
  await page.route('**/data/events.json', route => route.fulfill({ json: [] }));
  await page.route('**/pequenos-passos/', async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace(/(<script[^>]+id="community"[^>]*>).*?<\/script>/s,
      `$1${JSON.stringify({ amenities, comments: {} })}</script>`);
    await route.fulfill({ response, body });
  });
  await page.addInitScript(ids => localStorage.setItem('favs', JSON.stringify(ids)), normal.map(place => place.id));
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: a.lat, longitude: a.lon });
  await page.goto('./');

  const headings = page.locator('#list .card h3');
  const expectOrder = places => expect(headings).toHaveText(places.map(place => place.name));
  await expectOrder(withPhotosFirst);

  await openSearch(page);
  await page.locator('#q').fill('Teste');
  await expectOrder(normal);
  await page.locator('#q').fill('');
  await expectOrder(withPhotosFirst);

  await openPanel(page);
  for (const [selector, value] of [['#kind', 'park'], ['#muni', 'Lisboa']]) {
    await page.locator(selector).selectOption(value);
    await expectOrder(normal);
    await page.locator(selector).selectOption('');
    await expectOrder(withPhotosFirst);
  }
  await openAmenities(page);
  for (const selector of ['#indoor', '[data-age=toddler]', '[data-amenity=shade]', '#favs']) {
    await page.locator(selector).click();
    await expectOrder(normal);
    await page.locator(selector).click();
    await expectOrder(withPhotosFirst);
  }

  await page.locator('#near').click();
  await expect(page.locator('#near')).toHaveAttribute('aria-pressed', 'true');
  await expectOrder(nearest);
});

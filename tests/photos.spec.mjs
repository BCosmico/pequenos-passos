import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { licenceUrlFor, photoFor, validatePhotos } from '../src/photos.mjs';

// Read at run time: the sample entries will be replaced by reviewed data.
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

test('authorless public domain and CC0 photos are accepted', () => {
  const d = fixture();
  d.photos.z = { ...d.photos.q, file: 'Z.jpg', source: 'https://commons.wikimedia.org/wiki/File:Z.jpg', licence: 'CC0 1.0', licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/' };
  d.photos.n = { ...d.photos.q, file: 'N.jpg', source: 'https://commons.wikimedia.org/wiki/File:N.jpg', author: null };
  d.places.z = { photo: 'z' };
  d.places.n = { photo: 'n' };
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

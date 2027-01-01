// Reviewed card photos (plan 013). Entries live in data/photos.json and are checked when this module loads.
import * as data from '../data/photos.json' with { type: 'json' };

// Vite keeps only the named keys it reads, so the rest of the file stays out of the bundle. Node reads `default`.
const schema = import.meta.env ? data.schema : data.default.schema;
const photos = import.meta.env ? data.photos : data.default.photos;
const places = import.meta.env ? data.places : data.default.places;

const DOCUMENT_KEYS = ['schema', 'photos', 'places'];
const PHOTO_KEYS = ['file', 'source', 'author', 'licence', 'licenceUrl', 'taken', 'focus', 'reviewed'];
const ID = /^[a-z0-9-]+$/;
const COMMONS = 'https://commons.wikimedia.org/wiki/File:';
const CC = /^CC (BY|BY-SA) (1\.0|2\.0|2\.5|3\.0|4\.0)(?: ([a-z]{2}))?$/;
// Only these may omit the author (or give null), because no person is owed credit.
const ANONYMOUS_OK = new Set(['Public domain', 'CC0 1.0']);

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) &&
  (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);

// Commons page URL -> file name. A malformed escape gives null, which never matches.
function fileName(source) {
  try { return decodeURIComponent(source.slice(COMMONS.length)).replaceAll('_', ' '); } catch { return null; }
}

function isDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

// Deed URL for an accepted licence, or null. NC, ND, GFDL and "No restrictions" are refused.
export function licenceUrlFor(licence) {
  if (licence === 'Public domain') return 'https://creativecommons.org/publicdomain/mark/1.0/';
  if (licence === 'CC0 1.0') return 'https://creativecommons.org/publicdomain/zero/1.0/';
  const m = typeof licence === 'string' ? CC.exec(licence) : null;
  if (!m) return null;
  const [, type, version, country] = m;
  // Ported CC 4.0 licences do not exist, so a country code is refused there.
  if (country && version === '4.0') return null;
  return `https://creativecommons.org/licenses/${type.toLowerCase()}/${version}/${country ? country + '/' : ''}`;
}

// Throws an Error naming the first broken rule. Returns nothing.
export function validatePhotos(doc) {
  if (!isObject(doc)) throw new Error('photos: document must be an object');
  for (const k of Object.keys(doc)) {
    if (!DOCUMENT_KEYS.includes(k)) throw new Error(`photos: unknown top-level key "${k}"`);
  }
  const { schema, photos, places } = doc;
  if (schema !== 1) throw new Error(`photos: schema must be 1, got ${JSON.stringify(schema)}`);
  if (!isObject(photos)) throw new Error('photos: "photos" must be an object');
  if (!isObject(places)) throw new Error('photos: "places" must be an object');

  for (const [id, p] of Object.entries(photos)) checkPhoto(id, p);

  for (const [id, place] of Object.entries(places)) {
    const where = `place "${id}"`;
    if (!isObject(place)) throw new Error(`${where}: must be an object`);
    for (const k of Object.keys(place)) {
      if (k !== 'photo' && k !== 'of') throw new Error(`${where}: unknown key "${k}"`);
    }
    if (typeof place.photo !== 'string' || !Object.hasOwn(photos, place.photo)) {
      throw new Error(`${where}: photo must name an existing photo`);
    }
  }

  const used = new Set();
  for (const [id, place] of Object.entries(places)) {
    const where = `place "${id}"`;
    used.add(place.photo);
    if (!Object.hasOwn(place, 'of')) continue;
    const parent = place.of;
    if (typeof parent !== 'string' || parent === id) throw new Error(`${where}: "of" must name another place`);
    if (!Object.hasOwn(places, parent)) throw new Error(`${where}: "of" names unknown place "${parent}"`);
    if (places[parent].photo !== place.photo) throw new Error(`${where}: "of" place "${parent}" uses a different photo`);
    if (Object.hasOwn(places[parent], 'of')) throw new Error(`${where}: "of" place "${parent}" must not have its own "of"`);
  }

  // Emptying "places" is the documented rollback, so unused photos are allowed then.
  if (used.size) for (const id of Object.keys(photos)) {
    if (!used.has(id)) throw new Error(`photo "${id}" is not used by any place`);
  }
}

function checkPhoto(id, p) {
  if (!ID.test(id)) throw new Error(`photo ID "${id}" must match ${ID}`);
  const where = `photo "${id}"`;
  if (!isObject(p)) throw new Error(`${where}: must be an object`);
  for (const k of Object.keys(p)) {
    if (!PHOTO_KEYS.includes(k)) throw new Error(`${where}: unknown key "${k}"`);
  }
  const anonymousOk = ANONYMOUS_OK.has(p.licence);
  for (const k of PHOTO_KEYS) {
    if (!Object.hasOwn(p, k) && !(k === 'author' && anonymousOk)) throw new Error(`${where}: missing key "${k}"`);
  }

  const url = licenceUrlFor(p.licence);
  if (!url) throw new Error(`${where}: licence ${JSON.stringify(p.licence)} is not accepted`);
  if (p.licenceUrl !== url) throw new Error(`${where}: licenceUrl must be ${url}`);

  if (p.author === undefined || p.author === null) {
    if (!anonymousOk) throw new Error(`${where}: author is required for ${p.licence}`);
  } else if (typeof p.author !== 'string' || p.author.trim() === '') {
    throw new Error(`${where}: author must be a name`);
  }
  if (typeof p.file !== 'string' || p.file.trim() === '') throw new Error(`${where}: file must be a name`);
  if (typeof p.source !== 'string' || !p.source.startsWith(COMMONS) || p.source.length === COMMONS.length) {
    throw new Error(`${where}: source must start with ${COMMONS}`);
  }
  if (fileName(p.source) !== p.file) throw new Error(`${where}: source must link to the page of "${p.file}"`);
  if (p.taken !== null && !(typeof p.taken === 'string' && /^\d{4}/.test(p.taken))) {
    throw new Error(`${where}: taken must be null or start with a year`);
  }
  if (!Array.isArray(p.focus) || p.focus.length !== 2 ||
      !p.focus.every((n) => typeof n === 'number' && n >= 0 && n <= 1)) {
    throw new Error(`${where}: focus must be two numbers from 0 to 1`);
  }
  if (!isDate(p.reviewed)) throw new Error(`${where}: reviewed must be a date as YYYY-MM-DD`);
}

validatePhotos({ schema, photos, places });

// Card photo for a place, or null. Object.hasOwn keeps "constructor" and "__proto__" from matching.
export function photoFor(placeId) {
  if (typeof placeId !== 'string' || !Object.hasOwn(places, placeId)) return null;
  const place = places[placeId];
  const p = photos[place.photo];
  return {
    src: `img/photos/${place.photo}.webp`,
    of: place.of ?? null,
    author: p.author ?? null,
    licence: p.licence,
    licenceUrl: p.licenceUrl,
    source: p.source,
    taken: p.taken,
  };
}

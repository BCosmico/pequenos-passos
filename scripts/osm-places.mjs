// Plan 019: places outside Lisboa, Cascais, Oeiras and Amadora, screened automatically from OpenStreetMap (ODbL).
// Pure functions. Network and files are in scripts/import-osm.mjs.

// These four keep their council and reviewed catalogue rows (data/places.json).
export const COVERED = Object.freeze(['Lisboa', 'Cascais', 'Oeiras', 'Amadora']);
export const KINDS = Object.freeze(['playground', 'park', 'library', 'museum', 'ludoteca', 'animals']);
const NO_ACCESS = new Set(['private', 'customers', 'no', 'permit', 'members', 'residents']);
const SCHOOL_NAME = /\b(escola(r)?|jardim de inf[aâ]ncia|creche|col[eé]gio|externato|infant[aá]rio|e\.?b\.? ?[1-3])\b/i;
const PARK_NAME = /^(jardim|jardins|parque|tapada|mata|bosque|pinhal)\b/i;
const NOT_PARK = /^parque infantil|jardim de inf[aâ]ncia|estacionamento|industrial|empresarial|campismo|caravan|e[oó]lico|solar|tecnol[oó]gico|neg[oó]cios/i;
const GONE_NAME = /encerrad|desativad|desactivad|demolid|abandonad/i;

export const norm = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const slug = (district) => norm(district).replaceAll(' ', '-');
const round5 = (n) => Math.round(n * 1e5) / 1e5;

export function kindOf(tags = {}) {
  if (tags.amenity === 'toy_library' || /\bludoteca\b/i.test(tags.name ?? '') && tags.amenity) return 'ludoteca';
  if (tags.leisure === 'playground') return 'playground';
  if (tags.amenity === 'library') return 'library';
  if (tags.tourism === 'museum') return 'museum';
  if (tags.tourism === 'zoo' || tags.tourism === 'aquarium') return 'animals';
  if (tags.leisure === 'park' || tags.leisure === 'garden') return 'park';
  return null;
}

// null when the object may be listed, otherwise why not.
export function screen(tags = {}) {
  const kind = kindOf(tags), name = tags.name?.trim();
  if (!kind) return 'other-kind';
  if (!name) return 'no-name';
  if (NO_ACCESS.has(tags.access)) return 'no-public-access';
  if (tags.disused === 'yes' || tags.abandoned === 'yes' || tags.end_date || /^(closed|off)$/i.test(tags.opening_hours ?? '')
    || GONE_NAME.test(name)) return 'closed';
  if (['playground', 'park', 'library'].includes(kind) && SCHOOL_NAME.test(name) && !/^museu|municipal/i.test(name)) return 'school';
  if (kind === 'park' && (!PARK_NAME.test(name) || NOT_PARK.test(name))) return 'not-a-park';
  if (kind === 'park' && ['private', 'residential'].includes(tags['garden:type'])) return 'no-public-access';
  return null;
}

// Nothing is guessed: a museum is indoor only when OpenStreetMap maps it as a building.
export function settingOf(kind, tags) {
  if (kind === 'playground' || kind === 'park') return 'outdoor';
  if (kind === 'library' || kind === 'ludoteca') return 'indoor';
  if (kind === 'museum' && (tags.indoor === 'yes' || (tags.building && tags.building !== 'no'))) return 'indoor';
  return 'unknown';
}

// Boundary segments of an Overpass `out geom` way or relation. Even-odd ray casting over all of them handles
// holes and multi-part areas without stitching the rings.
export function shape(element) {
  const lines = element.type === 'way' ? [element.geometry] : (element.members ?? []).filter((m) => m.type === 'way').map((m) => m.geometry);
  const segments = [];
  let minLat = 90, minLon = 180, maxLat = -90, maxLon = -180;
  for (const line of lines) {
    for (let i = 0; i < (line?.length ?? 0); i++) {
      const p = line[i];
      if (!p) continue;
      minLat = Math.min(minLat, p.lat); maxLat = Math.max(maxLat, p.lat); minLon = Math.min(minLon, p.lon); maxLon = Math.max(maxLon, p.lon);
      const q = line[i + 1];
      if (q) segments.push([p.lat, p.lon, q.lat, q.lon]);
    }
  }
  return { segments, minLat, minLon, maxLat, maxLon };
}

export function inside(s, lat, lon) {
  if (lat < s.minLat || lat > s.maxLat || lon < s.minLon || lon > s.maxLon) return false;
  let odd = false;
  for (const [aLat, aLon, bLat, bLon] of s.segments) {
    if ((aLat > lat) !== (bLat > lat) && lon < aLon + ((lat - aLat) / (bLat - aLat)) * (bLon - aLon)) odd = !odd;
  }
  return odd;
}

// Match OpenStreetMap municipality relations to data/areas.json. Island duplicates ("Lagoa") are told apart by position.
export function municipalityShapes(elements, areas) {
  const byName = new Map(areas.map((a) => [norm(a.name), a]));
  const out = [];
  for (const e of elements) {
    const s = shape(e);
    const region = s.minLon < -24 ? 'acores' : s.minLat < 34 ? 'madeira' : null;
    const name = norm(e.tags?.name ?? '');
    const area = (region && byName.get(`${name} ${region}`)) || byName.get(name);
    // A mainland name must not match a relation across the border.
    if (!area || (region && slug(area.district) !== region) || (!region && ['acores', 'madeira'].includes(slug(area.district)))) continue;
    out.push({ area, shape: s });
  }
  return out;
}

const position = (e) => (e.center ? [e.center.lat, e.center.lon] : [e.lat, e.lon]);
const metres = (a, b) => Math.hypot((a.lat - b.lat) * 111_320, (a.lon - b.lon) * 111_320 * Math.cos(a.lat * Math.PI / 180));

export function buildRows({ elements, municipalities, schools }) {
  const dropped = {}, rows = [];
  const drop = (why) => { dropped[why] = (dropped[why] ?? 0) + 1; };
  const rank = { relation: 0, way: 1, node: 2 }; // the mapped area wins over a point for the same place
  for (const e of [...elements].sort((a, b) => rank[a.type] - rank[b.type] || a.id - b.id)) {
    const why = screen(e.tags);
    if (why) { drop(why); continue; }
    const [lat, lon] = position(e).map(round5);
    const area = municipalities.find((m) => inside(m.shape, lat, lon))?.area;
    if (!area) { drop('outside'); continue; }
    if (COVERED.includes(area.name)) { drop('covered-municipality'); continue; }
    const kind = kindOf(e.tags), name = e.tags.name.trim();
    if (['playground', 'park', 'library'].includes(kind) && schools.some((s) => inside(s, lat, lon))) { drop('school'); continue; }
    if (rows.some((r) => r.kind === kind && r.municipality === area.name && norm(r.name) === norm(name) && metres(r, { lat, lon }) <= 150)) { drop('duplicate'); continue; }
    const street = e.tags['addr:street'];
    rows.push({
      id: `osm-${slug(area.district)}-${e.type[0]}${e.id}`, name, kind, district: area.district, municipality: area.name,
      setting: settingOf(kind, e.tags), lat, lon, address: street ? [street, e.tags['addr:housenumber']].filter(Boolean).join(' ') : null,
    });
  }
  return { rows, dropped };
}

const HEADER = {
  licence: 'ODbL-1.0', licenceUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
  attribution: '© OpenStreetMap contributors', attributionUrl: 'https://www.openstreetmap.org/copyright',
  method: 'Screened automatically by name and tags, not reviewed or visited. See scripts/osm-places.mjs.',
};
export const FIELDS = Object.freeze(['id', 'name', 'kind', 'municipality', 'setting', 'lat', 'lon', 'address']);

// One file per district. A district that falls under half its previous rows keeps its previous file.
export function districtFiles(rows, previous, snapshot) {
  const files = {}, kept = [];
  const districts = new Map();
  for (const r of rows) districts.set(slug(r.district), [...(districts.get(slug(r.district)) ?? []), r]);
  for (const key of new Set([...districts.keys(), ...Object.keys(previous)])) {
    const next = districts.get(key) ?? [], old = previous[key];
    if (old && next.length < old.rows.length / 2) { files[key] = old; kept.push(key); continue; }
    next.sort((a, b) => a.municipality.localeCompare(b.municipality, 'pt') || a.name.localeCompare(b.name, 'pt') || a.id.localeCompare(b.id));
    files[key] = { ...HEADER, snapshot, district: next[0].district, fields: FIELDS, rows: next.map((r) => FIELDS.map((f) => r[f])) };
  }
  return { files, kept };
}

export function indexOf(files) {
  const districts = {};
  for (const key of Object.keys(files).sort()) {
    const f = files[key], at = (name) => f.fields.indexOf(name);
    const municipalities = {};
    for (const r of f.rows) municipalities[r[at('municipality')]] = (municipalities[r[at('municipality')]] ?? 0) + 1;
    const lats = f.rows.map((r) => r[at('lat')]), lons = f.rows.map((r) => r[at('lon')]);
    districts[key] = { name: f.district, count: f.rows.length, snapshot: f.snapshot, bbox: [Math.min(...lats), Math.min(...lons), Math.max(...lats), Math.max(...lons)], municipalities };
  }
  return { ...HEADER, districts };
}

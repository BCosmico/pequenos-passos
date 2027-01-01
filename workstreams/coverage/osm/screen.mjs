// Usage: node screen.mjs  -> writes candidates.json from raw/osm-<municipality>.json.
// Council rows are read from ../../../public/data/places.json (repo root).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const MUNIS = ['Lisboa', 'Cascais', 'Amadora', 'Oeiras'];
const places = JSON.parse(fs.readFileSync(path.join(here, '../../../public/data/places.json'), 'utf8'));

const norm = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const dist = (a, b) => {
  const R = 6371000, rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const GENERIC = new Set(['jardim', 'parque', 'jardins', 'parques', 'garden', 'park', 'biblioteca', 'museu', 'zoo', 'jardim publico', 'parque infantil']);
const RESTRICTED = new Set(['private', 'no', 'customers', 'residents']);
const PUBLIC_RE = /^(yes|public|permissive)$/;

function kindOf(e) {
  const t = e.tags || {};
  if (t.leisure === 'indoor_play') return 'indoorplay';
  if (t.amenity === 'toy_library') return 'ludoteca';
  if (t.amenity === 'library') return 'library';
  if (t.tourism === 'museum') return 'museum';
  if (t.tourism === 'zoo' || t.tourism === 'aquarium') return 'animals';
  if (t.leisure === 'park' || t.leisure === 'garden') return 'park';
  if (/quinta [Pp]edag/.test(t.name || '')) return 'animals'; // fallback when no primary tag
  return null;
}

const candidates = [];
for (const m of MUNIS) {
  const raw = JSON.parse(fs.readFileSync(path.join(here, 'raw', `osm-${m}.json`), 'utf8'));
  const rows = [];
  for (const e of raw.elements) {
    const t = e.tags || {};
    const kind = kindOf(e);
    if (!kind) continue;
    const lat = e.type === 'node' ? e.lat : e.center?.lat;
    const lon = e.type === 'node' ? e.lon : e.center?.lon;
    const reasons = [], holds = [];
    const name = t.name || '';
    const b = e.bounds;
    let area = null;
    if (b && (kind === 'park')) {
      area = Math.round(((b.maxlat - b.minlat) * 111320) * ((b.maxlon - b.minlon) * 111320 * Math.cos((lat * Math.PI) / 180)));
    }
    const councilNear = places.filter((p) => {
      if (p.kind !== kind && !(norm(p.name) === norm(name) && norm(name))) return false;
      const byName = norm(p.name) === norm(name) && norm(name) !== '';
      const byDist = p.kind === kind && p.lat != null && dist({ lat, lon }, { lat: p.lat, lon: p.lon }) <= 100;
      return byName || byDist;
    }).map((p) => ({ id: p.id, name: p.name }));

    // Reject rules
    if (!name) reasons.push('no name');
    if (RESTRICTED.has(t.access)) reasons.push(`access=${t.access}`);
    if (Object.keys(t).some((k) => /^(disused|abandoned|construction)(:|$)/.test(k)) || t.disused === 'yes' || t.abandoned === 'yes' || t.construction || t.lifecycle === 'construction') reasons.push('disused/abandoned/construction');
    if (kind === 'library') {
      if (/escola|escolar|universidade|universitar|faculdade|school|university|liceu|agrupamento|isced|politécnic|politecnic/i.test(`${name} ${t.operator || ''} ${t.amenity_library || ''}`) || t.school || t.university || t['operator:type'] === 'school')
        reasons.push('school or university library');
    }
    if (kind === 'park' && name) {
      const publicSignal = PUBLIC_RE.test(t.access || '') || /c[aâ]mara municipal|junta de freguesia|municipal/i.test(t.operator || '');
      if (GENERIC.has(norm(name))) reasons.push('generic name');
      if (/hotel|condom[ií]nio|privad|residencial/i.test(`${name} ${t.operator || ''} ${t.tourism || ''}`) || t.tourism === 'hotel')
        reasons.push('private/hotel/condominium garden');
      if (area !== null && area < 500 && !publicSignal) reasons.push(`tiny (${area} m2) with no public signal`);
    }
    if (councilNear.length) {
      const byName = councilNear.some((c) => norm(c.name) === norm(name) && norm(name));
      if (byName) reasons.push(`duplicate of council row(s) ${councilNear.map((c) => c.id).join(',')}`);
      else holds.push(`within 100 m of council row(s) ${councilNear.map((c) => c.id).join(',')} (not same name)`);
    }
    // Hold rules
    const webs = [t.website, t['contact:website'], t.url, t.source, ...Object.keys(t).filter((k) => k.startsWith('source:')).map((k) => t[k])].filter(Boolean).join(' ');
    if (/cascais\.pt|cm-amadora\.pt|lisboa\.pt|cm-oeiras\.pt|oeiras\.pt/i.test(webs)) holds.push('website/source tag points to municipality');

    rows.push({
      municipality: m,
      osm: `${e.type}/${e.id}`,
      kind,
      name,
      lat: lat == null ? null : Number(lat.toFixed(5)),
      lon: lon == null ? null : Number(lon.toFixed(5)),
      edited: e.timestamp ? e.timestamp.slice(0, 10) : null,
      ...(kind === 'park' ? { area_m2_bbox: area } : {}),
      tags: t,
      councilNear,
      verdict: reasons.length ? 'reject' : holds.length ? 'hold' : 'accept',
      reason: [...reasons, ...holds].join('; ') || 'ok',
    });
  }
  // Duplicates within own list: same normalised name within 150 m of an earlier kept row
  rows.sort((a, b) => a.osm.localeCompare(b.osm, undefined, { numeric: true }));
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r.verdict === 'reject' || !norm(r.name) || r.lat == null) continue;
    for (let j = 0; j < i; j++) {
      const o = rows[j];
      if (o.verdict === 'reject' || o.lat == null) continue;
      if (norm(o.name) === norm(r.name) && dist(r, o) <= 150) {
        r.verdict = 'reject';
        r.reason = `duplicate of own list ${o.osm}`;
        break;
      }
    }
  }
  candidates.push(...rows);
}
fs.writeFileSync(path.join(here, 'candidates.json'), JSON.stringify(candidates, null, 2) + '\n');
const c = {};
for (const r of candidates) { const k = `${r.municipality}|${r.kind}|${r.verdict}`; c[k] = (c[k] || 0) + 1; }
console.log(candidates.length, 'candidates');
console.log(c);

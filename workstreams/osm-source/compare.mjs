// Compares OpenStreetMap playgrounds with the published council rows.
// Usage: node compare.mjs <dir with osm-*.json> <places.json>   Writes summary.json and osm-leads.json beside this script.
import fs from 'node:fs';
const [dir, placesFile] = process.argv.slice(2);
const json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const here = new URL('.', import.meta.url);
const raw = json(placesFile);
const places = raw.places ?? raw;
const KX = 86800, KY = 111320, NEAR = 60; // metres per degree near Lisbon, match distance

const load = (els) => els.map((e) => {
  const rings = e.type === 'node' ? [] : e.type === 'way' ? [e.geometry ?? []]
    : (e.members ?? []).filter((m) => m.role !== 'inner' && m.geometry).map((m) => m.geometry);
  const pts = rings.flat().filter(Boolean);
  const mid = (k) => (Math.min(...pts.map((p) => p[k])) + Math.max(...pts.map((p) => p[k]))) / 2;
  return { id: `${e.type}/${e.id}`, t: e.tags ?? {}, lat: e.lat ?? mid('lat'), lon: e.lon ?? mid('lon'), rings, ts: e.timestamp };
});
const inRing = (p, r) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if ((r[i].lat > p.lat) !== (r[j].lat > p.lat) && p.lon < (r[j].lon - r[i].lon) * (p.lat - r[i].lat) / (r[j].lat - r[i].lat) + r[i].lon) c = !c;
  }
  return c;
};
const inside = (p, e) => e.rings.some((r) => r.length > 3 && inRing(p, r));
const seg = (p, a, b) => {
  const ax = (a.lon - p.lon) * KX, ay = (a.lat - p.lat) * KY, dx = (b.lon - a.lon) * KX, dy = (b.lat - a.lat) * KY;
  const q = dx * dx + dy * dy, t = q ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / q)) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy);
};
// Distance from a point to the feature's outline, 0 when inside.
const dist = (p, e) => {
  if (!e.rings?.length) return Math.hypot((p.lat - e.lat) * KY, (p.lon - e.lon) * KX);
  if (inside(p, e)) return 0;
  return Math.min(...e.rings.flatMap((r) => r.slice(1).map((b, i) => seg(p, r[i], b))));
};
const nearest = (p, list) => Math.min(...list.map((o) => dist(p, o)));

const summary = {}, leads = {};
for (const m of ['Lisboa', 'Cascais', 'Amadora', 'Oeiras']) {
  const file = json(`${dir}/osm-${m}.json`);
  const all = load(file.elements);
  const play = all.filter((e) => e.t.leisure === 'playground');
  const parks = all.filter((e) => /^(park|garden)$/.test(e.t.leisure ?? '') && e.t.name);
  const schools = all.filter((e) => /^(school|kindergarten|childcare)$/.test(e.t.amenity ?? ''));
  const isPrivate = (e) => /^(private|no|customers)$/.test(e.t.access ?? '');
  const inSchool = (e) => schools.some((s) => inside(e, s));
  const usable = play.filter((e) => !isPrivate(e) && !inSchool(e));
  const parkOf = (e) => parks.find((p) => inside(e, p));
  const council = places.filter((p) => p.municipality === m && p.kind === 'playground' && p.source !== 'amadoraOsm');
  const unmatched = council.filter((c) => nearest(c, play) > NEAR);
  // New spots: usable, away from every council row, several features within 60 m counted once (named first).
  const spots = [];
  const fresh = usable.filter((e) => !council.length || Math.min(...council.map((c) => dist(c, e))) > NEAR);
  const rank = (e) => (e.t.name ? 0 : parkOf(e) ? 1 : 2);
  for (const e of fresh.sort((a, b) => rank(a) - rank(b))) if (!spots.some((s) => dist(s, e) <= NEAR || dist(e, s) <= NEAR)) spots.push(e);
  const named = spots.filter((e) => rank(e) < 2);
  summary[m] = {
    osmTimestamp: file.osm3s.timestamp_osm_base, playgrounds: play.length, private: play.filter(isPrivate).length,
    inSchool: play.filter((e) => !isPrivate(e) && inSchool(e)).length, usable: usable.length,
    usableNamed: usable.filter((e) => e.t.name).length, usableInNamedPark: usable.filter((e) => !e.t.name && parkOf(e)).length,
    withAge: usable.filter((e) => e.t.min_age || e.t.max_age).length,
    withEquipment: usable.filter((e) => Object.keys(e.t).some((k) => k === 'playground' || k.startsWith('playground:'))).length,
    council: council.length, councilMissingFromOsm: unmatched.length,
    councilWithAge: council.filter((c) => c.ages?.length).length, councilWithEquipment: council.filter((c) => c.equipment?.length).length,
    newSpots: spots.length, newSpotsNamed: named.length,
    newSpotsNamedPublic: named.filter((e) => /^(yes|permissive|public)$/.test(e.t.access ?? '')).length,
  };
  leads[m] = named.map((e) => ({ osm: e.id, name: e.t.name ?? null, park: e.t.name ? null : parkOf(e).t.name, parkOsm: e.t.name ? null : parkOf(e).id,
    lat: +e.lat.toFixed(5), lon: +e.lon.toFixed(5), access: e.t.access ?? null, edited: e.ts.slice(0, 10) }));
}
console.table(summary);
const write = (f, o) => fs.writeFileSync(new URL(f, here), `${JSON.stringify(o, null, 1)}\n`);
write('summary.json', summary);
write('osm-leads.json', { licence: 'ODbL-1.0', licenceUrl: 'https://opendatacommons.org/licenses/odbl/1-0/', attribution: '© OpenStreetMap contributors', note: 'Unreviewed leads. Not for publication.', leads });

// Live evidence for every lead: current tags, pin, border distance, parks, schools, nearest published rows.
// Usage: node live-check.mjs <dir with osm-*.json and context.json> <places.json>   Writes live-check.json beside this script.
import fs from 'node:fs';
const [dir, placesFile] = process.argv.slice(2);
const json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const here = new URL('.', import.meta.url);
const places = json(placesFile);
const leads = json(new URL('osm-leads.json', here)).leads;
const ctx = json(`${dir}/context.json`);
const KX = 86800, KY = 111320;
const norm = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Join relation members into closed rings (multipolygon ways can come in any order or direction).
const ringsOf = (e) => {
  if (e.type === 'node') return [];
  if (e.type === 'way') return [e.geometry ?? []];
  const open = (e.members ?? []).filter((m) => m.type === 'way' && m.role !== 'inner' && m.geometry).map((m) => m.geometry.slice());
  const same = (a, b) => a.lat === b.lat && a.lon === b.lon;
  const out = [];
  while (open.length) {
    let r = open.pop();
    for (let hit = true; hit && !same(r[0], r.at(-1));) {
      hit = false;
      for (let i = 0; i < open.length; i++) {
        const s = open[i];
        if (same(s[0], r.at(-1))) r = r.concat(s.slice(1));
        else if (same(s.at(-1), r.at(-1))) r = r.concat(s.slice().reverse().slice(1));
        else continue;
        open.splice(i, 1); hit = true; break;
      }
    }
    out.push(r);
  }
  return out;
};
const areaCentroid = (r) => {
  let a = 0, x = 0, y = 0; const o = r[0];
  for (let i = 0; i < r.length - 1; i++) {
    const [x1, y1, x2, y2] = [(r[i].lon - o.lon) * KX, (r[i].lat - o.lat) * KY, (r[i + 1].lon - o.lon) * KX, (r[i + 1].lat - o.lat) * KY];
    const c = x1 * y2 - x2 * y1; a += c; x += (x1 + x2) * c; y += (y1 + y2) * c;
  }
  return a ? { m2: Math.abs(a / 2), lat: o.lat + y / (3 * a) / KY, lon: o.lon + x / (3 * a) / KX } : { m2: 0, lat: o.lat, lon: o.lon };
};
const load = (e) => {
  const rings = ringsOf(e);
  const big = rings.map(areaCentroid).sort((a, b) => b.m2 - a.m2)[0];
  return { id: `${e.type}/${e.id}`, t: e.tags ?? {}, v: e.version, ts: e.timestamp, rings, lat: e.lat ?? big?.lat, lon: e.lon ?? big?.lon, m2: Math.round(big?.m2 ?? 0) };
};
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
const edge = (p, e) => Math.min(...e.rings.flatMap((r) => r.slice(1).map((b, i) => seg(p, r[i], b))));
const dist = (p, e) => (!e.rings.length ? Math.hypot((p.lat - e.lat) * KY, (p.lon - e.lon) * KX) : inside(p, e) ? 0 : edge(p, e));
const metres = (a, b) => Math.hypot((a.lat - b.lat) * KY, (a.lon - b.lon) * KX);

const ctxAll = ctx.elements.map(load);
const out = {};
for (const m of ['Oeiras', 'Lisboa', 'Amadora']) {
  const all = json(`${dir}/osm-${m}.json`).elements.map(load);
  const byId = new Map([...ctxAll, ...all].map((e) => [e.id, e]));
  const border = ctxAll.find((e) => e.t.boundary === 'administrative' && e.t.name === m);
  const play = all.filter((e) => e.t.leisure === 'playground');
  const parks = all.filter((e) => /^(park|garden)$/.test(e.t.leisure ?? '') && e.t.name);
  const schools = all.filter((e) => /^(school|kindergarten|childcare)$/.test(e.t.amenity ?? ''));
  out[m] = leads[m].map((l) => {
    const e = byId.get(l.osm);
    if (!e) return { osm: l.osm, live: false };
    const pin = { lat: +e.lat.toFixed(5), lon: +e.lon.toFixed(5) };
    const brief = (x, extra) => ({ osm: x.id, name: x.t.name ?? null, ...extra });
    const named = norm(e.t.name ?? l.park);
    return {
      osm: l.osm, live: true, version: e.v, edited: e.ts.slice(0, 10), tags: e.t, pin, areaM2: e.m2,
      insideMunicipality: inside(pin, border), borderM: Math.round(edge(pin, border)),
      parks: parks.filter((p) => inside(pin, p)).map((p) => brief(p, {
        version: p.v, edited: p.ts.slice(0, 10), tags: p.t,
        playgrounds: play.filter((x) => inside(x, p)).map((x) => ({ osm: x.id, name: x.t.name ?? null, access: x.t.access ?? null, m2: x.m2, lat: +x.lat.toFixed(5), lon: +x.lon.toFixed(5) })),
      })),
      schools: schools.map((s) => brief(s, { m: Math.round(dist(pin, s)) })).filter((s) => s.m <= 40),
      playgrounds150: play.filter((x) => x.id !== e.id).map((x) => brief(x, { m: Math.round(dist(pin, x)), access: x.t.access ?? null })).filter((x) => x.m <= 150),
      published: places.map((p) => ({ id: p.id, name: p.name, kind: p.kind, m: Math.round(metres(pin, p)) })).filter((p) => p.m <= 200).sort((a, b) => a.m - b.m),
      sameName: places.filter((p) => named && norm(p.name) === named).map((p) => ({ id: p.id, name: p.name, kind: p.kind, municipality: p.municipality, m: Math.round(metres(pin, p)) })),
      context40: ctxAll.filter((x) => x.id !== e.id && !x.t.boundary && !/^(footway|steps|crossing|service)$/.test(x.t.highway ?? '') && dist(pin, x) <= 40)
        .map((x) => ({ osm: x.id, in: inside(pin, x), ...Object.fromEntries(Object.entries(x.t).filter(([k]) => /^(name|amenity|leisure|shop|tourism|landuse|building|highway|barrier|access|operator|office|playground)$/.test(k))) })).slice(0, 25),
    };
  });
}
fs.writeFileSync(new URL('live-check.json', here), `${JSON.stringify({ licence: 'ODbL-1.0', attribution: '© OpenStreetMap contributors', osmTimestamp: ctx.osm3s.timestamp_osm_base, note: 'Evidence for review. Not for publication.', leads: out }, null, 1)}\n`);
for (const [m, l] of Object.entries(out)) console.log(m, l.length, 'live', l.filter((x) => x.live).length, 'inside', l.filter((x) => x.insideMunicipality).length);

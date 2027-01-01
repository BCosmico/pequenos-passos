// Adds screened OpenStreetMap parks, libraries, museums and aquariums to data/catalogue.
// Council feeds stay the base: OSM is used only for a municipality and kind the feeds do not cover.
// Usage: node workstreams/coverage/build.mjs   (from the repository root; safe to run again)
import fs from 'node:fs';

const DAY = '2027-01-01';
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const leads = read('workstreams/coverage/osm/candidates.json');
// Overpass answers with bounds instead of a centre for ways and relations, so take the middle of the box.
const round5 = (n) => Math.round(n * 1e5) / 1e5;
const boxes = new Map();
for (const m of ['Amadora', 'Cascais', 'Oeiras', 'Lisboa']) {
  for (const e of read(`workstreams/coverage/osm/raw/osm-${m}.json`).elements) {
    const b = e.bounds;
    const p = b ? [(b.minlat + b.maxlat) / 2, (b.minlon + b.maxlon) / 2] : [e.center?.lat ?? e.lat, e.center?.lon ?? e.lon];
    boxes.set(`${e.type}/${e.id}`, { lat: round5(p[0]), lon: round5(p[1]), edited: e.timestamp });
  }
}
for (const l of leads) Object.assign(l, boxes.get(l.osm));
const register = read('data/catalogue/sources.json');
const norm = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const metres = (a, b) => Math.hypot((a.lat - b.lat) * 111_320, (a.lon - b.lon) * 111_320 * Math.cos(a.lat * Math.PI / 180));

// What OSM fills in: the council publishes no reusable layer for these.
const WANTED = { Cascais: ['park'], Oeiras: ['park'], Amadora: ['park', 'library', 'museum'], Lisboa: ['animals'] };
// A park must be called a park or garden; streets, squares, allotments and poet-named flower beds stay out.
const PARK = /^(jardim|jardins|parque|tapada|mata|bosque|pinhal)\b/i;
const NOT_PARK = /^parque infantil|^jardim interior$|associa[çc][ãa]o de moradores/i;
const DROP = new Map([
  ['way/142939251', 'event hall, not a museum'],
  ['way/1016189633', 'same aquarium as relation/3084517'],
  ['node/5615258547', 'same garden as Jardim da Alagoa, 22 m away'],
  ['node/11883466345', 'same green space as Parque da Aldeia de Juso, 30 m away'],
]);
const CONF = {
  Amadora: { file: 'amadora.json', prefix: 'am', source: 'amadoraOsm' },
  Cascais: { file: 'cascais-osm.json', prefix: 'co', source: 'cascaisOsm', bbox: { minLon: -9.5, maxLon: -9.3, minLat: 38.67, maxLat: 38.79 } },
  Oeiras: { file: 'oeiras.json', prefix: 'oe', source: 'oeirasOsm' },
  Lisboa: { file: 'lisboa-osm.json', prefix: 'lo', source: 'lisboaOsm' },
};
const TYPE = { park: 'jd', library: 'bb', museum: 'mu', animals: 'an' };
const KIND_NOTE = { park: 'leisure=park or garden', library: 'amenity=library', museum: 'tourism=museum', animals: 'tourism=aquarium' };

const feed = read('public/data/places.json').filter((p) => p.catalogue !== 1);
const verdicts = [];
for (const [municipality, c] of Object.entries(CONF)) {
  const path = `data/catalogue/${c.file}`;
  const cat = fs.existsSync(path) ? read(path) : {
    schema: 1, municipality, idPrefix: c.prefix, source: c.source, idSeq: { pi: 0, jd: 0 }, bbox: c.bbox,
    evidence: {}, places: [], mappings: [], withdrawn: [], aliases: {},
  };
  // Rebuild only the kinds this script owns.
  const mine = new Set(cat.places.filter((p) => WANTED[municipality].includes(p.kind)));
  const dropped = new Set([...mine].flatMap((p) => Object.values(p.evidence).flat()));
  // An OSM object keeps its ID across rebuilds, and a retired number is never handed out again (saved favourites).
  const known = new Map([...mine].map((p) => [`${p.kind} ${p.ids[0].type}/${p.ids[0].id}`, p.id]));
  cat.places = cat.places.filter((p) => !mine.has(p));
  const used = new Set(cat.places.flatMap((p) => Object.values(p.evidence).flat()));
  for (const k of dropped) if (!used.has(k)) delete cat.evidence[k];
  const gone = new Set([...mine].map((p) => p.id));
  cat.mappings = cat.mappings.filter((x) => !gone.has(x.app));
  for (const k of WANTED[municipality]) cat.idSeq[TYPE[k]] ??= 0;

  const kept = [];
  const list = leads.filter((l) => l.municipality === municipality && WANTED[municipality].includes(l.kind))
    .sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name, 'pt') || a.osm.localeCompare(b.osm));
  for (const l of list) {
    const why = l.verdict !== 'accept' ? `first pass: ${l.reason}`
      : DROP.get(l.osm)
      ?? (l.kind === 'park' && (!PARK.test(l.name) || NOT_PARK.test(l.name)) ? 'not named as a public park or garden' : null)
      ?? (l.kind === 'library' && !/bibliotec/i.test(l.name) ? 'not a library' : null)
      ?? (kept.some((k) => k.kind === l.kind && norm(k.name) === norm(l.name) && metres(k, l) <= 800) ? 'second object of the same place' : null);
    verdicts.push({ municipality, kind: l.kind, osm: l.osm, name: l.name, verdict: why ? 'out' : 'in', reason: why ?? 'named, no access restriction' });
    if (why) continue;
    kept.push(l);
    const type = TYPE[l.kind];
    const id = known.get(`${l.kind} ${l.osm}`) ?? `${c.prefix}-${type}-${++cat.idSeq[type]}`;
    const [osmType, osmId] = l.osm.split('/');
    const ev = `ev-${osmType}-${osmId}-${l.kind}`;
    cat.evidence[ev] = {
      source: c.source, url: `https://www.openstreetmap.org/${l.osm}`, originalId: { type: osmType, id: Number(osmId) },
      licence: 'ODbL-1.0', credit: register.sources[c.source].credit,
      changes: `Name copied unchanged. Pin = centre of the mapped object, rounded to 5 decimals; not an entrance. Kind from ${KIND_NOTE[l.kind]}.`,
      providerUpdated: l.edited?.slice(0, 10) ?? null, snapshot: DAY, reviewed: DAY,
    };
    // A nearby or same-named council row of another kind is a different thing (a playground inside a park).
    for (const f of feed) {
      if (f.kind !== l.kind && (metres(l, f) <= 50 || norm(f.name) === norm(l.name))) {
        cat.mappings.push({ app: id, feed: f.id, relation: 'distinct', decided: DAY });
      }
    }
    cat.places.push({
      id, status: 'active', kind: l.kind, ids: [{ source: c.source, type: osmType, id: Number(osmId), retired: false }],
      values: { name: l.name, lat: l.lat, lon: l.lon, setting: l.kind === 'park' ? 'outdoor' : 'indoor' },
      evidence: { name: [ev], location: [ev], kind: [ev], setting: [ev] }, rejected: [], reviewed: DAY,
    });
  }
  fs.writeFileSync(path, `${JSON.stringify(cat, null, 2)}\n`);
  console.log(municipality, kept.length, 'added');
}
const cell = (s) => String(s).replace(/\|/g, '/');
fs.writeFileSync('workstreams/coverage/review.md', `# OpenStreetMap verdicts by name\n\nScreened ${DAY} from names and tags only; no site visits. Data © OpenStreetMap contributors (ODbL).\n\n| Municipality | Kind | Object | Name | Verdict | Reason |\n| --- | --- | --- | --- | --- | --- |\n${verdicts.map((v) => `| ${v.municipality} | ${v.kind} | [${v.osm}](https://www.openstreetmap.org/${v.osm}) | ${cell(v.name)} | ${v.verdict} | ${cell(v.reason)} |`).join('\n')}\n`);

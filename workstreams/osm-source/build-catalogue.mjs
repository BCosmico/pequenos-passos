// Turns reviewed decisions into a catalogue file and a review table, and checks both with the real loader.
// Usage: node workstreams/osm-source/build-catalogue.mjs <oeiras|lisboa|amadora> [--check]   (run from the repository root)
// --check validates and prints without writing.
import fs from 'node:fs';
import { assertPublicSafe, applyMappings, catalogueRows, loadCatalogue, loadRegister, metres } from '../../scripts/catalogue.mjs';
import { auditPlaces } from '../../scripts/audit.mjs';
import { bandsFor } from '../../src/ages.mjs';

const TODAY = '2027-01-01';
const CONF = {
  oeiras: { m: 'Oeiras', file: 'oeiras.json', source: 'oeirasOsm', prefix: 'oe', border: 5400892, ine: '1110', caop: 2022, bbox: { minLon: -9.34, maxLon: -9.2, minLat: 38.66, maxLat: 38.77 } },
  lisboa: { m: 'Lisboa', file: 'lisboa-osm.json', source: 'lisboaOsm', prefix: 'lo', border: 5400890, ine: '1106', caop: 2021, bbox: { minLon: -9.24, maxLon: -9.08, minLat: 38.68, maxLat: 38.8 } },
  amadora: { m: 'Amadora', file: 'amadora.json', source: 'amadoraOsm', prefix: 'am', border: 5400888, ine: '1115', caop: 2022, bbox: null },
};
const key = process.argv[2], check = process.argv.includes('--check');
const c = CONF[key];
if (!c) throw new Error('first argument: oeiras, lisboa or amadora');
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const die = (m) => { throw new Error(m); };
const W = 'workstreams/osm-source';
const live = read(`${W}/live-check.json`);
const leads = new Map(live.leads[c.m].map((l) => [l.osm, l]));
const decisions = read(`${W}/decisions-${key}.json`).decisions;
const reg = loadRegister(read('data/catalogue/sources.json'), { today: TODAY });
const credit = reg.sources[c.source].credit;
const SNAP = live.osmTimestamp.slice(0, 10);
const target = `data/catalogue/${c.file}`;
const cat = key === 'amadora' ? read(target) : {
  schema: 1, municipality: c.m, idPrefix: c.prefix, source: c.source, idSeq: { pi: 0, jd: 0 }, bbox: c.bbox,
  boundary: { ev: 'ev-boundary', checked: TODAY }, evidence: {}, places: [], mappings: [], withdrawn: [], aliases: {},
};
// Amadora keeps its first 20 rows; a rebuild replaces only what this script added.
const KEEP = key === 'amadora' ? 20 : 0;
cat.places = cat.places.slice(0, KEEP);
cat.mappings = cat.mappings.filter((x) => Number(x.app.split('-').pop()) <= KEEP);
const used = new Set(['ev-boundary', ...cat.places.flatMap((p) => Object.values(p.evidence).flat())]);
cat.evidence = Object.fromEntries(Object.entries(cat.evidence).filter(([k]) => used.has(k)));

const ev = (osm, changes, edited) => {
  const [type, id] = osm.split('/');
  const k = `ev-${type}-${id}`;
  if (cat.evidence[k] && cat.evidence[k].changes !== changes) die(`${osm} is already used as evidence`);
  cat.evidence[k] = { source: c.source, url: `https://www.openstreetmap.org/${osm}`, originalId: { type, id: Number(id) }, licence: 'ODbL-1.0', credit, changes, providerUpdated: edited, snapshot: SNAP, reviewed: TODAY };
  return k;
};
if (!KEEP) cat.evidence['ev-boundary'] = { source: c.source, url: `https://www.openstreetmap.org/relation/${c.border}`, originalId: { type: 'relation', id: c.border }, licence: 'ODbL-1.0', credit, changes: `Municipal boundary (admin_level 7, ref:ine ${c.ine}, source DGT CAOP ${c.caop}) used only to check that each pin lies inside ${c.m}. Not published.`, snapshot: SNAP, reviewed: TODAY };

const seen = new Set();
let n = KEEP;
const idOf = new Map();
for (const d of decisions) {
  const l = leads.get(d.osm) ?? die(`${d.osm}: not a lead in ${c.m}`);
  if (seen.has(d.osm)) die(`${d.osm}: decided twice`); seen.add(d.osm);
  if (!['accept', 'hold', 'reject', 'published'].includes(d.verdict)) die(`${d.osm}: verdict`);
  if (!d.reason?.trim()) die(`${d.osm}: reason required`);
  if (d.verdict !== 'accept') continue;
  if (!l.live || !l.insideMunicipality) die(`${d.osm}: not live inside ${c.m}`);
  const id = `${c.prefix}-pi-${++n}`; idOf.set(d.osm, id);
  // Name from the playground itself ("self") or from a named park that contains it.
  const park = d.nameFrom === 'self' ? null : l.parks.find((p) => p.osm === d.nameFrom) ?? die(`${d.osm}: nameFrom must be "self" or a containing park`);
  const original = park ? park.name : l.tags.name;
  const name = d.name ?? original;
  if (name !== original && !d.nameChange) die(`${d.osm}: a changed name needs nameChange (what and why)`);
  const nameNote = name === original ? 'copied unchanged' : `"${original}" changed to "${name}" (${d.nameChange})`;
  // Pin: this lead, or a larger playground in the same park.
  const sib = d.pinFrom && d.pinFrom !== d.osm ? park?.playgrounds.find((p) => p.osm === d.pinFrom) ?? die(`${d.osm}: pinFrom must be a playground in that park`) : null;
  const pinOsm = sib?.osm ?? d.osm;
  const pin = sib ? { lat: sib.lat, lon: sib.lon } : l.pin;
  const what = pinOsm.startsWith('node') ? `position of playground ${pinOsm.replace('/', ' ')}` : `area-weighted centroid of playground ${pinOsm.replace('/', ' ')} computed from its node coordinates`;
  const pinNote = `Pin = ${what}, rounded to 5 decimals${park ? `; ${park.playgrounds.length > 1 ? `one of ${park.playgrounds.length} mapped playgrounds in the park${d.pinWhy ? ` (${d.pinWhy})` : ''}` : 'the only mapped playground in the park'}` : ''}; not an entrance. Kind and outdoor setting from leisure=playground.`;
  const pinEdited = sib ? (d.pinEdited ?? null) : l.edited;
  const evPin = ev(pinOsm, (park ? '' : `Name ${nameNote}. `) + pinNote, pinEdited);
  const evName = park ? ev(park.osm, `Name ${nameNote} from ${park.tags.leisure} ${park.osm.replace('/', ' ')}. The park's own geometry is not published; the pin is the playground's, not the park's.`, park.edited) : evPin;
  const ref = (osm) => ({ source: c.source, type: osm.split('/')[0], id: Number(osm.split('/')[1]), retired: false });
  const p = {
    id, status: 'active', kind: 'playground', ids: [...(park ? [ref(park.osm)] : []), ref(pinOsm)],
    values: { name, lat: pin.lat, lon: pin.lon, setting: 'outdoor' },
    evidence: { name: [evName], location: [evPin], kind: [evPin], setting: [evPin] },
    rejected: d.rejected ?? [], reviewed: TODAY,
  };
  if (d.ages) { // { min, max } in years, copied from min_age and max_age of this same object
    if (sib || String(d.ages.min) !== l.tags.min_age || String(d.ages.max) !== l.tags.max_age) die(`${d.osm}: ages must equal min_age and max_age`);
    p.values.ages = bandsFor({ ...d.ages, unit: 'years' }); p.evidence.ages = [evPin];
  }
  cat.places.push(p);
  for (const x of d.mappings ?? []) cat.mappings.push({ app: id, feed: x.feed, relation: x.relation, decided: TODAY });
}
for (const o of leads.keys()) if (!seen.has(o)) die(`${o}: no decision`);
cat.idSeq.pi = Math.max(n, KEEP);

// Same checks as the importer, against the published council rows.
const loaded = loadCatalogue(cat, reg);
const rows = catalogueRows(loaded, reg);
if (Object.keys(rows.withheld).length) die(`withheld by the loader: ${JSON.stringify(rows.withheld)}`);
const audit = auditPlaces(rows.rows, { reviewed: new Set(rows.rows.map((r) => r.id)), municipalities: { [c.prefix]: c.m } });
if (Object.keys(audit.withheld).length) die(`withheld by the audit: ${JSON.stringify(audit.withheld)}`);
assertPublicSafe(rows.rows, reg);
const feed = read('public/data/places.json').filter((p) => p.catalogue !== 1);
const review = applyMappings(audit.places, feed, loaded.mappings).review;
const norm = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const open = [...review.map((r) => `${r.id} ${r.field} ${r.with}`)];
const decided = new Set(loaded.mappings.map((x) => `${x.app}|${x.feed}`));
for (const r of rows.rows) {
  for (const f of feed) if ((metres(r, f) <= 50 || norm(r.name) === norm(f.name)) && !decided.has(`${r.id}|${f.id}`)) open.push(`${r.id} "${r.name}" near or same name as ${f.id} "${f.name}" (${f.kind}, ${Math.round(metres(r, f))} m)`);
  for (const q of rows.rows) if (q.id < r.id && (metres(r, q) <= 150 || norm(r.name) === norm(q.name))) open.push(`${r.id} and ${q.id}: ${Math.round(metres(r, q))} m apart, names "${r.name}" / "${q.name}"`);
}
const cell = (s) => String(s ?? '').replace(/\|/g, '/');
const table = ['| OSM object | Name or park | Verdict | App ID | Reason |', '| --- | --- | --- | --- | --- |',
  ...decisions.map((d) => { const l = leads.get(d.osm); return `| [${d.osm}](https://www.openstreetmap.org/${d.osm}) | ${cell(l.tags.name ?? l.parks[0]?.name)} | ${d.verdict} | ${idOf.get(d.osm) ?? '–'} | ${cell(d.reason)} |`; })].join('\n');
const count = (v) => decisions.filter((d) => d.verdict === v).length;
console.log(`${c.m}: ${decisions.length} leads, accept ${count('accept')}, hold ${count('hold')}, reject ${count('reject')}, already published ${count('published')}. ${rows.rows.length} rows load.`);
console.log(open.length ? `OPEN duplicate questions:\n  ${[...new Set(open)].join('\n  ')}` : 'No open duplicate questions.');
if (!check) {
  fs.writeFileSync(target, `${JSON.stringify(cat, null, 2)}\n`);
  fs.writeFileSync(`${W}/review-${key}.md`, `# ${c.m}: verdict for every lead\n\nReviewed ${TODAY} against live OpenStreetMap data of ${live.osmTimestamp}. Data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Rules: [review-rules.md](review-rules.md). Generated from \`decisions-${key}.json\` by \`build-catalogue.mjs\`; edit the decisions, not this table.\n\n${table}\n`);
}

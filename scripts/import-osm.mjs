// Plan 019. Run by hand on the development PC, never in GitHub Actions: `npm run import:osm`.
// Three Overpass requests, one at a time, with an identified client. A refusal or timeout stops the run: no retries.
// `--cache <dir>` keeps the answers there and reads them again instead of asking.
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildRows, districtFiles, indexOf, municipalityShapes, shape, KINDS } from './osm-places.mjs';

const ENDPOINT = 'https://overpass-api.de/api/interpreter';
const CLIENT = 'pequenos-passos-importer (https://github.com/BCosmico/pequenos-passos)';
const OUT = new URL('../public/data/osm/', import.meta.url);
const PT = 'area["ISO3166-1"="PT"]["admin_level"="2"]->.pt;';
const QUERIES = {
  municipalities: `[out:json][timeout:900][maxsize:1073741824];${PT}rel(area.pt)["boundary"="administrative"]["admin_level"="7"];out geom;`,
  places: `[out:json][timeout:600][maxsize:536870912];${PT}(nwr(area.pt)["leisure"~"^(playground|park|garden)$"]["name"];nwr(area.pt)["amenity"~"^(library|toy_library)$"]["name"];nwr(area.pt)["tourism"~"^(museum|zoo|aquarium)$"]["name"];nwr(area.pt)["amenity"]["name"~"ludoteca",i];);out center tags;`,
  schools: `[out:json][timeout:600][maxsize:536870912];${PT}wr(area.pt)["amenity"~"^(school|kindergarten)$"];out geom;`,
};

const cacheAt = process.argv.indexOf('--cache');
const cache = cacheAt > 0 ? process.argv[cacheAt + 1] : null;

async function ask(name) {
  const file = cache && join(cache, `${name}.json`);
  if (file) { try { return JSON.parse(await readFile(file, 'utf8')); } catch { /* not cached yet */ } }
  const response = await fetch(ENDPOINT, { method: 'POST', headers: { 'user-agent': CLIENT }, body: new URLSearchParams({ data: QUERIES[name] }) });
  if (!response.ok) throw new Error(`Overpass ${name}: HTTP ${response.status}. Nothing written; try again later.`);
  const text = await response.text();
  const json = JSON.parse(text);
  if (json.remark) throw new Error(`Overpass ${name}: ${json.remark}. Nothing written.`); // a partial answer
  if (!json.elements?.length) throw new Error(`Overpass ${name}: empty answer. Nothing written.`);
  if (file) { await mkdir(cache, { recursive: true }); await writeFile(file, text); }
  await new Promise((r) => setTimeout(r, 30_000));
  return json;
}

const areas = JSON.parse(await readFile(new URL('../data/areas.json', import.meta.url), 'utf8'));
const boundaries = await ask('municipalities');
const municipalities = municipalityShapes(boundaries.elements, areas);
const matched = new Set(municipalities.map((m) => m.area.name));
const unmatched = areas.filter((a) => !matched.has(a.name)).map((a) => a.name);
if (unmatched.length) throw new Error(`No boundary for ${unmatched.join(', ')}. Nothing written.`);
const places = await ask('places');
const schools = (await ask('schools')).elements.map(shape);

const { rows, dropped } = buildRows({ elements: places.elements, municipalities, schools });
const previous = {};
try {
  for (const name of await readdir(OUT)) {
    if (name.endsWith('.json') && name !== 'index.json') previous[name.slice(0, -5)] = JSON.parse(await readFile(new URL(name, OUT), 'utf8'));
  }
} catch { /* first run */ }
const snapshot = (places.osm3s?.timestamp_osm_base ?? new Date().toISOString()).slice(0, 10);
const { files, kept } = districtFiles(rows, previous, snapshot);
await mkdir(OUT, { recursive: true });
for (const [key, file] of Object.entries(files)) {
  const { rows: list, ...head } = file;
  await writeFile(new URL(`${key}.json`, OUT), `${JSON.stringify(head).slice(0, -1)},"rows":[\n${list.map((r) => JSON.stringify(r)).join(',\n')}\n]}\n`);
}
await writeFile(new URL('index.json', OUT), `${JSON.stringify(indexOf(files))}\n`);

console.log(`snapshot ${snapshot}, ${rows.length} rows, dropped`, dropped);
for (const [key, f] of Object.entries(files).sort()) {
  const k = f.fields.indexOf('kind');
  console.log(key.padEnd(18), String(f.rows.length).padStart(5), KINDS.map((x) => `${x} ${f.rows.filter((r) => r[k] === x).length}`).join(', '));
}
if (kept.length) console.warn(`KEPT previous files (under half the rows): ${kept.join(', ')}`);

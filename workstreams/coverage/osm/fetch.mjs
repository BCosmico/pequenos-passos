// Usage: node fetch.mjs [municipality ...] (default: Lisboa Cascais Amadora Oeiras).
// Writes raw/osm-<municipality>.json. Runs one municipality at a time, 10 s apart.
// Method copied from workstreams/osm-source/fetch.mjs (Overpass area query, two mirrors).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const rawDir = path.join(here, 'raw');
fs.mkdirSync(rawDir, { recursive: true });

const MUNICIPALITIES = process.argv.slice(2).length ? process.argv.slice(2) : ['Lisboa', 'Cascais', 'Amadora', 'Oeiras'];
const MIRRORS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const UA = 'places-coverage-check/0.1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function query(m) {
  return `[out:json][timeout:50];area[boundary=administrative][admin_level=7][name="${m}"]->.a;(` +
    `nwr[leisure~"^(park|garden)$"][name](area.a);` +
    `nwr[amenity~"^(library|toy_library)$"](area.a);` +
    `nwr[tourism~"^(museum|zoo|aquarium)$"](area.a);` +
    `nwr[leisure=indoor_play](area.a);` +
    `nwr[name~"[Qq]uinta [Pp]edag"](area.a);` +
    `);out meta bb;`;
}

async function tryOnce(m) {
  const q = query(m);
  let lastErr = '';
  for (const h of MIRRORS) {
    try {
      const r = await fetch(h, {
        method: 'POST',
        headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'data=' + encodeURIComponent(q),
        signal: AbortSignal.timeout(90000),
      });
      if (r.status === 429 || r.status === 504) { lastErr = `${h} HTTP ${r.status}`; return { retry: true, lastErr }; }
      if (!r.ok) { lastErr = `${h} HTTP ${r.status}`; continue; }
      const j = await r.json();
      return { ok: true, json: j, host: h };
    } catch (e) {
      lastErr = `${h} ${e.message}`;
    }
  }
  return { retry: false, lastErr };
}

async function fetchMunicipality(m) {
  for (let attempt = 1; attempt <= 6; attempt++) {
    const res = await tryOnce(m);
    if (res.ok) {
      const out = path.join(rawDir, `osm-${m}.json`);
      fs.writeFileSync(out, JSON.stringify(res.json));
      console.log(m, 'elements', res.json.elements?.length ?? 0, 'osm_base', res.json.osm3s?.timestamp_osm_base, 'via', res.host);
      return true;
    }
    console.log(m, 'attempt', attempt, res.lastErr);
    if (!res.retry && attempt > 0 && !res.retry) { /* non-retryable: both mirrors failed */ }
    if (attempt < 6 && res.retry) await sleep(30000);
    else if (attempt < 6) await sleep(10000);
  }
  console.log(m, 'FAILED');
  return false;
}

let allOk = true;
for (let i = 0; i < MUNICIPALITIES.length; i++) {
  if (i > 0) await sleep(10000);
  const ok = await fetchMunicipality(MUNICIPALITIES[i]);
  allOk = allOk && ok;
}
process.exit(allOk ? 0 : 1);

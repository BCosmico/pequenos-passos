// Imports open municipal data into static JSON. Run: node scripts/import.mjs
// Missing evidence stays "unknown"; a failed source never wipes previous data.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { cascaisAges } from '../src/ages.mjs';
import { auditPlaces, checkVolume, selectEvents } from './audit.mjs';

const OUT = new URL('../public/data/', import.meta.url);
const CKAN = 'https://dados.gov.pt/api/1/datasets/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, tries = 3) {
  let err;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'pequenos-passos-importer' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      err = e;
      await sleep(1000 * (i + 1));
    }
  }
  throw new Error(`${url}: ${err.message}`);
}

async function resourceUrl(slug, format) {
  const d = await getJson(`${CKAN}${slug}/`);
  const r = d.resources.find((x) => x.format?.toLowerCase() === format) ?? d.resources[0];
  return { url: r.url, license: d.license, page: d.page };
}

const centroid = (g) => {
  if (g.type === 'Point') return g.coordinates;
  const pts = g.coordinates.flat(g.type === 'MultiPolygon' ? 2 : 1);
  const n = pts.length;
  return [pts.reduce((s, p) => s + p[0], 0) / n, pts.reduce((s, p) => s + p[1], 0) / n];
};
const round = (n) => Math.round(n * 1e5) / 1e5;
const inLisbonArea = ([lon, lat]) => lon > -9.6 && lon < -8.7 && lat > 38.4 && lat < 39.0;

const SOURCES = {
  lisbonPlay: { slug: 'parques-infantis', format: 'geojson', credit: 'Câmara Municipal de Lisboa (CC0)' },
  cascaisPlay: { slug: 'parques-infantis-3', format: 'geojson', credit: 'Câmara Municipal de Cascais (CC BY)' },
  lisbonParks: { slug: 'jardins-parques-urbanos', format: 'geojson', credit: 'Câmara Municipal de Lisboa (CC0)' },
  lisbonLibs: { slug: 'bibliotecas-arquivos-e-centros-de-documentacao', format: 'geojson', credit: 'Câmara Municipal de Lisboa (CC0)' },
};

const adapters = {
  lisbonPlay: (f) => ({
    id: `lx-pi-${f.properties.COD_SIG ?? f.id}`,
    name: f.properties.DESIGNACAO,
    address: f.properties.MORADA ?? null,
    municipality: 'Lisboa',
    kind: 'playground',
    setting: 'outdoor',
    ages: [],
  }),
  cascaisPlay: (f) => {
    const p = f.properties;
    const { ages, ageNote } = cascaisAges(p); // zones 0-3 and 3-12; overlap rule in src/ages.mjs
    return {
      id: `cs-pi-${p.numero}`,
      name: p.designacao,
      address: [p.local, p.freguesia].filter(Boolean).join(', ') || null,
      municipality: 'Cascais',
      kind: 'playground',
      setting: 'outdoor',
      ages,
      ...(ageNote && { ageNote }),
      equipment: Object.entries({ escorregas: 'escorregas', trepar: 'trepar', baloicos: 'baloiços', elementos_rotativos: 'rotativos' })
        .filter(([k]) => p[k] === 'Sim').map(([, v]) => v),
      updated: p.data_actualizacao ?? null,
    };
  },
  lisbonParks: (f) => ({
    id: `lx-jd-${f.properties.COD_SIG ?? f.id}`,
    name: f.properties.INF_NOME?.trim(),
    address: f.properties.INF_MORADA?.trim() ?? null,
    municipality: 'Lisboa',
    kind: 'park',
    setting: 'outdoor',
    ages: [],
    note: (f.properties.INF_DESCRICAO ?? '').match(/Hor[áa]rio:\s*([^\n]+)/)?.[1] ?? null,
  }),
  lisbonLibs: (f) => ({
    id: `lx-bib-${f.properties.COD_SIG ?? f.id}`,
    name: f.properties.INF_NOME?.trim(),
    address: f.properties.INF_MORADA?.trim() ?? null,
    municipality: 'Lisboa',
    kind: 'library',
    setting: 'indoor', // venue is indoors; family suitability is NOT established
    ages: [],
    website: f.properties.INF_SITE?.trim() || null,
  }),
};

async function loadPrevious(name) {
  try { return JSON.parse(await readFile(new URL(name, OUT), 'utf8')); } catch { return null; }
}

const report = { generatedAt: new Date().toISOString(), sources: {} };
const places = [];
const previous = await loadPrevious('places.json');
const previousReport = await loadPrevious('coverage.json');

for (const [key, s] of Object.entries(SOURCES)) {
  const prior = previousReport?.sources?.[key];
  // Apply current publication rules even to a fallback from an older release.
  const prev = previous?.filter((p) => p.source === key) ?? [];
  const fallback = auditPlaces(prev);
  try {
    const { url, license, page } = await resourceUrl(s.slug, s.format);
    const data = await getJson(url);
    const rows = [];
    for (const f of data.features) {
      if (!f.geometry || f.properties.INF_ACTIVO === 0) continue;
      const [lon, lat] = centroid(f.geometry);
      const rec = adapters[key](f);
      if (!rec.name || !inLisbonArea([lon, lat])) continue;
      rows.push({ ...rec, lat: round(lat), lon: round(lon), source: key, credit: s.credit, sourcePage: page });
    }
    // Measure both candidate and eligible volumes, independently per source.
    checkVolume(rows.length, prior?.candidates ?? prev.length);
    const result = auditPlaces(rows);
    checkVolume(result.places.length, fallback.places.length);
    places.push(...result.places);
    report.sources[key] = {
      ok: true, records: data.features.length, candidates: rows.length,
      kept: result.places.length, license, withheld: result.withheld,
    };
  } catch (e) {
    places.push(...fallback.places);
    report.sources[key] = {
      ok: false, error: e.message, keptPrevious: fallback.places.length,
      candidates: prior?.candidates ?? prev.length,
      withheld: { ...prior?.withheld, ...fallback.withheld },
    };
  }
}

// Events (Agenda Cultural de Lisboa): tolerate failing pages.
const events = [];
let pagesOk = 0, pagesFailed = 0;
for (let page = 1; page <= 12; page++) {
  try {
    const a = await getJson(`https://www.agendalx.pt/wp-json/agendalx/v1/events?page=${page}`, 2);
    if (!a.length) break;
    pagesOk++;
    for (const x of a) {
      const aud = Object.keys(x.target_audience ?? {});
      const ages = aud.includes('bebes') ? ['baby'] : [];
      if (!aud.some((t) => ['criancas', 'familias', 'bebes'].includes(t))) continue;
      const venue = Object.values(x.venue ?? {})[0];
      events.push({
        id: `lx-ev-${x.id}`,
        title: x.title?.rendered?.replace(/&#8211;|&#8217;|&amp;/g, (m) => ({ '&#8211;': '–', '&#8217;': '’', '&amp;': '&' })[m]),
        url: x.link,
        venue: venue?.name ?? null,
        dates: (x.occurences ?? []).slice(0, 400),
        start: x.StartDate, end: x.LastDate,
        price: x.price_cat ? Object.values(x.price_cat)[0]?.name ?? null : null,
        audience: aud,
        ages,
        setting: 'unknown',
        municipality: 'Lisboa',
        credit: 'Agenda Cultural de Lisboa (CC BY)',
      });
    }
  } catch { pagesFailed++; }
  await sleep(400);
}
const prevEvents = await loadPrevious('events.json') ?? [];
const { ok, events: finalEvents } = selectEvents(events, prevEvents, pagesOk, pagesFailed);
report.sources.events = {
  ok, pagesOk, pagesFailed, familyEvents: finalEvents.length,
  keptPrevious: ok ? undefined : prevEvents.length,
};

await mkdir(OUT, { recursive: true });
await writeFile(new URL('places.json', OUT), JSON.stringify(places));
await writeFile(new URL('events.json', OUT), JSON.stringify(finalEvents));
await writeFile(new URL('coverage.json', OUT), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, (key, value) => key === 'withheld' ? Object.keys(value).length : value, 2),
  `\nplaces: ${places.length}, events: ${finalEvents.length}`);

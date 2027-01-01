// Imports open municipal data into static JSON. Run: node scripts/import.mjs
// Missing evidence stays "unknown"; a failed source never wipes previous data.
// I/O wiring only: fetch feeds, read the catalogue, resolve the previous release, run the pipeline, write files.
// Recovery and decisions live in recovery.mjs and pipeline.mjs (plan 009).
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { cascaisAges } from '../src/ages.mjs';
import { RecoveryError, resolvePrevious } from './recovery.mjs';
import { runPipeline } from './pipeline.mjs';
import { guessCatalogueSource } from './catalogue.mjs';
import { fromTm06 } from './tm06.mjs';

const OUT = new URL('../public/data/', import.meta.url);
const CATALOGUE = new URL('../data/catalogue/', import.meta.url);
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
const webUrl = (v) => { const s = v?.trim(); return !s ? null : /^https?:\/\//i.test(s) ? s : /^www\./i.test(s) ? `https://${s}` : null; };
const hash = (s) => parseInt(createHash('sha1').update(String(s).trim()).digest('hex').slice(0, 8), 16);
const inLisbonArea = ([lon, lat]) => lon > -9.6 && lon < -8.7 && lat > 38.4 && lat < 39.0;

const SOURCES = {
  lisbonPlay: { slug: 'parques-infantis', format: 'geojson', credit: 'Câmara Municipal de Lisboa (CC0)' },
  cascaisPlay: { slug: 'parques-infantis-3', format: 'geojson', credit: 'Câmara Municipal de Cascais (CC BY)' },
  lisbonParks: { slug: 'jardins-parques-urbanos', format: 'geojson', credit: 'Câmara Municipal de Lisboa (CC0)' },
  lisbonLibs: { slug: 'bibliotecas-arquivos-e-centros-de-documentacao', format: 'geojson', credit: 'Câmara Municipal de Lisboa (CC0)' },
  lisbonMuseums: { slug: 'museus', format: 'geojson', credit: 'Câmara Municipal de Lisboa (CC0)' },
  cascaisCulture: { slug: 'geocascais-equipamentocultural', format: 'geojson', credit: 'Câmara Municipal de Cascais (CC BY)' },
  oeirasCulture: { slug: 'equipamentos-de-utilizacao-coletiva-cultura-lazer-e-turismo', format: 'geojson', credit: 'Câmara Municipal de Oeiras (CC BY)' },
};

// Records the council layers still carry that must not be published (checked 1 January 2027).
const GONE = new Set([
  'lx-mu-658', // Museu Coleção Berardo closed; the MAC/CCB took over its space
  'lx-mu-716', // Museu Nacional da Música left Lisbon for Mafra
  'cs-mu-CACE', // an art collection's working centre, not a museum open to visitors
]);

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
    // The zoo and the teaching farm come in the parks layer; they are animal visits, like the aquariums. IDs stay.
    kind: /^(jardim zoológico|quinta pedagógica)/i.test(f.properties.INF_NOME?.trim() ?? '') ? 'animals' : 'park',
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
  lisbonMuseums: (f) => ({
    id: `lx-mu-${f.properties.COD_SIG ?? f.id}`,
    // The feed still carries closure notes that ended in 2019.
    name: f.properties.INF_NOME?.replace(/\s*\(encerrad[oa] até \p{L}+ 2019\)/u, '').trim(),
    address: f.properties.INF_MORADA?.trim() || null,
    municipality: 'Lisboa',
    kind: 'museum',
    setting: 'indoor',
    ages: [],
    website: webUrl(f.properties.INF_SITE),
  }),
  cascaisCulture: (f) => {
    const p = f.properties;
    const [prefix, kind] = CASCAIS_TYPES[p.tipo] ?? [];
    if (!kind) return null;
    return {
      // The feed has no identifier; the name is the stable key.
      id: `cs-${prefix}-${hash(p.nome)}`,
      name: p.nome?.replace(/\s+/g, ' ').trim(),
      address: [[p.rua, p.numero_policia].filter(Boolean).join(' ').trim(), p.local].filter(Boolean).join(', ') || null,
      municipality: 'Cascais',
      kind,
      setting: 'indoor',
      ages: [],
      note: p.horario_funcionamento?.trim() || null,
      updated: p.data_actualizacao || null,
    };
  },
  oeirasCulture: (f) => {
    const p = f.properties;
    const type = p.d_classificacoes_nome;
    // Closed or not operating facilities are left out.
    if (p.estado_operacional_id !== 1 || p.situacao_id === 0) return null;
    const [prefix, kind] = /^ludoteca/i.test(p.nome) ? ['lud', 'ludoteca']
      : /^aquário/i.test(p.nome) ? ['an', 'animals']
        : type === 'Biblioteca' ? ['bib', 'library']
          : type === 'Museu/Museu ao Ar Livre' ? ['mu', 'museum'] : [];
    if (!kind) return null;
    return {
      id: `oe-${prefix}-${p.gid}`,
      name: p.nome?.replace(/\s+/g, ' ').trim(),
      address: p.v_arruamentos_freguesia || null,
      municipality: 'Oeiras',
      kind,
      setting: 'indoor',
      ages: [],
      website: webUrl(p.url_web),
    };
  },
};

const CASCAIS_TYPES = {
  Museu: ['mu', 'museum'], 'Núcleo Museológico': ['mu', 'museum'], 'Casa/Espaço Memória': ['mu', 'museum'],
  Biblioteca: ['bib', 'library'], Ludoteca: ['lud', 'ludoteca'],
};

const readJson = async (url) => { try { return JSON.parse(await readFile(url, 'utf8')); } catch { return null; } };

// Committed JSON: the local default and the first-ever deployment.
const readCommitted = async () => ({
  places: (await readJson(new URL('places.json', OUT))) ?? [],
  events: (await readJson(new URL('events.json', OUT))) ?? [],
  coverage: await readJson(new URL('coverage.json', OUT)),
  release: await readJson(new URL('release.json', OUT)),
});

const feedAdapter = (key) => async () => {
  const s = SOURCES[key];
  const { url, license, page } = await resourceUrl(s.slug, s.format);
  const data = await getJson(url);
  const rows = [];
  let otherTypes = 0; // rows of a mixed or outdated layer that this app does not publish
  const seenCulture = new Set();
  for (const f of data.features) {
    if (!f.geometry || f.properties.INF_ACTIVO === 0) continue;
    // Oeiras publishes metres in the national grid; the others publish degrees.
    const point = centroid(f.geometry);
    const [lon, lat] = Math.abs(point[0]) > 180 ? fromTm06(point) : point;
    const rec = adapters[key](f);
    if (!rec || GONE.has(rec.id) || (rec.kind === 'museum' && rec.name?.startsWith('CACE') && GONE.has('cs-mu-CACE'))) { otherTypes++; continue; }
    // The culture layers repeat some places; one card per name (and per ID, which the name decides in Cascais).
    if (['museum', 'library', 'ludoteca'].includes(rec.kind) && key !== 'lisbonLibs') {
      if (seenCulture.has(rec.name) || seenCulture.has(rec.id)) { otherTypes++; continue; }
      seenCulture.add(rec.name).add(rec.id);
    }
    if (!rec.name || !inLisbonArea([lon, lat])) continue;
    rows.push({ ...rec, lat: round(lat), lon: round(lon), source: key, credit: s.credit, sourcePage: page });
  }
  return { rows, records: data.features.length - otherTypes, license };
};

// Events (Agenda Cultural de Lisboa): tolerate failing pages.
async function loadEvents() {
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
  return { events, pagesOk, pagesFailed };
}

// Reviewed catalogue inputs (data/catalogue). No catalogue files is fine; the pipeline falls back for known sources.
async function readCatalogue() {
  let registerBytes = null;
  try { registerBytes = await readFile(new URL('sources.json', CATALOGUE)); } catch {}
  let names = [];
  try { names = (await readdir(CATALOGUE)).filter((n) => n.endsWith('.json') && n !== 'sources.json').sort(); } catch {}
  // Catalogue files without a register are a broken checkout, not a takedown: never publish with every row withdrawn.
  if (names.length && !registerBytes) throw new Error('data/catalogue/sources.json is missing but catalogue files exist; refusing to continue');
  const register = registerBytes ? JSON.parse(registerBytes.toString('utf8')) : null;
  const catalogues = [];
  const catalogueFiles = {};
  for (const n of names) {
    const bytes = await readFile(new URL(n, CATALOGUE));
    catalogueFiles[n] = bytes;
    try { catalogues.push(JSON.parse(bytes.toString('utf8'))); } catch {
      // Report the real source (register + file name) as catalogue-invalid, not an invented key.
      catalogues.push({ schema: 'unparseable', source: guessCatalogueSource(n, bytes.toString('utf8'), register), idPrefix: n.replace(/\.json$/, '') });
    }
  }
  return { register, registerBytes, catalogues, catalogueFiles };
}

try {
  const env = process.env;
  const previous = await resolvePrevious({ env, fetch, readCommitted, now: () => new Date(), sleep });
  const cat = await readCatalogue();
  const result = await runPipeline({
    previous,
    adapters: { sources: Object.fromEntries(Object.keys(SOURCES).map((k) => [k, feedAdapter(k)])), events: loadEvents },
    ...cat,
    run: { runId: env.GITHUB_RUN_ID ?? 'local', runAttempt: Number(env.GITHUB_RUN_ATTEMPT ?? 1), sha: env.GITHUB_SHA ?? null, ref: env.GITHUB_REF ?? null },
    now: () => new Date(),
  });
  await mkdir(OUT, { recursive: true });
  // Data files first (including odbl-extract.json), the manifest last.
  for (const name of Object.keys(result.files)) await writeFile(new URL(name, OUT), result.files[name]);
  console.log(JSON.stringify(result.coverage, (key, value) => key === 'withheld' ? Object.keys(value).length : value, 2),
    `\nplaces: ${result.places.length}, events: ${result.events.length}, previous: ${previous.kind}`);
} catch (e) {
  if (e instanceof RecoveryError) {
    console.error(`Recovery failed: ${e.message}\nNothing was written; the live site keeps its last good release.`);
  } else console.error(e);
  process.exit(1);
}

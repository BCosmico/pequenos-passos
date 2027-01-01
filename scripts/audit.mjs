import { idAliases } from '../src/aliases.mjs';

// Cross-checked with the BLX family area and branch directory on 2026-12-15.
// Match both keys so that an old code reused for another institution fails closed.
const familyBranches = new Map([
  ['170', 'Biblioteca de Belém'],
  ['209', 'Biblioteca Camões'],
  ['234', 'Biblioteca | Espaço Cultural Cinema Europa'],
  ['250', 'Biblioteca São Lázaro'],
  ['266', 'Biblioteca da Penha de França'],
  ['292', 'Biblioteca de Marvila'],
  ['297', 'Biblioteca Palácio Galveias'],
  ['320', 'Biblioteca dos Coruchéus'],
  ['340', 'Biblioteca Orlando Ribeiro'],
  ['343', 'Biblioteca dos Olivais'],
  ['347', 'Biblioteca Natália Correia'],
  ['349', 'Biblioteca David Mourão-Ferreira'],
  ['353', 'Biblioteca Maria Keil'],
  ['0202001007001', 'Biblioteca de Alcântara'],
  ['34961', 'Casa do Jardim da Estrela'],
].map(([code, name]) => [`lx-bib-${code}`, name]));

const familyArea = 'https://blx.cm-lisboa.pt/servicos/comunidade/espaco-familia/';
const duplicates = new Map(Object.entries(idAliases));

// Explicit allow-list (plan 002, owner-approved 2026-12-16). The name regex below is NOT loosened.
// Each entry must match the exact name, so a reused ID fails closed.
// Evidence for both: municipal park record, https://dados.gov.pt/datasets/jardins-parques-urbanos,
// checked 2026-12-16 (equipment lists "Parque Infantil", hours "24 horas").
// lx-jd-4160 shares the pin of lx-jd-4159 and stays withheld.
const restoredParks = new Map([
  ['lx-jd-4159', 'Alameda Keil do Amaral'],
  ['lx-jd-4239', 'Praça Rainha Santa'],
]);
const accessUnclear = new Set([
  'lx-jd-4112', 'lx-jd-4115', 'lx-jd-4127', 'lx-jd-4219', 'lx-jd-4228',
]);

// Prefix -> municipality for reviewed catalogue rows. Callers may extend it (opts.municipalities).
export const MUNICIPALITY_PREFIXES = Object.freeze({ lx: 'Lisboa', cs: 'Cascais', am: 'Amadora', oe: 'Oeiras' });
const KINDS = new Set(['playground', 'park', 'library', 'museum', 'ludoteca', 'animals', 'indoorplay']);

// Reviewed rows come from the catalogue loader (data/catalogue). They skip the Lisbon-specific name rules
// but keep structural checks. Fail closed: a row is reviewed only if its ID is in opts.reviewed.
function reviewedReason(p, municipalities) {
  if (!p.name?.trim() || !/-\d+$/.test(p.id)) return 'invalid';
  if (municipalities[String(p.id).split('-')[0]] !== p.municipality) return 'invalid';
  if (!KINDS.has(p.kind)) return 'unknown-kind';
  const ok = (n, max) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= max;
  if (!ok(p.lat, 90) || !ok(p.lon, 180)) return 'invalid';
}

function reason(p, ids) {
  if (!p.name?.trim() || !/-\d+$/.test(p.id)) return 'invalid';
  if (['museum', 'ludoteca', 'animals'].includes(p.kind)) return;
  if (p.kind === 'library') {
    // Only Lisbon's network documents family areas; elsewhere the card says activities are not confirmed.
    if (!p.id.startsWith('lx-')) return;
    if (familyBranches.get(p.id) !== p.name) return 'family-area-unverified';
  } else if (p.kind === 'playground') {
    if (/\bda (escola|eb\d*)\b/i.test(p.name)) return 'school-access-unverified';
    if (!/^(Parque (Infantil|Juvenil|Aventura|Intergeracional)|P\.?\s*I\s*\.? |Espaço Lúdico)/i.test(p.name)
      && !p.ages.length && !p.equipment?.length) return 'play-unverified';
  } else if (p.kind === 'park') {
    if (ids.has(duplicates.get(p.id))) return 'duplicate';
    if (accessUnclear.has(p.id)) return 'access-unverified';
    if (restoredParks.get(p.id) === p.name) return;
    if (!/^(Jardim|Jardins|Parque|Tapada|Mata|Eucaliptal|Quinta Pedagógica|Palácio Pimenta - Jardim)/i.test(p.name)) {
      return 'park-unverified';
    }
  } else return 'unknown-kind';
}

export function auditPlaces(rows, opts = {}) {
  const reviewed = opts.reviewed ?? new Set();
  const municipalities = { ...MUNICIPALITY_PREFIXES, ...opts.municipalities };
  const ids = new Set(rows.map(p => p.id));
  if (ids.size !== rows.length) throw new Error('duplicate place ID');
  const places = [];
  const withheld = {};
  for (const p of rows) {
    const why = reviewed.has(p.id) ? reviewedReason(p, municipalities) : reason(p, ids);
    if (why) withheld[p.id] = why;
    // The zoo and the teaching farm come in the parks layer; they are animal visits, like the aquariums. IDs stay.
    // Done here so rows kept from an earlier release are corrected too.
    else if (p.kind === 'park' && /^(jardim zoológico|quinta pedagógica)/i.test(p.name)) places.push({ ...p, kind: 'animals' });
    else places.push(p.kind === 'library' && !reviewed.has(p.id) && p.id.startsWith('lx-') ? { ...p, website: familyArea } : p);
  }
  return { places, withheld };
}

export function checkVolume(count, previousCount) {
  if (count < previousCount * 0.5) throw new Error(`record count fell ${previousCount} -> ${count}`);
}

// baseline: last good family-event count (defaults to the previous list length).
export function selectEvents(events, previous, pagesOk, pagesFailed, baseline = previous.length) {
  const unique = [...new Map(events.map(event => [event.id, event])).values()];
  const ok = pagesOk > 0 && !pagesFailed && unique.length >= baseline * 0.5;
  return { ok, events: ok || !previous.length ? unique : previous };
}

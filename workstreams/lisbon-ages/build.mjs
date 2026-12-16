// Generates ages.json (plan 005). Run: node build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, bandsCovered, bandsPartial } from './bands.mjs';
const places = new Map(JSON.parse(readFileSync(new URL('../../public/data/places.json', import.meta.url), 'utf8')).map(p => [p.id, p]));
const CHECKED = '2026-12-16';
const LX = 'https://dados.gov.pt/datasets/jardins-parques-urbanos';
const TO = 'https://www.timeout.pt/lisboa/pt/miudos/melhores-parques-infantis-lisboa';
const MICH = 'https://www.viamichelin.com/maps/tourist-attractions/poi/lisboa-1300-61e55cd4ec22';

const src = (url, type, date, verified, how) => ({ url, type, date, checked: CHECKED, verified, how });
const label = (scope, text, source, note) => ({ scope, kind: 'label', label: text, min: null, max: null, inclusive: null, restrictions: [], source, note });
const rng = (scope, min, max, inclusive, source, extra = {}) => ({ scope, kind: 'range', min, max, inclusive, restrictions: [], source, ...extra });

const sample = {
  'lx-pi-13': { area: 'Benfica (Mata de São Domingos de Benfica)', ev: [
    rng('whole playground after the requalification (basket swing, multi-function structure with slide, springs)', { value: 2, unit: 'years' }, null, { min: false, max: null },
      src('https://informacao.lisboa.pt/noticias/detalhe/reaberto-parque-infantil-da-mata-de-s-domingos-de-benfica', 'primary', null, false, 'Search-result excerpt only ("crianças com mais de dois anos"). The page returned HTTP 403 to curl and to WebFetch on 2026-12-16, so its wording, date and scope were not read in full.'),
      { note: 'Lower bound only. Unverified: needs a manual read before use.' })] },
  'lx-pi-93': { area: 'Príncipe Real (Misericórdia)', ev: [
    label('whole new play space, 2025 works', 'adaptados a todas as idades', src('https://www.jf-misericordia.pt/viver/cultura/noticias/noticia/novo-espaco-de-brincar-no-jardim-do-principe-real', 'primary', '2025-04-16', true, 'Page fetched and read. Parish notice: toys "adaptados a todas as idades"; a 2 m slide "para os mais novos".'), 'Family label with no ages.')] },
  'lx-pi-140': { area: 'Alvito (Monsanto)', ev: [
    label('Parque Recreativo do Alvito, whole park', 'várias faixas etárias', src(LX, 'primary', null, true, 'Municipal record lx-jd-4157 text read in the dataset: "destinada a várias faixas etárias".'), 'Family label with no ages; the park record also mentions parques infantis, picnic and sport areas.'),
    rng('play zone for small children', null, { value: 5, unit: 'years' }, { min: null, max: null }, src(TO, 'secondary', null, false, 'Search-result excerpt of a Time Out list ("até cinco anos"); not read in full.'), { note: 'Maximum only.' }),
    rng('play zone for older children', { value: 6, unit: 'years' }, { value: 12, unit: 'years' }, { min: null, max: null }, src(TO, 'secondary', null, false, 'Same excerpt ("6-12").')),
    rng('"children\'s play areas" (whole venue)', { value: 3, unit: 'years' }, { value: 14, unit: 'years' }, { min: null, max: null }, src(MICH, 'secondary', null, false, 'Search-result excerpt of a Michelin listing ("for ages 3 to 14"); not read in full.'), { note: 'Conflicts with the Time Out zones (upper limit 12 vs 14). Both secondary, so neither qualifies.' })] },
  'lx-pi-107': { area: 'Cais do Sodré (Misericórdia)', ev: [
    label('inclusive play space, 2024', 'para todas as crianças, independentemente da condição física ou cognitiva', src('https://www.timeout.pt/lisboa/pt/noticias/o-cais-do-sodre-ganhou-um-parque-adaptado-para-todas-as-criancas-070324', 'secondary', '2024-07-03', true, 'Page read. Press report quoting the parish council. "dois baloiços com protecção (para os mais pequenos)" is qualitative, not an age.'), 'No ages.')] },
  'lx-pi-89': { area: 'Estrela', ev: [], note: 'Municipal record lists "parque infantil, parque juvenil" without ages. Names only.' },
  'lx-pi-186': { area: 'Parque das Nações', ev: [] },
  'lx-pi-108': { area: 'Avenidas Novas (Parque Eduardo VII)', ev: [] },
  'lx-pi-139': { area: 'Alvalade (Campo Grande)', ev: [], note: 'Sibling "Parque Juvenil do Campo Grande" (lx-pi-202) exists. "Infantil"/"Juvenil" in a name is a family label without ages.' },
  'lx-pi-64': { area: 'Lumiar (Quinta das Conchas)', ev: [] },
  'lx-pi-203': { area: 'Marvila (Bela Vista)', ev: [], note: 'Sibling "Parque Juvenil da Bela Vista Zona Centro" (lx-pi-164).' },
  'lx-pi-155': { area: 'Benfica (Quinta da Granja)', ev: [], note: 'Same-name sibling lx-pi-165 is a separate play area (see plan 002); no evidence may be copied between them.' },
  'lx-pi-185': { area: 'Parque das Nações (Parque Tejo)', ev: [] },
  'lx-pi-141': { area: 'Areeiro (Praça João do Rio)', ev: [] },
  'lx-pi-117': { area: 'Areeiro (Jardim Fernando Peça)', ev: [] },
  'lx-pi-222': { area: 'Ajuda (Largo da Memória)', ev: [], note: 'A search for this playground returned nothing.' },
  'lx-pi-4': { area: 'Lumiar (Praça Rainha Santa)', ev: [] },
  'lx-pi-216': { area: 'Santa Maria Maior (Campo das Cebolas)', ev: [], note: 'Press describes play structures for small children without an age range.' },
  'lx-pi-232': { area: 'Campolide (Parque Gonçalo Ribeiro Telles)', ev: [], note: 'Sibling lx-pi-231 is "Parque Infantil e Juvenil". A press item mentions a 2009 rule requiring signs of age limits at playground entrances; not read, not used.' },
  'lx-pi-10': { area: 'Olivais (Rua de Manhiça)', ev: [] },
  'lx-pi-244': { area: 'Carnide (Parque Verde de Carnide)', ev: [] },
};

const out = [];
for (const [id, s] of Object.entries(sample)) {
  const p = places.get(id); if (!p) throw new Error(`unpublished ${id}`);
  const ev = s.ev.map(e => ({ ...e, bands_covered: e.kind === 'range' ? bandsCovered(e) : [], bands_partial: e.kind === 'range' ? bandsPartial(e) : [] }));
  const r = resolve(s.ev.filter(e => e.kind === 'range'));
  out.push({ place_id: id, name: p.name, address: p.address, area: s.area, evidence: ev, has_label_only: s.ev.some(e => e.kind === 'label'), resolution: r, note: s.note ?? null });
}
const usable = out.filter(o => o.resolution.status === 'usable').length;
const summary = {
  checked: out.length,
  with_any_evidence: out.filter(o => o.evidence.length).length,
  usable_complete_primary_ranges: usable,
  lower_bound_only_unverified: out.filter(o => o.evidence.some(e => e.kind === 'range' && e.min && !e.max && e.source.type === 'primary')).length,
  not_eligible_secondary_or_unverified: out.filter(o => o.resolution.status === 'not_eligible').length,
  family_label_without_ages: out.filter(o => o.has_label_only).length,
  none: out.filter(o => !o.evidence.length).length,
};
writeFileSync(new URL('ages.json', import.meta.url), JSON.stringify({
  checked: CHECKED,
  sampling: { method: 'Purposive, one playground per neighbourhood or large park across Lisbon (centre, north, east, west, riverside), favouring places where a municipal, parish or press page could carry ages. Not random. Sample size measures research effort only; no minimum of usable ranges was required. Cascais is not included.', limits: 'Biased toward well-known parks; says nothing about coverage of the other 197 Lisbon playgrounds.' },
  band_semantics: 'See bands.mjs: half-open month intervals baby [0,12) toddler [12,36) preschool [36,72) school [72,144). A band qualifies only if a primary, verified range covers the whole band.',
  summary, places: out,
}, null, 1) + '\n');
console.log(summary);

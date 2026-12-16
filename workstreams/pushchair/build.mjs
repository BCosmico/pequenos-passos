// Generates access.json (plan 003). Run: node build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { qualifies, labelCode, LABELS } from './rule.mjs';
const places = JSON.parse(readFileSync(new URL('../../public/data/places.json', import.meta.url), 'utf8'));
const byId = new Map(places.map(p => [p.id, p]));
const CHECKED = '2026-12-16';
const AMB = 'https://ambiente.cascais.pt/pt/espacos/';
const claim = (field, status, text, url, srcType, srcDate, scope, uncertainty) =>
  ({ field, status, claim: text, url, source_type: srcType, source_date: srcDate, checked: CHECKED, scope, uncertainty });
const unk = { status: 'unknown', scope: null, claims: [] };

const A = [];
const add = (o) => A.push({ barriers: [], conflict: false, notes: [], surface: { status: 'unknown', kind: null, claims: [] }, ...o });

// ---------- Cascais (10) ----------
add({ place_id: 'cs-pi-66', parent: 'Parque Urbano da Ribeira dos Mochos',
  entrance: { name: 'Avenida Infante D. Henrique (ramp)', status: 'confirmed', scope: 'pushchair+wheelchair', claims: [
    claim('entrance', 'confirmed', 'Novo acesso em rampa pela Av. Infante D. Henrique para cadeiras de rodas, pais com carrinhos de bebé e pessoas com limitações.', 'https://www.cascais.pt/node/7941', 'primary (municipal news)', '2013-10-17', 'park entrance on Av. Infante D. Henrique', 'Published 2013; not re-confirmed since. Entrance only.')] },
  route_to_play_area: { status: 'unknown', scope: null, claims: [
    claim('route', 'unknown', 'O texto liga a Av. Infante D. Henrique à Rua Franquelim [sic] Lamas e à Av. 25 de Abril e fala em circulação segura para mobilidade reduzida. Não nomeia o parque infantil, declives nem o piso do percurso interior.', 'https://www.cascais.pt/node/7941', 'primary (municipal news)', '2013-10-17', 'pedestrian link between three streets', 'Playground address is Rua Franklin Lamas (spelled differently). Statement does not reach the play area explicitly.')] },
  surface: { status: 'confirmed', kind: 'sand', claims: [claim('surface', 'confirmed', 'Piso: areia.', AMB + 'parques-infantis/ribeira-dos-mochos', 'primary (municipal operator)', null, 'play area surface', 'Page undated.')] },
  notes: ['Regression case from docs/amenities.md. Under the proposed rule the place shows an entrance-only label and does NOT pass the filter. The owner may accept the 2013 route sentence as route evidence; that is a policy choice, not a data fact.'] });

add({ place_id: 'cs-pi-29', parent: 'Parque Quinta da Alagoa (sibling playground cs-pi-30, up to 3 years)',
  entrance: { name: 'unspecified', status: 'unknown', scope: null, claims: [claim('entrance', 'unknown', 'A página do parque diz "Acessibilidade: Por rampa" sem indicar qual entrada nem se serve carrinhos.', AMB + 'parques-jardins/parque-quinta-da-alagoa', 'primary (municipal operator)', null, 'park, generic', 'Generic ramp: never qualifies.')] },
  route_to_play_area: unk,
  surface: { status: 'confirmed', kind: 'synthetic', claims: [claim('surface', 'confirmed', 'Piso sintético.', AMB + 'parques-infantis/quinta-da-alagoa', 'primary (municipal operator)', null, 'play area surface', 'Page undated.')] } });

add({ place_id: 'cs-pi-33', parent: 'Parque Marechal Carmona (sibling playground cs-pi-34, up to 12 years)',
  entrance: { name: 'unspecified (ramp and stairs)', status: 'unknown', scope: null, claims: [
    claim('entrance', 'unknown', 'O parque diz "Acesso por rampa"; a ficha do parque infantil diz "Por rampa e escadas". Não indica onde, nem se a rampa serve carrinhos.', AMB + 'parques-infantis/marechal-carmona', 'primary (municipal operator)', null, 'play area page and park page', 'Generic ramp: never qualifies. Both a ramp and stairs are listed, so stairs exist on at least one way in. Park page carries a notice to check constraints before visiting.')] },
  route_to_play_area: unk,
  surface: { status: 'confirmed', kind: 'sand', claims: [claim('surface', 'confirmed', 'Piso: areia.', AMB + 'parques-infantis/marechal-carmona', 'primary (municipal operator)', null, 'play area surface', 'Page undated.')] },
  notes: ['Park page says "Acesso por rampa"; playground page says "Por rampa e escadas". Not a contradiction, but it is mixed evidence and nothing is pushchair-specific.'] });

add({ place_id: 'cs-pi-31', parent: 'Parque Morais',
  entrance: { name: 'unspecified', status: 'unknown', scope: null, claims: [] }, route_to_play_area: unk,
  surface: { status: 'confirmed', kind: 'synthetic+bark', claims: [claim('surface', 'confirmed', 'Piso sintético e casca de pinheiro.', AMB + 'parques-infantis/parque-morais', 'primary (municipal operator)', null, 'play area surface', 'Page undated.')] },
  notes: ['Neither the park page nor the playground page mentions access.'] });

add({ place_id: 'cs-pi-84', parent: 'Parque Urbano Outeiro de Polima (sibling record cs-pi-41, not resolved)',
  entrance: { name: 'unspecified', status: 'unknown', scope: null, claims: [claim('entrance', 'unknown', 'O parque diz "Acessibilidades: Acesso por rampa" sem detalhe.', AMB + 'parques-jardins/parque-urbano-outeiro-polima', 'primary (municipal operator)', null, 'park, generic', 'Generic ramp: never qualifies.')] },
  route_to_play_area: unk,
  surface: { status: 'confirmed', kind: 'gravel+bark+grass', claims: [claim('surface', 'confirmed', 'Piso: areão, casca de pinho e relva.', AMB + 'parques-infantis/outeiro-polima', 'primary (municipal operator)', null, 'play area surface', 'Page undated.')] } });

add({ place_id: 'cs-pi-85', parent: 'Parque Urbano Quinta de Rana',
  entrance: { name: 'unspecified', status: 'unknown', scope: null, claims: [] }, route_to_play_area: unk,
  surface: { status: 'confirmed', kind: 'sand', claims: [claim('surface', 'confirmed', 'Piso: areia, areão e casca de pinho.', AMB + 'parques-infantis/quinta-rana', 'primary (municipal operator)', null, 'play area surface', 'Page undated.')] } });

add({ place_id: 'cs-pi-69', parent: 'Parque Urbano das Penhas do Marmeleiro',
  entrance: { name: 'unspecified', status: 'unknown', scope: null, claims: [] }, route_to_play_area: unk,
  surface: { status: 'confirmed', kind: 'gravel', claims: [claim('surface', 'confirmed', 'Piso: seixo rolado e relva.', AMB + 'parques-infantis/penhas-do-marmeleiro', 'primary (municipal operator)', null, 'play area surface', 'Page undated.')] } });

add({ place_id: 'cs-pi-127', parent: 'Parque do Penedo',
  entrance: { name: 'unspecified', status: 'unknown', scope: null, claims: [] }, route_to_play_area: unk,
  notes: ['The park page lists a playground, a viewpoint and fitness equipment; no access or surface information.'] });

add({ place_id: 'cs-pi-120', parent: 'Jardim das Oliveiras',
  entrance: { name: 'unspecified', status: 'unknown', scope: null, claims: [claim('entrance', 'unknown', 'A página indica apenas "Acessibilidades: Sim".', AMB + 'parques-jardins/jardim-das-oliveiras', 'primary (municipal operator)', null, 'park, generic icon', 'Generic accessibility flag: never qualifies.')] },
  route_to_play_area: unk,
  notes: ['Match by name and locality (São Miguel das Encostas); the playground record itself has no access field.'] });

add({ place_id: 'cs-pi-137', parent: 'Outeiro dos Cucos (match uncertain)',
  entrance: { name: 'unspecified', status: 'unknown', scope: null, claims: [] }, route_to_play_area: unk,
  notes: ['Matching is uncertain: the dataset gives "Pai do Vento, Alcabideche", the operator page gives "Praceta da Castelhana, Alcabideche". No claim is attributed to this ID.'] });

// ---------- Lisbon (10) ----------
const TO = 'https://www.timeout.pt/lisboa/pt/noticias/o-cais-do-sodre-ganhou-um-parque-adaptado-para-todas-as-criancas-070324';
add({ place_id: 'lx-pi-107', parent: 'Jardim Sá da Bandeira (lx-jd-4123)',
  entrance: { name: 'Car-park lift to the garden (ramp at lift entrance)', status: 'unknown', scope: 'wheelchair', claims: [
    claim('entrance', 'confirmed', 'A obra incluiu uma rampa na entrada do elevador de acesso ao jardim desde o parque de estacionamento (consultoria da Associação Salvador, para cadeiras de rodas).', TO, 'secondary (press report citing the parish council)', '2024-07-03', 'lift entrance from the car park, wheelchair users', 'Not stated for pushchairs; the only other entrances are not described.')] },
  route_to_play_area: { status: 'unknown', scope: null, claims: [claim('route', 'unknown', 'Há equipamentos adaptados (autocarro-escorrega com rampa de equipamento, cama elástica). Nada descreve o percurso do elevador ao parque infantil.', TO, 'secondary (press report)', '2024-07-03', 'play equipment, not the route', 'A ramp on a piece of equipment is not an access route.')] },
  surface: unk.status ? { status: 'unknown', kind: null, claims: [] } : unk,
  notes: ['Entrance evidence is wheelchair-specific and secondary. The entrance status for pushchairs stays unknown; the derived filter result is false.'] });
for (const [id, parent] of [['lx-pi-108', 'Parque Eduardo VII (lx-jd-4169)'], ['lx-pi-139', 'Jardim do Campo Grande'], ['lx-pi-64', 'Parque da Quinta das Conchas (lx-jd-4242)'], ['lx-pi-185', 'Parque Tejo (lx-jd-4252); sibling lx-pi-180'], ['lx-pi-140', 'Parque Recreativo do Alvito (lx-jd-4157)'], ['lx-pi-155', 'Parque Urbano da Quinta da Granja (lx-jd-4208); same-name sibling lx-pi-165 is a separate play area'], ['lx-pi-203', 'Parque da Bela Vista (lx-jd-4199)'], ['lx-pi-186', 'Passeio de Neptuno (Parque das Nações)']]) {
  add({ place_id: id, parent, entrance: { name: 'unspecified', status: 'unknown', scope: null, claims: [] }, route_to_play_area: unk,
    notes: ['No municipal or operator statement about pushchair entrances or routes was found. The municipal datasets carry no accessibility field.'] });
}
add({ place_id: 'lx-jd-4137', parent: 'Jardim da Estrela (park record; no separate playground record in the sample)',
  entrance: { name: 'unspecified', status: 'unknown', scope: null, claims: [] }, route_to_play_area: unk,
  notes: ['The municipal park record lists a "parque infantil" and a fence; it says nothing about entrances or paths. Third-party accessibility report (TUR4all) could not be opened in this review.'] });

for (const a of A) {
  const p = byId.get(a.place_id);
  if (!p) throw new Error(`unpublished ${a.place_id}`);
  a.name = p.name; a.municipality = p.municipality; a.kind = p.kind;
  a.filter_qualifies = qualifies(a);
  a.label_code = labelCode(a);
  a.label = LABELS[a.label_code];
}
const counts = m => A.filter(a => a.municipality === m).length;
if (counts('Cascais') !== 10 || counts('Lisboa') !== 10) throw new Error('need 10+10');

const out = {
  checked: CHECKED,
  sampling: {
    method: 'Not random. Cascais: published playgrounds that belong to the park complexes listed on Cascais Ambiente "Parques e jardins" (the operator pages with a structured accessibility/surface field), ten complexes, first published playground ID per complex; siblings noted. Lisbon: ten published play destinations in large or well-known park complexes spread over the city (centre, north, east, west), plus one inclusive-playground case reported in the press and one park record. Sample size measures research effort only: no minimum number of positive results was required.',
    limits: 'The sample is biased toward big parks with operator pages; results do not estimate coverage across all 359 playgrounds.',
  },
  statuses: { confirmed: 'a source explicitly states it for pushchairs (or pushchairs+wheelchairs)', obstructed: 'a source states steps/blockage', unknown: 'no source, or generic ramp/icon, or wheelchair-only' },
  summary: {
    checked: A.length,
    entrance_confirmed_for_pushchair: A.filter(a => a.entrance.status === 'confirmed').length,
    route_confirmed: A.filter(a => a.route_to_play_area.status === 'confirmed').length,
    filter_qualifies: A.filter(a => a.filter_qualifies).length,
    generic_ramp_or_icon_only: A.filter(a => a.entrance.claims.some(c => /Generic/.test(c.uncertainty))).length,
  },
  places: A,
};
writeFileSync(new URL('access.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
console.log(out.summary);

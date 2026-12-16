// Builds snapshot.json and decisions.json for plan 002. Usage: node build.mjs <raw-dir>
// <raw-dir> holds lxpi.json, lxjd.json, cspi.json downloaded from the dados.gov.pt resources on 2026-12-16.
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
const raw = process.argv[2];
const rd = f => JSON.parse(readFileSync(`${raw}/${f}`, 'utf8'));
const here = new URL('.', import.meta.url);
const CHECKED = '2026-12-16';
const DS = {
  lx: 'https://dados.gov.pt/datasets/parques-infantis',
  jd: 'https://dados.gov.pt/datasets/jardins-parques-urbanos',
  cs: 'https://dados.gov.pt/datasets/parques-infantis-3',
};
const rec = {};
const pt = g => g.type === 'Point' ? g.coordinates : null;
for (const f of rd('lxpi.json').features) { const p = f.properties; rec[`lx-pi-${p.COD_SIG}`] = { name: p.DESIGNACAO, address: p.MORADA, manager: p.GESTAO, coords: pt(f.geometry) }; }
for (const f of rd('lxjd.json').features) { const p = f.properties; rec[`lx-jd-${p.COD_SIG}`] = { name: p.INF_NOME?.trim(), address: p.INF_MORADA?.trim() ?? null, parish: p.FREGUESIA, coords: pt(f.geometry), description: (p.INF_DESCRICAO ?? '').trim() }; }
for (const f of rd('cspi.json').features) { const p = f.properties; rec[`cs-pi-${p.numero}`] = { name: p.designacao, address: [p.local, p.freguesia].filter(Boolean).join(', '), manager: p.gestor, equipment: { escorregas: p.escorregas, trepar: p.trepar, rotativos: p.elementos_rotativos, baloicos: p.baloicos, combinados: p.combinados, outros: p.outros }, ageUpTo3: p.faixas_etarias_ate_tres_anos, ageUpTo12: p.faixas_etarias_ate_doze_anos, lastInspection: p.data_ultima_vistoria }; }

const cov = JSON.parse(readFileSync(new URL('baseline-coverage.json', here), 'utf8')).sources;
const withheld = {};
for (const k of ['lisbonPlay', 'cascaisPlay', 'lisbonParks']) Object.assign(withheld, cov[k].withheld);

const K = 'keep_withheld', R = 'restore', M = 'merge';
const SCH = 'No public statement found that families may use this school playground outside school hours. Pupil-only use cannot be ruled out. Municipal record lists the site as a school playground.';
// id: [decision, canonical, evidenceUrl, rationale]
const T = {
  'lx-pi-240': [K, null, DS.lx, SCH + ' Searches for the school name + public access found only news about the school building (no playground access rule).'],
  'lx-pi-242': [K, null, DS.lx, SCH],
  'lx-pi-243': [K, null, DS.lx, SCH],
  'cs-pi-48': [K, null, DS.cs, SCH + ' The municipal record also lists no equipment and no age flags.'],
  'cs-pi-58': [K, null, DS.cs, SCH + ' Record has equipment and age flags but the last inspection date is 2003-07-01.'],
  'cs-pi-99': [K, null, DS.cs, SCH + ' Managed by EMAC; record has no inspection date.'],
  'cs-pi-76': [K, null, DS.cs, 'Record has only an "outros" equipment flag and no age flags; last inspection 2010-06-01. Name "CM, Baden Powell" does not say what the facility is. No second source found.'],
  'cs-pi-100': [K, null, DS.cs, 'Name says maintenance circuit (adult fitness); no play equipment or ages in the record. Not a children\'s play area on the evidence available.'],
  'lx-jd-4112': [K, null, 'https://www.dn.pt/portugal/o-palacio-de-belem-esta-de-portas-abertas-e-o-presidente-marcelo-esta-la-5073407.html', 'Presidential palace gardens. Only an undated press item (open days, fee) found; no current standing public access evidence. Not a walk-in park.'],
  'lx-jd-4115': [K, null, 'https://www.playocean.net/amp/en/portugal/lisbon/gardens/valle-flor-palace-garden', 'Garden of a hotel (municipal text says the palace is now a hotel). Only a generic directory (hotel guests only) and a dated press tip (summer Saturday brunch events) found. Conflicting, low quality: access unresolved.'],
  'lx-jd-4127': [K, null, 'https://europeangardens.eu/inventories/pt/PTIEJP_Lisboa.xml/ead/PTIEJP_Lisboa_J24.pdf', 'Walled garden belonging to the Ajuda palace. Inventory describes the garden but gives no opening or access terms. No source found for public access.'],
  'lx-jd-4135': [K, null, DS.jd, 'Small square with a statue (municipal record: equipment "estatuária"). Not a destination for children.'],
  'lx-jd-4141': [K, null, DS.jd, 'Landscaped area in front of a church; equipment "mesas" only. No evidence of play or a walk-worthy garden.'],
  'lx-jd-4144': [K, null, DS.jd, 'Paved viewpoint with benches (municipal text). Viewpoint, not a park.'],
  'lx-jd-4151': [K, null, DS.jd, 'Viewpoint/garden tied to a restaurant building with a large pond; equipment "restaurante". Park-like use not documented; keep out until reviewed on site.'],
  'lx-jd-4153': [K, null, DS.jd, 'Viewpoint by a chapel. Viewpoint, not a park.'],
  'lx-jd-4155': [K, null, DS.jd, 'Municipal police riding centre. Public visits only "according to published programming" (record text). Programmed access, not open access.'],
  'lx-jd-4158': [M, 'lx-jd-4157', DS.jd, 'Same name, same address (Estrada do Alvito), identical coordinates, identical description (differs only in line breaks). Canonical lx-jd-4157 is published. The separate play area lx-pi-140 stays its own record.'],
  'lx-jd-4159': [R, null, DS.jd, 'Municipal record: area 10 ha, equipment "Parque infantil; Circuito de manutenção; Parque de Skate", hours "24 horas" (open public space). Positive municipal evidence of an open public outdoor space with a playground. Needs an explicit allow-list entry because the name does not match the audit regex. Distinct from published playground lx-pi-159 (about 190 m away, a playground record) — keep both as the audit already does for park vs playground. Shares an identical pin with withheld lx-jd-4160: do not restore that one.'],
  'lx-jd-4160': [K, null, DS.jd, 'Viewpoint with sports court and tables. Identical coordinates to lx-jd-4159 (same pin, different feature). No play evidence.'],
  'lx-jd-4167': [K, null, DS.jd, 'Viewpoint with pergola and kiosk. Open hours in the record, but no family or play evidence. Could be reconsidered as a viewpoint category.'],
  'lx-jd-4170': [K, null, DS.jd, 'Estufa Fria is a greenhouse garden attraction. Entry terms and price are not in the municipal record. Referred to the indoor/venue plan (004) rather than restored as a park.'],
  'lx-jd-4191': [K, null, DS.jd, 'Fenced protected forest area visited only by signing up for guided visits (record text). Not open access.'],
  'lx-jd-4193': [K, null, DS.jd, 'Interpretation centre with a 144-seat auditorium offering children\'s theatre on Saturdays (record text, truncated in this review). Lead for indoor plan 004 (needs programme and source), not a park.'],
  'lx-jd-4198': [K, null, DS.jd, 'Small commemorative square. No evidence of play or a garden walk.'],
  'lx-jd-4200': [K, null, DS.jd, 'Small garden with a statue (0.27 ha). Not a destination for children.'],
  'lx-jd-4206': [K, null, DS.jd, 'Small viewpoint (0.1 ha). Not a park.'],
  'lx-jd-4209': [M, 'lx-jd-4208', DS.jd, 'Same pin as the published lx-jd-4208 (Parque Urbano da Quinta da Granja), same address. Names differ ("1ª fase") but the description is the farm/quinta history of the same site. Canonical lx-jd-4208 is published and carries amenity facts. The two playgrounds lx-pi-155 and lx-pi-165 (same name, 98 m apart) stay separate.'],
  'lx-jd-4214': [K, null, DS.jd, 'Neighbourhood street garden with fitness equipment, next to a school. Name is a street. No play evidence.'],
  'lx-jd-4217': [M, 'lx-jd-4199', DS.jd, 'Same name, same address, same description and equipment list as lx-jd-4199 (85 ha park). The pins are about 1.2 km apart inside a large park, so this looks like a second entry for one park rather than another park. Canonical lx-jd-4199 is published. Play areas inside the park (lx-pi-132, 203, 164) stay separate.'],
  'lx-jd-4219': [K, null, DS.jd, 'Municipal golf course (record: golf practice area open until 23:00). Not a family park.'],
  'lx-jd-4223': [K, null, 'https://museudelisboa.pt/en/sites/pimenta-palace', 'Garden of the Museu de Lisboa – Palácio Pimenta. Search results conflict on whether the garden is accessible separately from the paid museum entrance and hours differ between sources. Access unresolved.'],
  'lx-jd-4228': [K, null, 'https://europeangardens.eu/inventories/pt/PTIEJP_Lisboa.xml/ead/PTIEJP_Lisboa_J43.pdf', 'Walled historic garden reached through a school courtyard (Colégio Manuel Bernardes). Only guided visits and events found; no standing public access evidence.'],
  'lx-jd-4236': [K, null, DS.jd, 'Small neighbourhood square with tables. No play evidence.'],
  'lx-jd-4237': [M, 'lx-jd-4238', DS.jd, 'Same name, identical coordinates; this row has no address or description, canonical lx-jd-4238 has both. lx-jd-4238 is published.'],
  'lx-jd-4239': [R, null, DS.jd, 'Municipal record: neighbourhood garden "muito frequentado", equipment "Parque Infantil; Mesas", hours "24 horas". Positive municipal evidence of an open public garden with a playground. Needs an explicit allow-list entry because the name "Praça" does not match the audit regex.'],
  'lx-jd-4240': [K, null, DS.jd, 'Avenue with water-jet fountains and public art (municipal text). Walkway, no play area stated. Could be reconsidered for the "walks" category.'],
  'lx-jd-4244': [K, null, DS.jd, 'Avenue garden with fitness equipment. No play evidence.'],
  'lx-jd-4245': [K, null, DS.jd, 'Landscaped square with tables. No play evidence.'],
};
const reasons = Object.keys(withheld);
if (reasons.length !== 39) throw new Error('baseline is not 39');
const decisions = reasons.map(id => {
  const t = T[id]; if (!t) throw new Error(`no decision for ${id}`);
  const r = rec[id]; if (!r) throw new Error(`no record for ${id}`);
  return { id, name: r.name, source_reason: withheld[id], decision: t[0], canonical_id: t[1], evidence_url: t[2], checked: CHECKED, rationale: t[3] };
});
const pairs = { 'lx-pi-155': 'lx-pi-165' };
const extra = ['lx-jd-4157', 'lx-jd-4208', 'lx-jd-4199', 'lx-jd-4238', 'lx-pi-140', 'lx-pi-155', 'lx-pi-165', 'lx-pi-159', 'lx-pi-132', 'lx-pi-203', 'lx-pi-164'];
const snapshot = { checked: CHECKED, note: 'Fields copied from the CC0 / CC BY municipal datasets (dados.gov.pt) so tests need no network.', records: Object.fromEntries([...reasons, ...extra].map(id => [id, rec[id]])) };
const out = {
  checked: CHECKED,
  baseline: { commit: '6bc20bb', file: 'public/data/coverage.json', identical_to_working_tree_content: true, withheld_total: 39, note: 'v0.2.0 coverage.json and the 2026-12-15 coverage.json have the same JSON for all four sources. Live datasets re-downloaded on 2026-12-16 still contain all 39 IDs under the same names and pins. No missing or changed IDs.' },
  summary: decisions.reduce((a, d) => (a[d.decision] = (a[d.decision] ?? 0) + 1, a), {}),
  protected_distinct_play_areas: [{ ids: ['lx-pi-155', 'lx-pi-165'], name: 'Parque Infantil da Quinta da Granja', distance_m: 98, decision: 'stay_separate' }],
  excluded_confirmed: [{ id: 'lx-bib-310', name: 'APEDV', decision: 'stays_excluded', note: 'Not in the BLX family-area branch list; scripts/audit.mjs excludes it.' }],
  decisions,
};
writeFileSync(new URL('snapshot.json', here), JSON.stringify(snapshot, null, 1) + '\n');
writeFileSync(new URL('decisions.json', here), JSON.stringify(out, null, 1) + '\n');
console.log(out.summary);

# Plan 003 · Pushchair access · handoff

- **Starting commit:** `63a1797` plus the Plan 002 commit on branch `t3/place-evidence-review` (this commit follows it).
- **Owned files:** `workstreams/pushchair/` — `access.json`, `rule.mjs`, `build.mjs`, `pushchair.spec.mjs`, `playwright.config.mjs`, this file.
- **Dates:** checked 2026-12-16 (Europe/Lisbon). No site visits. No Google data.
- **IDs:** all 20 are published IDs unaffected by plan 002 (none is withheld, merged or restored). `cs-pi-30`, `cs-pi-34`, `cs-pi-41`, `lx-pi-165`, `lx-pi-180` are sibling records noted but not assessed separately.

## Sample (20)
Method and limits are in `access.json` → `sampling`. Cascais: 10 park complexes with structured operator pages. Lisbon: 10 destinations in large or well-known parks, one inclusive-playground case from the press, one park record. Not random; sample size measures effort only.

| Result | Count |
| --- | ---: |
| Checked | 20 |
| Entrance confirmed for pushchairs | 1 (`cs-pi-66`, 2013 notice) |
| Route to the play area confirmed | **0** |
| Pass the proposed filter | **0** |
| Generic ramp / accessibility icon only | 4 (`cs-pi-29`, `cs-pi-33`, `cs-pi-84`, `cs-pi-120`) |
| No access statement found | 13 |
| Surface documented (Cascais operator pages) | 7 (`cs-pi-66` sand, `-29` synthetic, `-33` sand, `-31` synthetic+bark, `-84` areão/bark/grass, `-85` sand, `-69` gravel) |

## Key findings
1. **Ribeira dos Mochos is entrance-only evidence.** The municipal notice (2013-10-17) states a ramp from Av. Infante D. Henrique for wheelchairs *and* prams, and a link to "Rua Franquelim Lamas" and Av. 25 de Abril with safe circulation for reduced mobility. It does not name the play area, slopes or path surface; the operator page puts the playground on Rua Franklin Lamas (spelled differently) with a sand surface. Under the lead's default rule it shows the label "Entrada com rampa, depois areia; percurso por confirmar" and does **not** pass the filter. This reverses today's single "pushchair entrance" listing in the UI only if the integration owner adopts the rule.
2. **Generic wording is common** on Cascais Ambiente pages ("Acesso por rampa", "Por rampa e escadas", "Acessibilidades: Sim"). None says pushchair. Never qualifies.
3. **Lisbon has no accessibility field** in the municipal datasets and no official pushchair statement was found for the nine Lisbon playgrounds or the Estrela park record. Jardim Sá da Bandeira (`lx-pi-107`): a 2024 press report (secondary) says a ramp was built at the entrance to the lift from the car park, designed for wheelchair users; equipment ramps are not routes. Entrance for pushchairs stays unknown.
4. Reference case outside the sample: Jardim do Arco do Cego (`lx-jd-4179`) municipal text says paths are flat and wheelchair-passable on the main routes, but its listed equipment is fitness and a dog park, so it is not a play destination and the text is not a play-area route.

## Sources consulted
- Primary: [Cascais notice 2013](https://www.cascais.pt/node/7941); Cascais Ambiente pages (parks: [Mochos](https://ambiente.cascais.pt/pt/espacos/parques-jardins/parque-urbano-da-ribeira-dos-mochos), [Alagoa](https://ambiente.cascais.pt/pt/espacos/parques-jardins/parque-quinta-da-alagoa), [Marechal Carmona](https://ambiente.cascais.pt/pt/espacos/parques-jardins/parque-marechal-carmona-0), [Morais](https://ambiente.cascais.pt/pt/espacos/parques-jardins/parque-morais), [Outeiro de Polima](https://ambiente.cascais.pt/pt/espacos/parques-jardins/parque-urbano-outeiro-polima), [Quinta de Rana](https://ambiente.cascais.pt/pt/espacos/parques-jardins/parque-urbano-quinta-rana), [Penhas](https://ambiente.cascais.pt/pt/espacos/parques-jardins/parque-urbano-das-penhas-do-marmeleiro), [Penedo](https://ambiente.cascais.pt/pt/espacos/parques-jardins/parque-do-penedo), [Oliveiras](https://ambiente.cascais.pt/pt/espacos/parques-jardins/jardim-das-oliveiras), [Cucos](https://ambiente.cascais.pt/pt/espacos/parques-jardins/parque-urbano-do-outeiro-dos-cucos), plus the matching `parques-infantis/` pages); Lisbon parks dataset text (`INF_DESCRICAO`); [Gulbenkian accessibility](https://gulbenkian.pt/en/the-foundation/accessibility/) ("parts of the Garden" accessible; no playground).
- Secondary: [Time Out, Sá da Bandeira, 2024-07-03](https://www.timeout.pt/lisboa/pt/noticias/o-cais-do-sodre-ganhou-um-parque-adaptado-para-todas-as-criancas-070324).
- **Unsuccessful searches:** Gulbenkian garden pushchair entrance/route; Parque Eduardo VII playground access (only a travel blog stating the central axis is paved and pram-usable with slope; not used, low quality); Jardim da Estrela playground access (nothing; TUR4all report not opened); Parque Tejo (nothing; renovated 2023 per press, further works reported for 2027 — details may change); CML list of inclusive playgrounds naming Campo Grande or Quinta das Conchas (none found; Jan 2024 council motion to assess all playgrounds, no results found). Not searched: Alvito, Quinta da Granja, Bela Vista, Passeio de Neptuno individually beyond the generic CML search; nothing phoned or emailed. Cucos match (`cs-pi-137`) is uncertain so no claim was assigned.

## Commands
- `node workstreams/pushchair/build.mjs` regenerates `access.json`.
- `npx playwright test --config workstreams/pushchair/playwright.config.mjs` → 11 passed.
- Main suite results are listed in the final handoff message / Plan 005 handoff.

## Acceptance checks
1. All 20 checked and reported with unsuccessful searches — **pass** (above; 7 with documented surface, 13 without an access statement, 1 entrance, 0 routes).
2. Entrance with unknown onward access — **pass** (fixture + `cs-pi-66`).
3. Blocked route — **pass** (fixture only: no real obstructed route was documented, so none is claimed).
4. Conflicting evidence — **pass** (fixture only: no real conflicting pair found; `cs-pi-33` ramp-and-stairs is mixed, not contradictory).
5. A generic ramp never qualifies — **pass** (4 real cases + fixtures).

## Proposed rules (decisions for the owner)
1. **Filter:** pass only if entrance AND route to the play area are confirmed with scope pushchair (or pushchair+wheelchair), no obstructed barrier, no conflict. Entrance-only is a label. Example: `{entrance: confirmed/pushchair, route: unknown}` → label `entrance_only`, filter false.
2. **Surface** is shown, never inferred, and does not by itself disqualify. Open question: should loose sand/gravel on the confirmed route block the filter? Proposed default: no, but always label it.
3. **Wheelchair-only evidence** (Sá da Bandeira) does not confirm a pushchair entrance.
4. **Source age:** the Ribeira dos Mochos notice is 13 years old. Proposal: show "confirmado em 2013" rather than a bare tick, and re-check yearly.
5. **Proposed bilingual labels** (≤75 characters; see `rule.mjs` `LABELS`):
   - entrance_only — PT: Entrada com rampa; percurso até ao parque infantil por confirmar / EN: Ramp at the entrance; route to the playground not confirmed
   - entrance_only_sand — PT: Entrada com rampa, depois areia; percurso por confirmar / EN: Ramp at the entrance, then sand; route not confirmed
   - route_confirmed — PT: Percurso com carrinho confirmado até ao parque infantil / EN: Pushchair route to the playground confirmed
   - obstructed — PT: Degraus ou obstáculo no percurso: não adequado a carrinhos / EN: Steps or a barrier on the route: not suitable for pushchairs
   - conflict — PT: Fontes contraditórias sobre o acesso; confirme no local / EN: Sources disagree about access; check on site
   - unknown — PT: Acesso com carrinho por confirmar / EN: Pushchair access not confirmed

## Integration notes
- Do not map any of these 20 places as passing the filter. Map only `cs-pi-66`'s entrance to `data/amenities.json` (already present as `stroller`), but the current amenity value says the entrance is usable; the new route fields (`route_to_play_area`, `surface`) are proposals and need agreed keys before UI work.
- Reproducible example: `node -e "import('./workstreams/pushchair/rule.mjs').then(m=>console.log(m.labelCode({entrance:{status:'confirmed',scope:'pushchair'},route_to_play_area:{status:'unknown'},barriers:[],surface:{status:'confirmed',kind:'sand'}})))"` prints `entrance_only_sand`.

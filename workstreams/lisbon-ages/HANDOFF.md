# Plan 005 · Lisbon age guidance · handoff

- **Starting commit:** `63a1797`; this commit follows the Plan 002 and 003 commits on branch `t3/place-evidence-review`.
- **Owned files:** `workstreams/lisbon-ages/` — `ages.json`, `bands.mjs`, `build.mjs`, `lisbon-ages.spec.mjs`, `playwright.config.mjs`, this file.
- **Dates:** checked 2026-12-16 (Europe/Lisbon). No Google data, no accounts, nothing sent to anyone.
- **IDs:** all 20 are published Lisbon playgrounds untouched by the plan 002 decisions (tested). Siblings noted but not assessed: `lx-pi-165` (same-name play area, separate), `lx-pi-164`, `lx-pi-202`, `lx-pi-231`.

## Result (be aware: negative)
| Measure | Count |
| --- | ---: |
| Playgrounds checked | 20 |
| With any age evidence | 4 |
| **Usable ranges (both bounds, primary, verified)** | **0** |
| Lower bound only, primary but **unverified** | 1 (`lx-pi-13`, "mais de dois anos") |
| Secondary-only / conflicting | 1 (`lx-pi-140` Alvito: Time Out 0-5 and 6-12 zones vs Michelin 3-14) |
| Family label without ages | 3 (`lx-pi-93` "todas as idades"; `lx-pi-140` municipal "várias faixas etárias"; `lx-pi-107` "todas as crianças") |
| No evidence found | 16 |

No Lisbon playground gets an age tag from this sample. The finding is a gap, not a bug: the municipal dataset has no age field, the park records only say "várias/diferentes faixas etárias" (also true for lx-jd-4129 Moinhos de Santana and lx-jd-4178 Serafina, not in the sample), and the pages that may carry ages are blocked to automated reading.

## Sources
- Read in full: Misericórdia parish notice on Jardim do Príncipe Real (2025-04-16); municipal park records (`INF_DESCRICAO`); Time Out report on Sá da Bandeira (2024-07-03).
- **Not readable by script:** `informacao.lisboa.pt` and `lisboa.pt` returned HTTP 403 to both curl and WebFetch. Two leads therefore rest on search-result excerpts only and are flagged `verified: false`: Mata de São Domingos de Benfica reopened playground "crianças com mais de dois anos" (`lx-pi-13`), and the "Parque Urbano do Alto do Duque" covered play park for ages 1-16 in four age areas (the former Aquaparque; probably published as `lx-pi-207`/`lx-pi-233`, but the match is **unconfirmed** and a third-party report says the project may be abandoned; no age assigned to any ID).
- Secondary excerpts, not opened in full: Time Out best-playgrounds list and a Michelin listing for Alvito.
- **Unsuccessful searches:** Lisbon municipal regulation setting a maximum age (none found; DL 379/97 is about safety, not an age limit; a 2009 law requiring entrance signs with age limits was mentioned in a press item but I did not read it); Espaço Lúdico Campo das Cebolas ages; Praça António Sardinha inclusive playground ages; Parque Gonçalo Ribeiro Telles age zones; Parque Infantil da Memória (Ajuda); Rua de Manhiça (Olivais); Jardim Constantino ages; JF Estrela Praça São João Bosco (swings/slides, no ages). Not searched individually: Campo Grande, Quinta das Conchas, Bela Vista, Parque Tejo, Quinta da Granja, Eduardo VII, Neptuno, Estrela, Praça João do Rio, Jardim Fernando Peça, Praça Rainha Santa, Parque Verde de Carnide beyond the generic searches above.

## Owner decision (2026-12-16): lenient overlap replaces the whole-band rule
The owner chose **lenient** age bands, one rule for every source including Cascais: a place or event appears under a chip if its documented range overlaps that chip at all. The shipped rule is `src/ages.mjs` (`bandsFor`), unit-tested in `tests/ages.spec.mjs`; the importer stores `ages` plus a language-neutral `ageNote` so the card shows the provider's wording. Consequences for this workstream:
- The whole-band rules 1 and 2 below are **superseded** for publication. `bands.mjs` (`bandsCovered`) is kept unchanged as a stricter diagnostic and its 13 tests still pass; it is not used by the importer.
- Rules 3–8 still govern what counts as evidence: only primary, verified ranges are applied, a family label is not a range, secondary or blocked-source leads (lx-pi-13, lx-pi-140, Alto do Duque) are **not applied**, and evidence applies to the named scope only.
- Result for Lisbon is unchanged: 0 usable ranges, so no Lisbon place gets an age. Under the lenient rule a future lower bound only (e.g. `lx-pi-13` "mais de 2 anos") would match toddler, preschool and school once verified from a primary page.
- The Cascais mapping is no longer grandfathered: 0–3 zone → baby, toddler; 3–12 zone → preschool, school.

## Superseded proposal: age-band semantics (`bands.mjs`)
Months are the internal unit; bands are half-open: baby [0,12), toddler [12,36), preschool [36,72), school [72,144).
1. A band qualifies only if a **primary, verified** range covers the **whole** band. Partial overlap = unknown for that band (kept as a diagnostic `bandsPartial`).
2. A missing bound = unknown: a maximum with no lower bound and a minimum with no maximum qualify nothing.
3. A range of the form "até/dos N anos" counts the whole last year only when the source states the maximum is inclusive; ambiguous = exclusive (conservative). "Mais de 2 anos" starts at 25 months.
4. Months are preserved (`6 to 36 months` → toddler yes, baby partial).
5. Two primary sources with different ranges for the same scope = conflict, nothing qualifies. Secondary sources (press, directories) are leads only.
6. A family label ("todas as idades", "várias faixas etárias", "Parque Juvenil") never qualifies a band.
7. School evidence (6-12) covers school only. Preschool needs a documented range reaching down to 3 years.
8. Scope: evidence applies to the named equipment/zone/play area only. Same-name siblings never inherit it.

Reproducible examples (each is a test in `lisbon-ages.spec.mjs`; node snippet: `import('./workstreams/lisbon-ages/bands.mjs')`):
- `{min:3y, max:12y inclusive both}` → `['preschool','school']`
- `{min:4y, max:8y}` → covered `[]`, partial `['preschool','school']`
- `{max:3y}` only → `[]`; `{min:6m, max:36m}` → `['toddler']`, partial `['baby']`
- `{min:6y, max:12y}` → `['school']`, never preschool.

## Integration conflicts to decide
- **Legacy Cascais mapping** (`importer`): "até 3 anos = Sim" → toddler, "até 12 anos = Sim" → school. Under rule 2 these have no lower bound and would qualify nothing, and "até 12" would also cover preschool/toddler if read as 0-12. Proposal: grandfather the Cascais mapping as is (the lead asked to preserve Cascais evidence and the hidden-unknown count) and apply the new rule to new Lisbon evidence only. Needs your decision; I did not test Cascais data.
- Whether `lx-pi-13` (>2 years) may be used after someone reads the municipal page manually. Even then it qualifies nothing under rule 2 until a maximum is found.

## Commands and results
- `node workstreams/lisbon-ages/build.mjs` regenerates `ages.json`.
- `npx playwright test --config workstreams/lisbon-ages/playwright.config.mjs` → 13 passed (one of my own expectations was wrong on first run — 6-36 months does cover the whole toddler band — and was corrected in the test, not the rule).
- Plan 002 config → 8 passed. Plan 003 config → 11 passed. Main suite `npx playwright test` → 18 passed (tests/app, audit, community specs). `npm ci` completed (pre-existing npm audit warnings).

## Acceptance checks
1. Number checked / number with usable ranges: 20 / 0 — **reported**.
2. Overlapping bands — **pass** (test). 3. Maximum with no lower bound — **pass**. 4. Months-only range — **pass**. 5. Conflicting sources — **pass** (fixture; one real conflicting secondary pair, Alvito, shown). 6. Family label without ages — **pass** (real: `lx-pi-93`, `lx-pi-140`, `lx-pi-107`). 7. School evidence never qualifies preschool — **pass**.

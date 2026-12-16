# 003 · Verify pushchair access

**P1 · Completed · 16 December 2026** · [Plan index](README.md) · [Handoff](../workstreams/pushchair/HANDOFF.md)

20 destinations checked. Owner kept verified entrances eligible. Route and surface remain separate. Only one entrance documented.

Help families distinguish a usable entrance from a continuous route to the play area. Use [existing evidence](../docs/amenities.md) for Ribeira dos Mochos as the first regression case.

## Ownership and output

Work in `workstreams/pushchair/`. Write `access.json` with place ID, entrance name, entrance status, route status, surface, barriers, evidence per claim and checked date. Include a short handoff and a Playwright spec in this folder. Leave shared production files to the integration owner.

## Tasks

1. Select ten published play destinations in each municipality. Prefer popular park complexes with documented facilities. Record how the sample was selected.
2. Match operator directions and municipal access descriptions to the exact entrance. Capture any detours or steps. Keep the entrance, route and final surface separate.
3. Mark each segment confirmed, obstructed or unknown. Do not infer access from a map pin, a photograph or a generic accessibility icon.
4. Propose short PT and EN wording for partial access, including the case of a ramp followed by sand.

## Acceptance checks

Report all 20 checks, including unsuccessful searches. Test an entrance with unknown onward access, a blocked route and conflicting evidence. Confirm that a generic ramp alone never qualifies a place for the pushchair filter.

## Integration handoff

Map only verified entrances to data/amenities.json. Agree any new route fields and bilingual labels before adding them to the UI.

# Architecture

```
dados.gov.pt (CKAN) ─┐
Agenda LX (WP REST) ─┼─> scripts/import.mjs ─> public/data/{places,events,coverage}.json
                     │                                   │
IPMA forecast ───────┼── (browser, at runtime)           ▼
                     └────────────────────────> Astro static build ─> dist/ ─> GitHub Pages
```

## Future hosting option

GitHub Pages and the combined static JSON files remain the delivery path for [Amadora](../plans/009-municipality-expansion.md#delivery-on-github-pages). [Plan 010](../plans/010-cloudflare.md#resume-here) defers two separate decisions. Cloudflare Workers Static Assets could serve the existing build if hosting needs change. A private D1 database could later feed the same exports if editing and review require shared storage. Either change can be evaluated independently.

## Data pipeline (`scripts/import.mjs`)
- **Places** (4 sources, resolved per dataset slug through CKAN because file names change): Lisbon playgrounds `parques-infantis`, Cascais playgrounds `parques-infantis-3`, Lisbon parks `jardins-parques-urbanos`, Lisbon libraries/archives `bibliotecas-arquivos-e-centros-de-documentacao`.
- **Events**: Agenda LX WordPress REST API, pages 1–12, keeping only audiences `criancas`, `familias`, `bebes`.
- **Age tags (lenient overlap, owner decision 2026-12-16)**: one rule for every source, in `src/ages.mjs` (`bandsFor`). A place or event appears under an age chip if its documented age range overlaps that chip at all. Bands are half-open in months: baby [0,12), toddler [12,36), preschool [36,72), school [72,144). A missing minimum counts as 0 and a missing maximum as open; no range at all is unknown and never matches a chip. The importer stores `ages` (band keys) plus an optional language-neutral `ageNote` so the card can show the provider's own wording in PT and EN.
  - Cascais: the dataset splits each playground into a 0–3 zone (`faixas_etarias_ate_tres_anos` = "Sim" → `baby`, `toddler`) and a 3–12 zone (`faixas_etarias_ate_doze_anos` = "Sim" → `preschool`, `school`). Both → all four. `ageNote` = `{ source: 'cascais', zones: ['upto3', 'upto12'] }`. This is our reading of the field names as zones, not a quoted range; the card says "zona até 3 anos" / "zona até 12 anos", which are the provider's field labels.
  - Agenda LX: audience `bebes` → `baby`; no other age is inferred. Lisbon places carry no age data and stay unknown (the plan 005 sample found no usable range).
- **Setting**: libraries are `indoor`; parks and playgrounds are outdoor; events are unknown.
- **Safety**: 3 retries with backoff and 20 s timeouts. A failed source or a drop below 50% triggers fallback to the local snapshot. On a fresh Actions runner the committed files can predate the latest deployment. [Recovery across runs](../plans/009-municipality-expansion.md#recovery-across-scheduled-runs) is planned. `coverage.json` records per-source status, counts and the run time, and is linked from the footer.
- The [audit](audit.md) filters candidates before publication. Source counts and withheld IDs are available in coverage.json. The eligibility rules also apply to fallback records. Failed event pages retain the committed snapshot.
- At build time, scripts/community.mjs validates [facility evidence](amenities.md) and [approved comments](moderation.md) against the published IDs. These data are embedded in the HTML. Runtime requests never send drafts to a server. Drafts live in a module-level in-memory map, so they survive list re-renders but not a reload, and are never written to `localStorage`. `places.json` and `events.json` load independently; a failed file shows an error and a retry button only on its own tab. Optional email opens the visitor's mail client.

## Front end (`src/pages/index.astro`)
- Single page, static output, client-side script. Display playgrounds before parks and libraries, prioritising more documented amenities within each type. Geolocation orders by distance. Facility filters combine with AND and require affirmative evidence. State: tab (places/events), indoor toggle, age chips, category/municipality/date selects, search, near-me sort (geolocation, optional), map toggle, favourites filter, pagination of 40.
- Map: Leaflet, circle markers (teal outdoor, orange indoor). Directions open Google Maps URL links.
- Weather: IPMA daily forecast for Lisbon; when `precipitaProb >= 50` a banner offers the indoor filter. Otherwise a maximum of at least 28 °C can suggest shade. Only today’s Lisbon forecast is used.
- Theme: follows the system, with a manual ◐ override stored in `localStorage` (`pp:theme`; ages, favourites and language use the `store` helper) and applied by an inline head script to avoid a flash. CSS uses variables and `:root[data-theme]`.
- i18n: PT/EN dictionaries inline; default from `navigator.language`.

## Deployment
`refresh.yml`: job `refresh` (checkout, `npm ci`, import, build, upload Pages artifact), then job `deploy` (`actions/deploy-pages`). Pages is configured with `build_type: workflow`. Astro config sets `site` and `base: /pequenos-passos/`. If a custom domain is added, change `base` to `/` and update the test URLs.

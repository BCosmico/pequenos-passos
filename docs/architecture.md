# Architecture

```
dados.gov.pt (CKAN) ─┐
Agenda LX (WP REST) ─┼─> scripts/import.mjs ─> public/data/{places,events,coverage}.json
                     │                                   │
IPMA forecast ───────┼── (browser, at runtime)           ▼
                     └────────────────────────> Astro static build ─> dist/ ─> GitHub Pages
```

## Data pipeline (`scripts/import.mjs`)
- **Places** (4 sources, resolved per dataset slug through CKAN because file names change): Lisbon playgrounds `parques-infantis`, Cascais playgrounds `parques-infantis-3`, Lisbon parks `jardins-parques-urbanos`, Lisbon libraries/archives `bibliotecas-arquivos-e-centros-de-documentacao`.
- **Events**: Agenda LX WordPress REST API, pages 1–12, keeping only audiences `criancas`, `familias`, `bebes`.
- **Age tags**: Cascais `toddler` only if `faixas_etarias_ate_tres_anos` = "Sim"; `school` only if `faixas_etarias_ate_doze_anos` = "Sim". Lisbon sources carry no age data.
- **Setting**: libraries are `indoor`; parks and playgrounds are outdoor; events are unknown.
- **Safety**: 3 retries with backoff and 20 s timeouts. If a source fails or returns under 50% of its previous record count, the previous data is kept. `coverage.json` records per-source status, counts and the run time, and is linked from the footer.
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

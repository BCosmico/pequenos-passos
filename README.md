# Pequenos Passos — family outings in Portugal

Planning draft · 12 December 2026

Help parents and carers find places to play, easy walks, activities, events and classes for babies through age 12. A parent should be able to answer “What can we do indoors near us this Saturday with a baby and a six-year-old?” and understand any limitations before leaving.

[Source audit and automation](docs/sources.md) · [Listing standards](docs/listings.md) · [Costs, revenue and risks](docs/budget.md)

## Product decisions

- Free mobile website, installable on a home screen. No account required. AI agents develop and maintain the product. No new spending or paid runtime AI dependency.
- Portugal is the target. Begin in the Lisbon metropolitan area with **Lisbon municipality and Cascais**. Both have usable playground data. Lisbon also has events and routes. Show coverage per category and municipality, including gaps. Expand when sources support it.
- Launch is bilingual: European Portuguese and English, switchable in the header. Working brand name: **Pequenos Passos** ("little steps"), still to be checked for trademark and domain availability.
- Aim for unattended routine updates. If no one is available to resolve exceptions, withhold uncertain claims and show partial coverage. A successful download does not verify physical conditions.
- Keep discovery free. Test revenue only after the directory proves useful. No sponsorship can change eligibility or organic ranking.

## First release

1. Choose a municipality or neighbourhood, or request nearby results. Calculate straight-line distance on the device. Offer the same filters when permission is denied.
2. Browse places, walks, scheduled events and classes. Give **Indoor** a prominent one-tap filter across places and activities. Distinguish outdoor, mixed and unknown. A covered terrace alone does not qualify.
3. Filter by baby, toddler, preschool and school age through 12, or use exact ages for provider restrictions. For multiple ages require a suitable option for each at the destination. Show when siblings would need separate activities. Do not equate “family” with “suitable for infants”.
4. Offer today, tomorrow, weekend and date selection in Europe/Lisbon time. Filter for free entry, booking, pushchair access, toilets, changing facilities and shade where evidence exists. Show unknowns explicitly on detail pages.
5. Explain matches, dates, cost basis, restrictions, walking surface, steps and sources. Link to the provider for booking and cancellations. Show entrance or approximate location, external directions, local saves, sharing and an error report link.

No public reviews, child profiles, payments, generated routes, live occupancy or native app releases in this phase.

> Agents: start with `AGENTS.md`; architecture in `docs/architecture.md`, operations in `docs/runbook.md`.

## Technical plan

| Component | Proposed choice |
| --- | --- |
| Site | Astro, TypeScript, responsive CSS, web app manifest and icons. Static listing pages and small regional JSON indexes. Keep event data fresh on reopening. |
| Imports | Node.js and TypeScript adapters for JSON and GeoJSON, Zod schemas, deterministic Portuguese labels and date handling. Preserve IDs and evidence separately from presentation. |
| Delivery | Private Git repository, scheduled GitHub Actions on standard Linux, Cloudflare Pages free subdomain. Build only on relevant changes or expiry. Keep a last known good release for rollback. |
| Search | Client-side filtering and distance calculations. Use external map links. Split by municipality as the index grows. Defer a hosted database and paid map tiles. |
| Quality | Vitest for eligibility, import and expiry rules. Playwright for mobile flows and regression checks. Check screen readers, keyboard access and actual phones before release where available. |

## Delivery plan

Provisional 4–6 week pilot target assuming existing agent access, timely source fixes and no procurement. Re-estimate after the first repeat import. Dates depend on source quality and agent availability.

| Stage | Work and completion test |
| --- | --- |
| Week 1 · Evidence | Repeat the [feed checks](docs/sources.md), document attribution and build a 20-example test set including indoor venues, classes, dated activities, walks and ambiguous records. Count missing evidence. |
| Week 2 · Prototype | Build a mobile search-to-directions flow. Test rainy-day, mixed-age, free weekend, pushchair and location-denied scenarios. A strict filter must never silently broaden. |
| Weeks 3–4 · Automation | Add import validation, deduplication, source status, event expiry, regional indexes and rollback. Simulate an empty feed, missing event page, cancellation and daylight-saving transition. |
| Weeks 5–6 · Pilot | Run seven days of unattended updates. Target ten confirmed indoor choices, five upcoming family sessions including a class and two sourced walks across the pilot area. Publish actual gaps. If a target is missed, mark that category as limited and prioritise its sources. |
| After launch | Ask five carers to choose an outing. Aim for four to find a suitable match in two minutes. Track repeat use, reported inaccuracies and unresolved imports. Expand municipality by municipality before national promotion. |

## Still open

Confirm Portuguese-only or bilingual launch, any priority neighbourhoods, and whether the owner can occasionally review exceptions. Default to Portuguese, both pilot municipalities and automatic withholding when review is unavailable. The first implementation milestone is a repeatable import with a coverage report. No deployment, scheduling or ad account setup has taken place.


## Status · 12 December 2026

Decided: bilingual, working brand, interactive map, weather-aware indoor suggestion (IPMA, Lisbon), ages saved on device only.

Built and tested (8 Playwright tests on a phone viewport):

- `npm run import` pulls Lisbon/Cascais playgrounds, Lisbon parks and libraries, and family events from Agenda LX into `public/data/`, with `coverage.json` reporting per-source health. A failed or shrunken source keeps its previous data.
- `npm run build` produces the static installable site. `npm test` runs the browser tests.
- Strict filters: a selected age needs positive evidence; unknowns are hidden and counted, never guessed. Indoor shows only venues flagged indoor. Events never inherit an indoor tag.
- `.github/workflows/refresh.yml` runs import and build twice daily. Deployment is not wired up: it needs the owner to create a free Cloudflare Pages project and API token.

Known gaps: only Cascais playgrounds carry age data, so Lisbon age searches return little. The 186 libraries and archives include venues with no children's programme and are labelled as unconfirmed. Genuine indoor play venues (soft play, museums with family programmes) have no open feed yet and are the next research item. Events cover Lisbon only. Map tiles use the public OpenStreetMap server, fine for a pilot but not for heavy traffic. IPMA weather is Lisbon only.

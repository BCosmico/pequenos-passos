# Pequenos Passos — family outings in Portugal

[Open the site](https://bcosmico.github.io/pequenos-passos/) · v0.12.2 · 2 January 2027

[Parallel work plans](plans/README.md) · [Agent coordination](docs/agents.md) · [Publication audit](docs/audit.md) · [Amenities](docs/amenities.md) · [Moderation](docs/moderation.md)

## Status

[Plan 017](plans/017-events-nationwide.md#resume-here) took events to the whole country in v0.10.0 (live on 2 January 2027): 295 events in 63 municipalities from Agenda LX, Agenda Porto, the Lisbon Metropolitan Area, Viral Agenda and 28 council feeds, with a district and municipality choice. [018](plans/018-more-event-sources.md#resume-here) added CCB, Serralves, Museu do Oriente and Casa da Música in v0.11.0 (live on 2 January 2027: 308 events). [019](plans/019-places-nationwide.md#resume-here) adds 4580 places from OpenStreetMap across the other municipalities in v0.12.0, loaded by district (live on 2 January 2027) and marked as not visited (not published yet).

[Plan 016](plans/016-coverage.md#resume-here) gives Lisbon, Cascais, Amadora and Oeiras the same kinds of place in v0.9.0: parks, libraries and museums, plus toy libraries and animal visits where a reusable source lists one. The list grew from 551 to 734 places.

[Plan 014](plans/014-osm-places.md#resume-here) adds 19 playgrounds in Oeiras, 16 in Lisbon and five in Amadora. The 551-place release snapshot includes 60 reviewed OpenStreetMap rows, available with their attribution and licence in the [data extract](public/data/odbl-extract.json). Oeiras and Amadora have no local forecast.

[Plan 013](plans/013-real-photos.md#resume-here) adds 28 local photos and visible credits to 37 Lisbon cards. Playground cards label views of the surrounding park. The default list puts photos first until a search, location or filter is active. The [contact sheet](workstreams/place-photos/contact-sheet.html) shows the approved images.

GitHub Pages remains the host. [009 · Amadora expansion](plans/009-municipality-expansion.md) shipped in v0.3.0 on 17 December 2026. It adds a reviewed catalogue (`data/catalogue/`) with evidence per field and 20 Amadora playgrounds from OpenStreetMap (ODbL). Refreshes now recover from the last verified deployment. [011 · Place thumbnails and photo links](plans/011-place-images.md#resume-here) adds local illustrations, external Maps searches and a build-time Lisbon forecast. Live Maps destination checks remain open. [010 · Cloudflare hosting and D1](plans/010-cloudflare.md#resume-here) is deferred. See the [ads review](docs/sources.md#advertising-review) before monetisation.

[012 · Filter summary and events strip](plans/012-filter-summary.md#resume-here) replaces the Locais and Eventos tabs with one page after user feedback: a filter sentence that opens a panel, a strip with this week's events, then places. Released as v0.5.0 on 1 January 2027.

[Plan 015](plans/015-ads-readiness.md#resume-here) brought DWD weather, OpenFreeMap, bilingual privacy and credits pages, and portable hosting in v0.8.0. Ads are off. Turning them on needs the owner steps.

[008 · Cloud moderation](plans/008-cloud-moderation.md#resume-here) supersedes 001. Live intake remains unconfirmed. Plans 002–007 are complete.

Deployed 16 December 2026 at [21c501c](https://github.com/BCosmico/pequenos-passos/actions/runs/49801535351). The [indoor evidence review](workstreams/indoor/recheck.md) distinguishes individual activities from mixed venues. Cascais event searches link to the municipal children’s agenda. The owner dropped permission requests on 1 January 2027.

The mobile site runs on GitHub Pages in Portuguese and English. The council feeds account for 491 of the 551 places in the release snapshot. The audit withheld 208 candidates including the APEDV entry. On 16 December 2026 two Lisbon parks were restored through an explicit ID allow-list, four duplicate IDs were merged with a favourites alias map, and Ribeira dos Mochos was recorded as "entrance confirmed, route not confirmed" (plans 002 and 003; see `docs/audit.md` and `docs/amenities.md`). The 15 published BLX venues have evidence of a family space. Specific sessions and ages need separate confirmation. Plan 007 mobile findings are fixed in the app (independent data loading, drafts kept across list updates, AA brand contrast, named favourite buttons, a clear-filters action, a map-tile notice); remaining items are listed in `workstreams/mobile-quality/findings.md`.

Age chips use a lenient overlap rule (owner decision, plan 005): a place appears if its documented age range overlaps the chip at all, and the card shows the provider's own wording ("Idades (segundo a Câmara de Cascais): zona até 3 anos · zona até 12 anos"). Only Cascais has age data (58 of 142 playgrounds); Lisbon places stay unknown and are hidden and counted when an age is chosen. See `docs/architecture.md`.

Four filters use dated evidence for parking, shade, pushchair entrances and cafés or kiosks. 52 observations cover 44 listings. Facts from Cascais council websites were removed in v0.8.0 because their terms do not allow the reuse, so no place currently qualifies for the pushchair filter and it is not shown. Playgrounds appear first by default. DWD forecasts can suggest indoor venues or shade. Saved ages, favourites, theme and language stay on the device.

Visitors can write, copy and share notes. A public contact address enables draft emails. Only approved comments from the reviewed file appear on cards. No mailbox or AI moderation service is provisioned by this build.

Run `npm ci`, `npx playwright install chromium` and `npx playwright test`. Use `npm run dev` for local work. The workflow refreshes and deploys twice daily and on pushes to main.

## Product roadmap

Help parents and carers find places to play, easy walks, activities, events and classes for babies through age 12. A parent should be able to answer “What can we do indoors near us this Saturday with a baby and a six-year-old?” and understand any limitations before leaving.

[Source audit and automation](docs/sources.md) · [Listing standards](docs/listings.md) · [Costs, revenue and risks](docs/budget.md)

## Product decisions

- Free mobile website, installable on a home screen. No account required. AI agents develop and maintain the product. No new spending or paid runtime AI dependency.
- Portugal is the target. Begin in the Lisbon metropolitan area with **Lisbon municipality and Cascais**. Both have usable playground data. Lisbon also has events and routes. Show coverage per category and municipality, including gaps. Expand when sources support it.
- Launch is bilingual: European Portuguese and English, switchable in the header. Working brand name: **Pequenos Passos** ("little steps"), still to be checked for trademark and domain availability.
- Aim for unattended routine updates. If no one is available to resolve exceptions, withhold uncertain claims and show partial coverage. A successful download does not verify physical conditions.
- Keep discovery free. Test revenue only after the directory proves useful. No sponsorship can change eligibility or organic ranking.

## Pilot targets

1. Choose a municipality or neighbourhood, or request nearby results. Calculate straight-line distance on the device. Offer the same filters when permission is denied.
2. Browse places, walks, scheduled events and classes. Give **Indoor** a prominent one-tap filter across places and activities. Distinguish outdoor, mixed and unknown. A covered terrace alone does not qualify.
3. Filter by baby, toddler, preschool and school age through 12, or use exact ages for provider restrictions. For multiple ages require a suitable option for each at the destination. Show when siblings would need separate activities. Do not equate “family” with “suitable for infants”.
4. Offer today, tomorrow, weekend and date selection in Europe/Lisbon time. Filter for free entry, booking, pushchair access, toilets, changing facilities and shade where evidence exists. Show unknowns explicitly on detail pages.
5. Explain matches, dates, cost basis, restrictions, walking surface, steps and sources. Link to the provider for booking and cancellations. Show entrance or approximate location, external directions, local saves, sharing and an error report link.

No automatic publication of reviews, child profiles, payments, generated routes, live occupancy or native app releases in this phase.

> Agents: start with `AGENTS.md`; architecture in `docs/architecture.md`, operations in `docs/runbook.md`.

## Technical plan

| Component | Proposed choice |
| --- | --- |
| Site | Astro, TypeScript, responsive CSS, web app manifest and icons. Static listing pages and small regional JSON indexes. Keep event data fresh on reopening. |
| Imports | Node.js and TypeScript adapters for JSON and GeoJSON, Zod schemas, deterministic Portuguese labels and date handling. Preserve IDs and evidence separately from presentation. |
| Delivery | Public Git repository, GitHub Actions and GitHub Pages under /pequenos-passos/. |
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

## Open questions

Brand and domain availability, additional indoor play venues, classes, age evidence outside Cascais, accessible routes, events outside Lisbon remain open. See [next work packages](docs/agents.md).

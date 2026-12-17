# 010 · Cloudflare hosting and D1

P2 · Deferred · Unassigned · 17 December 2026

## Resume here

Keep GitHub Pages and the current refresh workflow. Skip this plan during routine implementation of pending plans until the owner explicitly reopens it. [Amadora](009-municipality-expansion.md#resume-here) can ship independently. Plan 008 retains ownership of moderation.

When reopened, identify the actual constraint. Revisit hosting before commercial launch or if Pages limits affect delivery. Consider D1 if multiple editors need private shared records or file-based review becomes unreliable. Compare each option with keeping the current setup. If neither solves a present problem, stay on Pages.

Documentation only at `217a499`. No accounts, infrastructure, migrations, production tests or deployments performed. Obtain explicit approval before provisioning, uploading data, publishing, changing domains or activating ads. Keep spend at €0 unless the owner revises the budget.

## Option A · Serve the existing site on Cloudflare

1. Recheck [GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits), [Cloudflare terms](https://www.cloudflare.com/terms/), [static asset pricing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) and [production domain guidance](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/). Resolve domain cost and suitability before cutover.
2. Build the same approved snapshot locally. Serve Astro's static output with Workers Static Assets in an authorised trial. Keep the existing refresh schedule and one publisher per target. Browser searches, filters and map views read static JSON without invoking a Worker or D1. Split files only if measured load times justify it.
3. Check relative URLs, manifest, icons, installability, deep links, caching and update freshness. A different origin cannot read existing localStorage. Before moving users, test a voluntary local export/import for favourites and preferences, including private mode and invalid files. Keep the original URL available during transition.

## Option B · Manage the catalogue in private D1

1. Prototype locally with synthetic fixtures. Model sources, original IDs, stable app IDs and aliases, listings, evidence, licence scope, review decisions and revisions. Keep personal submissions and moderation records outside this catalogue. Private storage grants no reuse rights.
2. Recheck [D1 quotas](https://developers.cloudflare.com/d1/platform/limits/) and [pricing](https://developers.cloudflare.com/d1/platform/pricing/). Estimate storage and rows read and written per refresh. Stay on free plans, disable paid upgrades and stop on quota errors. Use a scoped automation credential in protected CI secrets. Never expose database access to browsers.
3. Compare a staged import with the current catalogue. Make repeat runs idempotent. Validate per-source candidate and eligible counts, retaining previous data on errors or drops below 50%. Export only approved fields and permitted records to the current places, events and coverage formats. Test that rejected records and private notes cannot leak through reports or logs.
4. Run both pipelines against the same snapshot before switching authority. Reconcile IDs, aliases, counts, credits and filter results. Keep a single authoritative writer. Test private backup and restore, including changes made since the last export.

## Release and recovery

- For either option, run `npm run build` and `npx playwright test`. Verify PT/EN mobile behaviour, refresh failure handling and the existing GitHub Pages subpath. Test the proposed production address separately before switching traffic.
- Simulate a failed deployment and an unavailable database. Serve the last verified static snapshot, pause the failing writer and restore the previous workflow or host. Reconcile later edits before resuming imports.
- Hosting approval does not enable ads. Before monetisation, resolve the [source review](../docs/sources.md#advertising-review), weather, map tiles, privacy, consent and provider restrictions. Keep paid placements labelled and organic ranking independent. Do not collect card details on free Cloudflare properties.

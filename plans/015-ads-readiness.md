# 015 · Ready for ads

P1 · Local release candidate, waiting for owner approval · 1 January 2027

## Resume here

The local v0.8.0 candidate is on `dev-team/ads-readiness-7e2a`. It includes everything released up to v0.7.1 (photos, OpenStreetMap places, simpler cards). Ads and the Cloudflare deployment job default to off. On 1 January 2027 the full suite passed (430 passed, 2 skipped) and the ads-on browser tests passed with a fake Google script. Nothing is pushed. The plan index check by the `project-plans` audit is unavailable because the index is unmanaged.

See the [licence audit](../workstreams/ads-readiness/audit.md), the [owner guide](../workstreams/ads-readiness/owner-guide.md) and the [screenshots](../workstreams/ads-readiness/screenshots/). The independent review flagged photo evidence, the murmurhash-js notice and ad layout shifts. The photo register now links to the prior full-resolution checks, the MIT notice is included, and an empty slot in the viewport closes once it leaves view.

Since v0.7.1 cards no longer show the amenity facts, which now only drive the filters. The owner reviews the privacy page, decides whether to retain the 18 Cascais observations in an ads-off release, and approves any release. A separate decision covers account setup, hosting, consent and ads. With ads enabled, the build filters out all 35 uncleared observations.

## Goal

After this plan, turning ads on is an owner decision plus a few account steps, with no open licence or privacy problem in the code. The result ships with **ads off** and behaves like today's site.

## Findings (checked 1 January 2027)

| Topic | Today | Finding | Decision |
| --- | --- | --- | --- |
| Council data | CC0 and CC BY | Commercial use allowed. CC BY needs the source, licence link and a note of changes | Complete the credits (S1, S4) |
| Weather | IPMA | [Terms](https://api.ipma.pt/#legal) exclude profit-making use | Replace with DWD (S2) |
| Map background | `tile.openstreetmap.org` | [Policy](https://operations.osmfoundation.org/policies/tiles/): limited capacity, access can be blocked without notice | Use OpenFreeMap (S5) |
| Hosting | GitHub Pages | [Terms](https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features) exclude running an online business. Ads are not named, so this is a grey area. `ads.txt` must sit at the domain root, and ours returns 404 because the site lives in a sub-path | Make the build portable (S3). The owner moves it before ads |
| Consent | No ads, no tracking | Google [requires a certified consent tool](https://support.google.com/adsense/answer/13554116?hl=en) for personalised ads in the EEA. Its own Privacy & messaging tool is certified | Prepare it, switched off (S6) |
| Privacy notice | One footer line | Nothing explains storage, location or third parties | Add a page (S4) |

Weather options compared:

- **DWD MOSMIX — chosen.** Germany's weather service publishes station forecasts under [CC BY 4.0](https://www.dwd.de/EN/service/legal_notice/legal_notice.html). Lisbon station 08579 answered with rain probability and maximum temperature. No key or identification needed.
- MET Norway — CC BY and free, but it returned no rain probability for Lisbon, and it requires contact details in every request.
- Open-Meteo — the free service is non-commercial only.

[OpenFreeMap](https://openfreemap.org/) allows commercial use, sets no view limit and needs no key. It offers no uptime guarantee.

## Frozen contracts

**Sources.** `src/sources.mjs` is the only place that describes a source: `{ id, publisher, title, url, licence, licenceUrl, changes: { pt, en } }`. It covers Lisbon playgrounds, parks and libraries, Cascais playgrounds, Agenda Cultural de Lisboa, OpenStreetMap places, DWD and the map. The footer and the credits page both read it.

**Forecast.** `forecast.json` keeps its shape, so the page logic stays the same: `{ fetchedAt, source: "dwd-mosmix-08579", issued, data: [{ forecastDate, precipitaProb, tMax }] }`.

- Source: `https://opendata.dwd.de/weather/local_forecasts/mos/MOSMIX_L/single_stations/08579/kml/MOSMIX_L_LATEST_08579.kmz`, fetched during the build only.
- `precipitaProb` is `Rh02` at the 18 UTC step: the chance of more than 0.2 mm from 06 to 18 UTC.
- `tMax` is `TX` at 18 UTC, minus 273.15, rounded to one decimal.
- A missing value is left out, never set to 0. Any failure gives `{ fetchedAt: null, data: [] }` and no banner, as now.
- Unzip with Node's own `zlib`. Cap the download and unpacked size. Add no dependency.

**Public settings at build time.** None of them is a secret.

| Variable | Default | Effect |
| --- | --- | --- |
| `SITE_URL`, `BASE_PATH` | today's values | Address and sub-path of the build |
| `PUBLIC_ADSENSE_CLIENT` | empty | Empty means no ad code, no ad space, no Google request and no `ads.txt` |
| `PUBLIC_ADSENSE_SLOT` | empty | Both values are needed to show the ad |

An invalid value fails the build. Accept only `ca-pub-` plus 16 digits, and a numeric slot.

## Ad rules

1. One ad, after the sixth place card, labelled "Publicidade" / "Advertisement". It has reserved height so nothing jumps. Never beside directions, favourites or filters, and never styled like a place.
2. Ads never change the order of places. Results come first.
3. Ask for **non-personalised ads** only. The consent tool is still required, because these ads also use storage on the device.
4. Never pass ages, favourites, location, search text or filters to an ad. The page address must not contain them either.
5. "No" must be as easy as "Yes". A "Privacidade e cookies" / "Privacy and cookies" link reopens the choice. Refusing never limits the site.
6. Google's tag loads the consent message itself, so Google receives the visitor's IP address before they choose. The privacy page must say so once ads are on. If the owner rejects that, use another certified tool.
7. The site is for parents and is not directed at children. The owner confirms this in AdSense and blocks sensitive categories such as gambling and alcohol.

## Execution slices

| ID | Goal | Files | Depends on | Tier | Done check |
| --- | --- | --- | --- | --- | --- |
| S1 | Source list, and an audit of everything published: amenity evidence, library notes, event fields, thumbnails, fonts. Record the licence or basis and any item to remove | `src/sources.mjs`, `workstreams/ads-readiness/audit.md`, `tests/sources.spec.mjs` | — | mid | Every published `source` has an entry. No unresolved item is hidden |
| S2 | DWD forecast to the contract, with a saved sample file | `scripts/forecast.mjs`, `tests/forecast.spec.mjs`, `tests/fixtures/` | — | small | Tests pass offline. One live run returns today or tomorrow |
| S3 | Portable build, `ads.txt` generation, and a Cloudflare Pages deploy job that stays off | `astro.config.mjs`, `scripts/`, `.github/workflows/`, `docs/hosting.md` | — | mid | Default output matches today. A root-path build passes a smoke test |
| S4 | Privacy and credits pages in PT and EN. Footer and card credits linked | `src/pages/`, `index.astro` | S1, 013 cards | mid | No IPMA credit left. Links work from both paths |
| S5 | OpenFreeMap through MapLibre inside the current Leaflet map, loaded only when the map opens | `index.astro`, `package.json` | S4 | mid | No map request before opening. Pins, popups and failure notice still work |
| S6 | Ad space and consent link, off by default, tested with a fake Google script | `src/ads.ts`, `index.astro` | S4 | mid | Without an ID the built site contains no Google ad code |
| S7 | Independent review of licences, privacy claims, consent, accessibility and the off switch | read-only | S5, S6 | mid, not an author | Findings with reproduction, or none |
| S8 | Fix, integrate, update docs, run the full suite, prepare the owner steps | docs, plans, version files | S7 | planner | Acceptance below |

S1, S2 and S3 can run in parallel. `index.astro` has one writer at a time: 013 first, then S4, S5 and S6 in order.

## Tests

- No request leaves the site on load, with default settings. Opening the map contacts only `tiles.openfreemap.org`.
- Nothing in the code, data or interface still uses IPMA or `tile.openstreetmap.org`.
- Every published `source` has a publisher, licence link and description of changes in both languages.
- Forecast: normal file, missing value, missing today, corrupt zip, oversized file, timeout and summer time.
- Ads off: no script, space, label or `ads.txt`. Ads on with a fake script: one labelled ad after the sixth card, no layout shift, no user data in the call, and the consent link works.
- Ads on, script blocked: the page works and the empty space closes.
- Build and links work at `/pequenos-passos/` and at `/`.
- Map with no WebGL or no network: the notice appears and the list still works.
- PT and EN, light and dark, 320, 360 and 412 px, and keyboard only.

## Acceptance

- [ ] Every source in the app allows commercial use, or its use is removed. The audit shows the evidence.
- [x] Credits name the source, licence and changes in PT and EN.
- [ ] The privacy page matches what the built site does. The owner has read it.
- [x] With default settings there is no ad code and no change to the address.
- [ ] Build and the full Playwright suite pass. Independent findings are resolved or recorded.
- [x] `docs/sources.md`, `architecture.md`, `runbook.md`, `budget.md`, `public/data/LICENCE.md`, `README.md`, `AGENTS.md` (rules 3 and 4, and known gaps) and the index are updated.
- [ ] The owner approved the release. The candidate version is v0.8.0, after v0.7.0.

## Owner steps after the code is ready

The team prepares a short guide. Only the owner can do these:

1. **Approve the release** with ads off. This alone fixes weather, map, credits and privacy.
2. **Choose the new address.** Recommended: a free Cloudflare Pages address (`<name>.pages.dev`). AdSense [accepts sites](https://support.google.com/adsense/answer/12170421?hl=en) on the [public suffix list](https://publicsuffix.org/list/), which includes `pages.dev`. An own domain costs roughly €10–30 a year and looks more trustworthy. This needs an account and reopens part of [010](010-cloudflare.md).
3. **Saved places do not move by themselves** to a new address. Before moving, approve a transfer link or accept the loss. This is a separate task.
4. **Open AdSense** (18 or over), add the site, turn on the European consent message with a visible "do not consent" choice, and block sensitive categories.
5. **Identity and tax.** Confirm which contact details the site must show and how to declare the income. Portugal's online services law ([DL 7/2004](https://data.dre.pt/eli/dec-lei/7/2004/p/cons/20230530/pt/html), article 10) covers identification. Ask an accountant. Never put personal details in this public repository without the owner's approval.
6. **Turn ads on** by adding the two values in the repository settings, then check the live site.

## Risks and rollback

- **AdSense may refuse the site.** Google wants original, substantial content, and this is a single page built largely on open data. Meeting this plan does not guarantee approval. If refused, consider pages per area with our own guidance, or a local sponsor ([budget](../docs/budget.md)).
- **Small income.** At a hypothetical €2 per 1,000 views, 10,000 views bring €20.
- **OpenFreeMap may go down.** The list keeps working. The address sits in one constant.
- **DWD is a model for an airport station**, not local observation. The banner stays labelled Lisbon.
- **Not legal advice.** The privacy text and consent setup need the owner's review.
- **Rollback** — remove the AdSense value to turn ads off. Revert the release for everything else. Do not return to IPMA while ads are on.

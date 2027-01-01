# Zero-spend pilot and revenue plan

12 December 2026 · Lisbon and Cascais

**Target €0 upfront and €0/month in additional cash spend.** This assumes existing agent access, internet, devices and an owner-controlled email address. No paid subscriptions, model APIs, domain, advertising purchases or contractors are assumed. Agent quotas and existing plan fees are unknown. The pilot must still refresh when development agents are offline.

## Operating budget

| Item | Pilot approach | Cost control |
| --- | --- | --- |
| Development and repairs | Existing coding agents | Pause nonessential work if quotas run out. No automatic top-ups. |
| Hosting and address | GitHub Pages on the public repository | Keep the default subpath. No domain purchase. |
| Scheduled imports | GitHub Actions on standard Linux | Two runs per day at five minutes plus five weekly jobs at ten minutes each in a 31-day month gives 360 runner minutes before tests and retries. Verify remaining [included usage](https://docs.github.com/en/billing/reference/product-usage-included) and [billing settings](https://docs.github.com/en/billing/concepts/product-billing/github-actions). Disable paid overages and limit retries. |
| Listings and search | Licensed feeds, static files, local proximity search, directions links | No database, paid geocoding or embedded maps. Do not copy [Google Places](https://developers.google.com/maps/documentation/places/web-service/policies) into the directory. |
| Content checks | Automated validation and publisher evidence | No funded visits. Clearly distinguish source checks from physical inspection. Withhold uncertain details. |
| Revenue | Assume €0 | No ads required to keep the pilot online. No paid acquisition. |

Optional later costs include a custom domain (illustrative €10–30/year), commercial map tiles if the free OpenFreeMap service stops being enough ([MapTiler Flex](https://www.maptiler.com/cloud/pricing/) from US$30/month plus extra traffic), or [Supabase Pro](https://supabase.com/pricing) from US$25/month. These require a separate decision. Translation, legal advice, site visits and paid agent access are unpriced. No app store fees for the web release.

## Revenue experiments

1. **Earn repeat visits first.** Publish useful comparisons, local rainy-day selections, practical route details and dated family calendars. Keep source attribution visible. Do not publish mass-generated copies. [Google publisher policy](https://support.google.com/publisherpolicies/answer/11190248?hl=en) restricts ads on replicated content without added value.
2. **Test a local sponsor** once there is evidence of repeat traffic. Offer a clearly labelled, separate placement to a relevant business. Keep all basic listings free. Avoid sharing family search or location data. Sales, agreements and invoicing need an accountable owner.
3. **Evaluate AdSense** after content, audience and privacy review. Approval and earnings are uncertain. For personalised ads in Portugal, [Google requires a certified consent platform integrated with the TCF](https://support.google.com/adsense/answer/13554116?hl=en). Review consent requirements for other ad modes too. Keep ads out of navigation and away from directions and booking buttons. The code for one labelled, non-personalised ad is ready and switched off ([plan 015](../plans/015-ads-readiness.md), [owner guide](../workstreams/ads-readiness/owner-guide.md)).
4. Consider disclosed affiliate booking links only where commercial reuse is permitted. Preserve free alternatives and the original provider link.

Monthly advertising revenue equals monetised page views divided by 1,000 times page RPM. At a hypothetical €2 RPM, 10,000 monetised views generate €20 and 50,000 generate €100 before costs and taxes. This is arithmetic, not a Portuguese market forecast. Do not commit spending against projected revenue.

## Staffing and failure modes

| Responsibility | Default | When intervention is needed |
| --- | --- | --- |
| Imports and publishing | Scheduled validation, expiry, rollback and status reporting | Agents repair broken feeds. Quarantine failures until resolved. |
| Family suitability | Evidence rules and automated tests | Missing age, indoor or access evidence stays unknown. No guesses based on names or photos. |
| Corrections | Deduplicate reports and flag disputed claims for review | An owner must control the contact channel and resolve sensitive disputes. No automatic publication of user claims. |
| Accounts and privacy | Minimise collection, no child profiles, optional on-device location, no ad scripts at launch | Owner handles provider accounts, contracts and privacy requests. Review logs, local storage, retention and [EU data protection principles](https://commission.europa.eu/law/law-topic/data-protection/information-business-and-organisations/principles-gdpr_en) before release. |
| Expansion | Report coverage by municipality and category | Do not advertise national completeness. Check each source's commercial terms and availability. |

No paid headcount is assumed. Reserve an optional 30–60 minutes per week for owner exceptions during the first month and measure the actual load. With zero review time, publish fewer claims, suspend disputed records and defer commercial partnerships. Full autonomy cannot establish current physical conditions or resolve every rights issue.

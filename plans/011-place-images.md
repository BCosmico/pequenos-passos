# 011 · Place thumbnails and photo links

P1 · v0.4.0 · Live Maps verification pending · Codex · 20 December 2026

## Resume here

Owner approved release of v0.4.0 on 20 December 2026. Verify Google Maps destinations on desktop and Android using the first four records from each of the five sources in the v0.4.0 snapshot. All 20 web fetches were inaccessible. The wrong-place rate is unknown. Keep the search wording. Check the [Pages workflow](https://github.com/BCosmico/pequenos-passos/actions/workflows/refresh.yml) for deployment status.

The owner approved the style. All three model hashes matched the [licensed distribution](../docs/sources.md#place-illustration-models). Ten local illustrations cover 511 places. Reviewed both themes and replaced two illustrations that showed extra slides. Optional Commons photos excluded. Independent review covered the initial implementation. Follow-up fixes include the forecast outage test, documentation and visual corrections. The local snapshot was transformed without refreshing source data. Checksums for places and the ODbL subset were recomputed and verified.

Build, release manifest verification and 216 Playwright tests passed. Mobile emulation and desktop-width checks verified encoded queries, new tabs with intercepted navigation and no external page-load requests. A Pixel 7 simulation loaded five WebPs and 546,266 bytes of distinct uncompressed files in total. No numeric first-load limit was found. All ten WebPs together use 107,262 bytes, largest 14,082. No physical phone check yet. To avoid a visitor request to IPMA the build snapshots the forecast. A failed forecast fetch hides suggestions until the next successful build.

Goal: every place card shows an image that is honest about what it is and safe to use commercially. Show an illustration chosen from known data. Use an open-licence photo of the actual place when one has been reviewed. Add a link to Google Maps for real photos. The owner cannot photograph most places and wants no permission requests or other paperwork.

Owner decisions (20 December 2026):
- Generate thumbnails with the owner's graphics workflow (`game-graphics` skill, local ComfyUI with Z-Image-Turbo).
- Offer real photos through Google Maps.

Constraints:
- Never one generated image per place. An image that looks like a specific place but isn't it breaks the "never guess data" rule.
- No Google embed or modal. The Places API is paid and forbids storing photos. The Embed API needs a key with billing enabled and loads Google scripts and cookies, which the privacy rule forbids without consent.
- €0 spend. No accounts, no third-party scripts, and no hotlinked images.

## Research already done

Measured in the 20 December 2026 session; scratch scripts were not kept.
- Wikidata image (P18) within 150 m of sampled places matched the right item for 9 of 9 Lisbon parks and 6 of 8 libraries. For playgrounds the matches were wrong or missing: 0 of 10 in Cascais, 2 of 10 in Amadora, and the 4 of 10 Lisbon matches were mostly wrong items.
- Searching Wikimedia Commons by distance alone returned unrelated files and one photo of a named child. Never attach a photo because it is nearby. Store a reviewed file for each place instead.
- The Lisbon playground, park and library datasets and the Cascais playground GeoJSON have no photo fields. The Amadora OSM extract has no image tags.
- Openverse with its commercial-use filter works for famous parks but returns almost nothing for playgrounds.

## Step 1 · Licence and style

1. Confirm that the licences of Z-Image-Turbo, its text encoder and VAE, and any LoRA allow commercial use of the outputs. Record each model name, version, licence URL and check date in `docs/sources.md`. Stop and ask the owner if any licence is non-commercial or unclear.
2. Start ComfyUI and follow the skill's optional concept section. Generate 2–3 test thumbnails in one flat, clearly illustrated style, not photorealistic. Use no people, or only small faceless figures. Leave out logos, readable signs and landmarks that could identify a real place.
3. Show the samples to the owner and get approval of the style before running the batch.

## Step 2 · Illustration set

1. Define about 10–20 variants that can be chosen from existing fields only (`kind`, `setting`, `source`, Cascais `equipment` and `ages`). For example: playground (generic, toddler, climbing, seaside Cascais), park, large urban park, garden, library, museum, indoor play, beach. Map each variant to an exact field condition. Use the generic variant for a kind whenever a field is unknown.
2. Keep the editable sources apart from the shipped files: prompts, graph JSON, seeds and model versions in `assets/thumbnails/src/`, and exported WebP files, about 640 px wide and under 60 KB each, in `public/img/thumbs/`. Write the regeneration command in `docs/runbook.md`.
3. Check each image at card size in light and dark themes. Use empty alt text for illustrations so screen readers skip them, and add a small PT/EN "Ilustração / Illustration" label.

## Step 3 · Reviewed open photos (optional, parks and libraries first)

1. Add a reviewed catalogue overlay, for example `data/catalogue/photos.json`, mapping a place ID to a Commons file name and the reviewer's date. Candidates come from Wikidata P18. A person confirms each match. Never assign photos automatically by distance.
2. At import time, read the licence, author and credit fields from the Commons API (`extmetadata`). Accept only CC0, public domain, CC BY and CC BY-SA. Reject unknown licences, non-commercial or no-derivatives licences, and files marked with personality-rights warnings or showing identifiable children. If a file fails the check or cannot be fetched, keep the illustration and log the reason.
3. Download the thumbnails to `public/img/photos/` at build time instead of hotlinking them. Show a linked PT/EN credit line with author, licence and source. Flag possible Portuguese freedom-of-panorama problems with public artworks for the owner to review.

## Step 4 · Google Maps link

1. Add a "Ver fotos no Google Maps / See photos on Google Maps" link to each card using a Maps URL (`https://www.google.com/maps/search/?api=1&query=…`) built from the name, address and municipality. URL-encode it, open it in a new tab with `rel="noopener noreferrer"`, and load nothing from Google until the user taps it.
2. Test 20 sample places across all sources. Record how often the search lands on the wrong place. If text search fails often, try a search by coordinates or a "near here" wording, and record the trade-off. Never copy place IDs, photos or ratings from Google.
3. Mention the external link in the privacy notes, because opening it sends the search to Google.

## Step 5 · Integrate, test and release

1. The importer or catalogue adds `thumb` (variant ID or photo path) and an optional `photoCredit` to each place. `src/pages/index.astro` renders the image, label, credit and Maps link. All paths are relative, and every string is in both PT and EN.
2. Playwright tests:
   - every place has a thumbnail that resolves;
   - the variant follows the documented field rules, and unknown fields fall back to the generic variant;
   - photos show a credit line, and rejected licences fall back to the illustration;
   - the Maps link is encoded and external;
   - no request goes to Google, Wikimedia or any other third party on page load.
3. Check performance on a phone: lazy-load images, keep sizes fixed so the layout does not shift, and check the total size against the first-load budget.
4. Update `docs/sources.md`, which currently excludes photos by default, plus `docs/listings.md`, `docs/architecture.md`, the README status and AGENTS.md. Run `npm run build` and `npx playwright test`. Bump to v0.4.0, tag it, and push only with owner approval.

## Acceptance

- All 511 places show an illustration or a reviewed open photo. No generated image claims to show a specific place.
- Every photo has a licence that allows commercial use, a recorded author and a visible credit. Every generated image has a recorded model licence.
- The Maps link works on Android and desktop, and no third-party request is made before a tap.
- Tests pass, and the docs and plan index are updated.

## Risks and recovery

- **Model licence turns out to be non-commercial:** regenerate with a model whose licence allows commercial use, or use hand-made SVG category icons.
- **A Commons file is deleted or relicensed:** the build check rejects it and the card falls back to the illustration.
- **Maps search often lands on the wrong place:** label the link "Search on Google Maps" so users know it is a search, not a confirmed match.
- **Cascais or Amadora data changes the equipment fields:** variant rules fall back to the generic image, so nothing breaks.
- **Rollback:** remove `thumb` from the output or revert the release tag. Image fields are optional, so cards render without them.

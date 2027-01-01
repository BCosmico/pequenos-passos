# 013 · Real photos on cards

P1 · Planned · Unassigned · 1 January 2027

## Resume here

Nothing is built. Next: run `/dev-team` on this plan and get the owner's approval of the team before any work starts. Begin with S1 (freeze the contract) and S2 (photo review).

Baseline: v0.5.0 at `e8fcb22`. Research leads are in [candidates.json](../workstreams/place-photos/candidates.json). They were checked at thumbnail size only and none is approved for publication. This plan does not authorise a push, tag or deploy.

## Goal

The owner wants real photographs on cards, visible without a tap. Show a reviewed, openly licensed ground-level photo on about 80 of the 511 cards. Every other card keeps its illustration.

Expected coverage from the leads, before full review:

| Cards | Count | Photo shown |
| --- | --- | --- |
| Parks and libraries | 53 likely, 10 to check, 5 rejected | The place itself |
| Playgrounds beside or inside one of those parks | 26 | The park, labelled as the park |
| Playgrounds with a photo of their own | up to 4 of those or extra | The playground itself |

Correct rights and matches matter more than reaching a number. There is no minimum.

## Owner decisions (1 January 2027)

1. Real photos only. Aerial images were mocked up and rejected.
2. Google photos are rejected for cards. They need a tap or a consent prompt, and automatic loading would use up the free allowance.
3. Photos are stored in this repository and served by the site.
4. Nobody is available to photograph playgrounds. No council permission requests.
5. Cards with photos come first when no location, search or filter is set.
6. Parent uploads come later, outside this plan. They depend on moderation (008) and on storage where deletion is real. Never put them in this public repository.

## Decisions

1. **Static reviewed file, not pipeline data.** Approved photos live in `data/photos.json`, imported by the page at build time through a small module, the way reviewed amenities are. The importer, `places.json`, release manifest, recovery and ODbL extract stay unchanged. Photos are content we review, not facts from a feed.
2. **Local files.** `public/img/photos/<photo-id>.webp`, 640 × 394, at most 60 KB each and 4 MB in total. No request to Wikimedia or any third party on page load.
3. **Park photos on playground cards** always carry a visible "Foto do parque" / "Photo of the park" label, and the alt text names the park. Never imply that it shows the play equipment. Other photos are labelled "Fotografia" / "Photo".
4. **Illustration fallback.** A place without an entry, or whose image fails to load, shows today's illustration and its label.
5. **Visible credit on the card**, next to the data credit: author, licence linked to its deed, link to the Commons page, and "recortada" / "cropped". CC BY and CC BY-SA both require this. A resized or cropped CC BY-SA photo stays under the same licence. `public/img/photos/LICENCE.md` lists every file and is generated from `data/photos.json`.
6. **Accepted licences** — CC0, public domain, CC BY and CC BY-SA. Anything else, unclear or without a named author (unless public domain) is rejected. "No restrictions" counts only after reading the Commons page.
7. **Order** — with no location, search or active filter, cards with a photo come first. Inside each group keep the current order. With a location, search or filter, the order does not change.
8. **No Amadora photos for now**, so ODbL rows stay untouched.

## Photo review rules

Open the Commons page and the full-size image for each lead. Approve only when all are true:

- The image shows the named place. For a playground's own photo, confirm which listing it is. Never match by distance alone.
- The licence and author are stated on the Commons page, with no deletion request, personality-rights or other warning.
- No child is identifiable, no adult is the subject and no number plate is readable. Reject rather than blur.
- The main subject is not a modern sculpture, artwork or building. Portugal's public-place exception may not cover commercial use ([analysis](https://ipkitten.blogspot.com/2017/08/freedom-of-panorama-in-portugal-content.html)). Background presence is fine.
- It is not misleading: still looks like the place today as far as can be told, and helps a parent recognise it. Record the year taken.
- The centre crop to 640 × 394 keeps the subject. Otherwise set a crop offset.

Each reject gets a one-line reason in `workstreams/place-photos/review.md`. An agent can do the first pass. The owner looks over the final contact sheet before release.

## Frozen contract

`data/photos.json`:

```json
{
  "schema": 1,
  "photos": {
    "jardim-da-estrela": {
      "file": "Jardim da Estrela - Lissabon.JPG",
      "source": "https://commons.wikimedia.org/wiki/File:...",
      "author": "Name as credited",
      "licence": "CC BY-SA 3.0",
      "licenceUrl": "https://creativecommons.org/licenses/by-sa/3.0/",
      "taken": "2009",
      "focus": [0.5, 0.5],
      "reviewed": "2027-01-01"
    }
  },
  "places": {
    "lx-jd-4137": { "photo": "jardim-da-estrela" },
    "lx-pi-89": { "photo": "jardim-da-estrela", "of": "lx-jd-4137" }
  }
}
```

- `of` is present only when the photo shows a parent park, and is that park's place ID.
- Photo IDs match `^[a-z0-9-]+$`, which restricts image paths to known files.
- `src/photos.mjs` exports `photoFor(placeId)`, returning `null` or `{ src, of, author, licence, licenceUrl, source, taken }`. It validates at build time and throws on an unknown photo, licence or key. `src` is relative.
- Markup: `.thumb[data-photo="place|park"]`, credit in `.photo-credit`. Illustrated cards keep their current markup.

## Execution slices

| ID | Goal | Files | Depends on | Tier | Done check |
| --- | --- | --- | --- | --- | --- |
| S1 | Write `src/photos.mjs` to the contract, with two sample entries and unit tests | `src/photos.mjs`, `data/photos.json`, `tests/photos.spec.mjs` | — | small | `npx playwright test tests/photos.spec.mjs` |
| S2 | Review every lead against the rules and record approvals and rejects | `workstreams/place-photos/` only | — | mid, needs image viewing | Every lead has a verdict, licence and reason |
| S3 | Script that downloads approved files once, crops, writes WebP and generates the licence list | `scripts/import-photos.py`, `public/img/photos/`, `data/photos.json` | S1, S2 | small | Rerun gives the same list; all files are within the size limits |
| S4 | Show photos, labels, credits, fallback and order on cards in PT and EN | `src/pages/index.astro` | S1 | mid | Build passes; checked at 360 and 412 px, light and dark |
| S5 | Browser tests listed below | `tests/photos.spec.mjs`, `tests/thumbnails.spec.mjs` | S3, S4 | small | Changed specs pass |
| S6 | Independent review of rights, labels, accessibility and tests | read-only | S5 | mid, not an author | Findings with reproduction, or none |
| S7 | Fix, integrate, update docs, full suite, contact sheet for the owner | docs, plans, version files | S6 | planner | Acceptance below |

S1 and S2 can run in parallel. `index.astro` has one writer.

## Tests

- Every photo ID used exists, its file is present, 640 × 394 and within the limit, and every file in the folder is used.
- Every entry has an accepted licence, matching licence URL, author (or public domain) and an `https://commons.wikimedia.org/` source. An unknown licence or key throws.
- Every place ID is published or in the alias map. Every `of` points to a park that uses the same photo.
- A park photo on a playground is labelled as the park in PT and EN, with the park's name in the alt text.
- The credit is visible and its links work. A missing image falls back to the illustration without a credit.
- Photo cards come first by default. Order is unchanged with a location, a search or any filter.
- No third-party request on page load. No horizontal scroll at 320, 360 and 412 px.

Existing thumbnail assertions stay for illustrated places. Do not weaken them.

## Acceptance

- [ ] Every published photo passed the review rules, with its evidence recorded.
- [ ] No playground card suggests a park photo shows its equipment.
- [ ] Credits, labels, fallback and order work in PT and EN, light and dark.
- [ ] Build and the full Playwright suite pass. Independent findings are resolved or recorded.
- [ ] `docs/listings.md`, `docs/sources.md`, `docs/architecture.md`, `docs/runbook.md`, `README.md`, `AGENTS.md` and the index are updated. `docs/listings.md` currently says no third-party photos are stored.
- [ ] The owner has seen the contact sheet and approved the release as v0.6.0.

## Cost, risks and recovery

- **Spend** — zero. About 55 files and 3–4 MB, well inside the GitHub Pages limits.
- **Takedown** — remove the entry and file, and release a patch. Git history keeps the old file, which is acceptable for openly licensed photos only.
- **Licence changed on Commons later** — CC licences cannot be withdrawn from copies already obtained. The recorded review date and source are the evidence.
- **Rollback** — empty `places` in `data/photos.json`. Every card returns to its illustration.

## Gotchas

- Commons rate-limits bursts. Query one request at a time with a pause, batch up to 40 titles, honour `Retry-After`, and use a generic User-Agent without personal details.
- Thumbnail URLs accept fixed widths such as 330 or 960. Use the URL the API returns.
- Full Playwright runs are heavy: prefix them with `python C:/Users/bcosm/.agents/tools/heavy.py --` and check that the preview port is free.

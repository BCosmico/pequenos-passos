# Hosting and build settings

The site is published on GitHub Pages at `https://bcosmico.github.io/pequenos-passos/`. The same code can also be built for the root of another address. Nothing here moves the site or turns ads on.

## Settings

All are read when the site is built. None is a secret. An empty or blank value means "not set". An invalid value stops the build.

| Setting | Default | What it does |
| --- | --- | --- |
| `SITE_URL` | `https://bcosmico.github.io` | Address of the site, without a path. Must use `https` (`http` only for localhost) |
| `BASE_PATH` | `/pequenos-passos/` | Folder the site lives in. `/` means the root |
| `PUBLIC_ADSENSE_CLIENT` | empty | `ca-pub-` and 16 digits. When set, the build writes `ads.txt` |
| `PUBLIC_ADSENSE_SLOT` | empty | Digits only. Page code gets the two ad values only when both are set |

To turn ads off, remove `PUBLIC_ADSENSE_CLIENT` and run the workflow again. A leftover slot is ignored.

Page code reads the checked values from the constants `__ADS_CLIENT__` and `__ADS_SLOT__` (declared in `src/env-ads.d.ts`). Both are filled or both are empty.

> **Warning: `SITE_URL` has two meanings.** For `npm run build` it is the address being built. For `npm run import` it is the full URL of the **live site that holds the previous data** (see [recovery](architecture.md#recovery-across-runs)). Set it only for the build. Never set `SITE_URL` or `BASE_PATH` for the import, or on a whole workflow or job.

## Build for another address on your computer

PowerShell:

```powershell
$env:SITE_URL = 'https://example.pages.dev'; $env:BASE_PATH = '/'
npx astro build --outDir dist-root
Remove-Item Env:SITE_URL, Env:BASE_PATH
```

Bash:

```bash
MSYS_NO_PATHCONV=1 SITE_URL=https://example.pages.dev BASE_PATH=/ npx astro build --outDir dist-root
```

`MSYS_NO_PATHCONV=1` is for Git Bash on Windows, which otherwise rewrites `/` into a Windows folder path. To preview that build, keep the same settings and run `npx astro preview --outDir dist-root`.

## Cloudflare Pages job (off)

The workflow has a second job, `cloudflare`, that publishes a copy at the root of a Cloudflare Pages address. It is skipped while the repository variable `CLOUDFLARE_PAGES_PROJECT` is empty.

It does not import data again. It takes the data the main job has just verified, builds it for `/`, checks it and uploads it. The weather forecast is fetched during each build, so the two copies can differ slightly in that one file.

To turn it on, the owner needs:

1. A Cloudflare account and a Pages project of the Direct Upload type, with `main` as its production branch.
2. Repository variables `CLOUDFLARE_PAGES_PROJECT` (project name) and `CLOUDFLARE_SITE_URL` (for example `https://name.pages.dev`).
3. Repository secrets `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. The token needs the Account, Cloudflare Pages, Edit permission. See [Cloudflare's guide](https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/).

A failure in this job does not fail the run or stop the GitHub Pages deploy, because the next import needs the run to count as successful. **So a green run does not prove that the Cloudflare copy was updated.** Open the run and check the job.

To turn it off, delete `CLOUDFLARE_PAGES_PROJECT`. The copy already published stays online until it is removed in Cloudflare.

Only this job receives the two ad values, as repository variables with the same names. The GitHub Pages build never gets them, so ads cannot appear there. GitHub's terms make ads on Pages a grey area, and `ads.txt` does not work under its sub-path.

The Free plan allows up to 20,000 files per site and 25 MiB per file ([limits](https://developers.cloudflare.com/pages/platform/limits/), checked 1 January 2027). The site is far below both.

This project has no `404.html`, so Cloudflare Pages answers unknown paths with the home page ([how it serves pages](https://developers.cloudflare.com/pages/configuration/serving-pages/)). With ads off, `/ads.txt` there shows the home page instead of "not found".

## `ads.txt` under a sub-path

Advertising crawlers look for `ads.txt` at the root of the domain. On the current address the build can only write `/pequenos-passos/ads.txt`, which does not count, and it logs a warning. A build with `BASE_PATH=/` puts it in the right place.

## What does not move by itself

Saved places, ages, language and theme are stored in the browser for one address. Visitors to a new address start empty. An installed home-screen icon still opens the old address.

## If GitHub Pages is ever switched off

Not solved yet. The import reads its previous data from the live GitHub Pages site and fails if it cannot. Before switching GitHub Pages off, the import must be pointed at the new address, which has to serve the same `data/` files, and the recovery checks must be reviewed for it. The Cloudflare job also depends on the main job, which ends with the GitHub Pages deploy.

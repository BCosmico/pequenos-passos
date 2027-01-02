import { readFile, writeFile } from 'node:fs/promises';
import { defineConfig } from 'astro/config';
import { adSafeEvents } from './scripts/events/ads.mjs';
import { siteConfig } from './scripts/site-config.mjs';

// Throws on an invalid setting, which fails every build. See docs/hosting.md.
const { site, base, ads, adsTxt } = siteConfig();

const adsTxtFile = {
  name: 'ads-txt',
  hooks: {
    'astro:build:done': async ({ dir, logger }) => {
      if (!adsTxt) return;
      await writeFile(new URL('ads.txt', dir), adsTxt);
      if (base !== '/') logger.warn(`ads.txt is published under ${base}, but crawlers look for it at the domain root.`);
    },
  },
};

// With ads on, events from non-commercial sources are left out of the built site (the committed data keeps them).
const adSafeData = {
  name: 'ad-safe-events',
  hooks: {
    'astro:build:done': async ({ dir }) => {
      if (!ads.client) return;
      const register = JSON.parse(await readFile(new URL('./data/event-sources.json', import.meta.url), 'utf8'));
      const file = new URL('data/events.json', dir);
      const events = JSON.parse(await readFile(file, 'utf8'));
      await writeFile(file, JSON.stringify(adSafeEvents(events, register)));
    },
  },
};

export default defineConfig({
  output: 'static',
  site,
  base,
  integrations: [adsTxtFile, adSafeData],
  // Validated ad values for page code (types in src/env-ads.d.ts). Two plain string constants, so that with ads off
  // `if (__ADS_CLIENT__) { ... }` is `if ("")` and the bundler removes the branch.
  vite: { define: { __ADS_CLIENT__: JSON.stringify(ads.client), __ADS_SLOT__: JSON.stringify(ads.slot) } },
});

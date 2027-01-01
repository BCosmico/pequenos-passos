import { defineConfig } from '@playwright/test';
// Data-only checks: no browser or server needed.
export default defineConfig({
  testDir: '../../tests',
  testMatch: ['pipeline', 'catalogue', 'recovery', 'audit', 'osm-sources', 'osm-catalogues'].map((n) => `${n}.spec.mjs`),
  outputDir: '../../test-results/osm-source',
  reporter: 'list',
});

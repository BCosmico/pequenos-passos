import { defineConfig } from '@playwright/test';
// Data-only checks: no browser or server needed.
export default defineConfig({
  testDir: '.',
  testMatch: 'place-review.spec.mjs',
  outputDir: '../../test-results/place-review',
  reporter: 'list',
});

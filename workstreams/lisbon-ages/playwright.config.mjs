import { defineConfig } from '@playwright/test';
// Data and rule checks only: no browser or server needed.
export default defineConfig({
  testDir: '.',
  testMatch: 'lisbon-ages.spec.mjs',
  outputDir: '../../test-results/lisbon-ages',
  reporter: 'list',
});

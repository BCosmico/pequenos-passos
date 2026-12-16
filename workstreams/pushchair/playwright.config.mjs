import { defineConfig } from '@playwright/test';
// Data and rule checks only: no browser or server needed.
export default defineConfig({
  testDir: '.',
  testMatch: 'pushchair.spec.mjs',
  outputDir: '../../test-results/pushchair',
  reporter: 'list',
});

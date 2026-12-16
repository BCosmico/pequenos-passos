import { defineConfig } from '@playwright/test';

// Normaliser and source-assessment tests only: no browser, no web server, no network.
export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.mjs',
  outputDir: './test-results',
  reporter: [['list']],
});

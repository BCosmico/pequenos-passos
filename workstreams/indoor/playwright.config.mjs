import { defineConfig } from '@playwright/test';

// Data/rule tests only: no browser, no web server. Own testDir and outputDir.
export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.mjs',
  outputDir: './test-results',
  reporter: [['list']],
});

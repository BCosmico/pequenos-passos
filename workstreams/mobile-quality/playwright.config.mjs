import { defineConfig, devices } from '@playwright/test';
import { fileURLToPath } from 'node:url';

// Isolated suite for plan 007. Own testDir/outputDir and preview port 4333.
const root = fileURLToPath(new URL('../..', import.meta.url));
export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.mjs',
  outputDir: './test-results',
  reporter: [['list']],
  workers: 4,
  webServer: {
    command: 'npm run build && npm run preview -- --port 4333',
    cwd: root,
    url: 'http://localhost:4333/pequenos-passos/',
    reuseExistingServer: true,
    timeout: 180000,
  },
  use: {
    baseURL: 'http://localhost:4333/pequenos-passos/',
    ...devices['Pixel 7'],
    permissions: [],
    locale: 'pt-PT',
    timezoneId: 'Europe/Lisbon',
  },
});

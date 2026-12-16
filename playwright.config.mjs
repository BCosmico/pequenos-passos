import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: 'tests',
  webServer: { command: 'npm run build && npm run preview -- --port 4321', url: 'http://localhost:4321/pequenos-passos/', reuseExistingServer: false, timeout: 120000 },
  use: { baseURL: 'http://localhost:4321/pequenos-passos/', ...devices['Pixel 7'], permissions: [], locale: 'pt-PT', timezoneId: 'Europe/Lisbon' },
});

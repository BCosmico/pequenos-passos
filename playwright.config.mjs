import { defineConfig, devices } from '@playwright/test';
const port = process.env.PP_PORT || 4321; // another agent may hold 4321 on a shared machine
const url = `http://localhost:${port}/pequenos-passos/`;
export default defineConfig({
  testDir: 'tests',
  webServer: { command: `npm run build && npm run preview -- --port ${port}`, url, reuseExistingServer: false, timeout: 120000 },
  use: { baseURL: url, ...devices['Pixel 7'], permissions: [], locale: 'pt-PT', timezoneId: 'Europe/Lisbon' },
});

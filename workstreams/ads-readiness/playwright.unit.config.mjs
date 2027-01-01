// Node-only specs, without a build or a server: npx playwright test --config workstreams/ads-readiness/playwright.unit.config.mjs <spec>
import { defineConfig } from '@playwright/test';
export default defineConfig({ testDir: '../../tests', outputDir: '../../test-results/unit', use: { timezoneId: 'Europe/Lisbon' } });

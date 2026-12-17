import { defineConfig, devices } from '@playwright/test';
// Local, synthetic-data capture of Passport pages. Needs TEST_DATABASE_URL to a private Postgres (never a shared one).
const PORT = Number(process.env.KX_E2E_PORT ?? 4450);
export default defineConfig({
  testDir: '.', testMatch: /capture\.spec\.ts/, timeout: 90_000, workers: 1, reporter: [['list']], outputDir: './.results',
  use: { baseURL: `http://localhost:${PORT}`, channel: 'chrome', timezoneId: 'Africa/Cairo', viewport: { width: 1100, height: 800 } },
  projects: [{ name: 'desktop', use: { ...devices['Desktop Chrome'], channel: 'chrome', viewport: { width: 1100, height: 800 } } }],
  webServer: { command: 'npx tsx apps/passport-ui/e2e/server.ts', cwd: '../../..', url: `http://localhost:${PORT}/healthz`, reuseExistingServer: false, timeout: 60_000, stdout: 'pipe' },
});

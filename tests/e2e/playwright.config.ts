import { defineConfig, devices } from '@playwright/test';

/**
 * Smoke tests of IdeaL's UI against the dev cluster, through the gateway:
 *
 *   cd tests/e2e && npm test        (or ./scripts/run-tests.sh --e2e)
 *   BASE_URL=http://host:30080 npm test
 *
 * They read the fixture data (`manage-database.sh deploy-test`) and sign in
 * as the e2e users (tests/fixtures/odo-registration/, `manage-database.sh
 * deploy-test-registration`). Not exhaustive: the API's
 * integration suite covers the rules; these check that each page works.
 * tests/next/ is the next UI's (src/ui/ideal-next, at /ideal-next).
 */
const BASE_URL = process.env.BASE_URL || 'http://localhost:30080';

export default defineConfig({
  testDir: './tests',
  forbidOnly: !!process.env.CI,
  // A real browser and backend: one retry absorbs a timing race without
  // hiding a real failure, which fails every attempt.
  retries: process.env.CI ? 2 : 1,
  // The specs share one backend.
  workers: 1,
  reporter: [
    ['html', { open: 'never', outputFolder: 'reports/html' }],
    process.env.CI ? ['github'] : ['list'],
  ],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: BASE_URL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    actionTimeout: 10000,
    navigationTimeout: 30000,
  },
  timeout: 60000,
  expect: { timeout: 10000 },
  outputDir: 'reports/test-results',
});

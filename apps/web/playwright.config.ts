import { defineConfig, devices } from '@playwright/test';

/*
 * End-to-end tests against a running web app (and its API with imported data).
 *   pnpm --filter @hl/web e2e        # expects the app on E2E_BASE_URL (default http://localhost:3100)
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  retries: 0,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3100',
    trace: 'off',
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
});

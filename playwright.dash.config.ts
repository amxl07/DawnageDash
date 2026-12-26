import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

/**
 * Screenshot harness for the coach dashboard: `npm run dash:shots [-- --grep <route>]`.
 * Builds the app against a fictional Supabase (https://preview.invalid, answered by scripts/dash-shots/fake-supabase.ts),
 * serves it like Vercel does, and writes test-results/dash-shots/<name>-<viewport>-<theme>.png.
 * The other spec files drive the meal plan builder and the meal templates against the same fake data.
 * PW_CHROMIUM overrides the browser; otherwise a preinstalled /opt/pw-browsers/chromium is used when it exists.
 */
const port = 4321;
const preinstalled = process.env.PW_CHROMIUM || '/opt/pw-browsers/chromium';

export default defineConfig({
  testDir: 'scripts/dash-shots',
  testMatch: '*.spec.ts',
  outputDir: 'test-results/dash-shots/.run',
  timeout: 60_000,
  expect: { timeout: 20_000 },
  retries: 0,
  workers: 4,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: 'off',
    video: 'off',
    screenshot: process.env.CI ? 'only-on-failure' : 'off',   // GitHub keeps the picture of a test that failed
    deviceScaleFactor: 1,
    timezoneId: 'Asia/Kolkata',
    locale: 'en-IN',
    reducedMotion: 'reduce',
    browserName: 'chromium',
    ...(existsSync(preinstalled) ? { launchOptions: { executablePath: preinstalled } } : {}),
  },
  webServer: {
    command: `node scripts/dash-shots/serve.mjs dist-dash-shots ${port}`,
    url: `http://127.0.0.1:${port}/login`,
    reuseExistingServer: !process.env.CI,
  },
});

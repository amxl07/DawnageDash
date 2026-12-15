import { defineConfig } from '@playwright/test';

/**
 * Web smoke test (W1.12) on a web export served like Vercel serves it. Build the export first:
 *   npm run web:export:smoke   (fictional Supabase at https://preview.invalid, answered by e2e/web/fake-supabase.ts)
 *   npm run test:web           (PW_CHROME_CHANNEL=1 uses the installed Google Chrome instead of Playwright's)
 * Both projects are a 390×844 phone. WebKit needs macOS 14+ or Linux; CI runs both on Ubuntu.
 */
const port = 4173;
const dist = process.env.WEB_SMOKE_DIST ?? 'dist-web-smoke';
export const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
export const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, timezoneId: 'Asia/Kolkata', locale: 'en-IN' };

export default defineConfig({
  testDir: 'e2e/web',
  timeout: 120_000,
  expect: { timeout: 30_000 },
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: `http://127.0.0.1:${port}`, trace: 'retain-on-failure' },
  webServer: { command: `node e2e/web/serve.mjs ${dist} ${port}`, url: `http://127.0.0.1:${port}/login`, reuseExistingServer: !process.env.CI },
  projects: [
    { name: 'chromium', use: { ...phone, browserName: 'chromium', userAgent: ANDROID_UA, ...(process.env.PW_CHROME_CHANNEL ? { channel: 'chrome' } : {}) } },
    { name: 'webkit', use: { ...phone, browserName: 'webkit', userAgent: IPHONE_UA } },
  ],
});

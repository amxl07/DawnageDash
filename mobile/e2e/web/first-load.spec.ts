import { expect, test } from '@playwright/test';

import { fakeSupabase } from './fake-supabase';

/**
 * First load on a mid-range Android over 4G, emulated: Lighthouse's mobile profile (slow 4G: 150 ms RTT,
 * 1.6 Mbit/s down, 750 kbit/s up; CPU 4× slower), empty cache. Measures until the sign-in form can be used.
 * Chromium only, and only on request: FIRST_LOAD=1 npm run test:web -- --project=chromium first-load
 */
test('first load to a usable sign-in on emulated 4G', async ({ page, browserName }) => {
  test.skip(!process.env.FIRST_LOAD || browserName !== 'chromium', 'Run with FIRST_LOAD=1 in Chromium.');
  await fakeSupabase(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const started = Date.now();
  await page.goto('/login');
  await expect(page.getByTestId('auth-submit')).toBeVisible({ timeout: 60_000 });
  const usable = Date.now() - started;
  const paint = await page.evaluate(() => performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null);
  const transferred = await page.evaluate(() => performance.getEntriesByType('resource').reduce((sum, entry) => sum + ((entry as PerformanceResourceTiming).transferSize || 0), 0));
  console.log(`First load: sign-in usable after ${(usable / 1000).toFixed(1)} s; first paint ${paint ? (paint / 1000).toFixed(1) : '?'} s; ${(transferred / 1024).toFixed(0)} KB transferred.`);
  expect(usable).toBeLessThan(15_000);
});

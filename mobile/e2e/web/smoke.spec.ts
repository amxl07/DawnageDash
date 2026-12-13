import { expect, test, type Page } from '@playwright/test';

import { IPHONE_UA } from '../../playwright.config';
import { fakeSupabase } from './fake-supabase';

// The fixtures' "today": Tuesday 15 September 2026, 10:15 in Asia/Kolkata.
const NOW = new Date('2026-09-15T04:45:00Z');

/** Page errors, console errors and the W0 warnings (file system, push token) all fail the test. */
function watch(page: Page): string[] {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    const text = message.text();
    if (/not supported on web|push ?token|expo-notifications|validatePath/i.test(text)) problems.push(`${message.type()}: ${text}`);
    // react-native-svg passes accessible={false} to its web SVG; React drops it with this warning.
    else if (message.type() === 'error' && !/non-boolean attribute.*accessible/s.test(text)) problems.push(`error: ${text}`);
  });
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (!['127.0.0.1', 'preview.invalid'].includes(url.hostname) && !url.protocol.startsWith('data') && !url.protocol.startsWith('blob')) problems.push(`unexpected request: ${url.origin}`);
  });
  return problems;
}

async function signIn(page: Page) {
  await page.goto('/');
  await expect(page.getByTestId('auth-submit')).toBeVisible();
  await page.getByRole('textbox', { name: 'Email' }).fill('alex@example.invalid');
  await page.getByRole('textbox', { name: 'Password' }).fill('fictional-password');
  await page.getByTestId('auth-submit').click();
  await expect(page.getByTestId('home-screen')).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(NOW);
});

test('sign in, Home with the logo header and tab bar, check-in, logger with a sheet, then sign out', async ({ page }) => {
  await fakeSupabase(page);
  const problems = watch(page);

  await signIn(page);
  await expect(page.getByTestId('app-header')).toBeVisible();
  await expect(page.getByRole('tablist')).toBeVisible();
  for (const tab of ['tab-home', 'tab-checkin', 'tab-training', 'tab-nutrition', 'tab-you']) await expect(page.getByTestId(tab)).toBeVisible();

  // Check-in: the hub, then today's flow, then back out.
  await page.getByTestId('tab-checkin').click();
  await expect(page.getByTestId('checkin-hub')).toBeVisible();
  await page.getByTestId('checkin-start').click();
  await expect(page.getByRole('heading', { name: 'How is your energy?' })).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Step 1 of 7' })).toBeVisible();
  await page.getByTestId('checkin-close').click();
  await expect(page.getByTestId('checkin-hub')).toBeVisible();

  // Logger: the set editor sheet, then completing a set brings the rest dock with effort chips.
  await page.goto('/logger?day=1');
  await expect(page.getByTestId('logger-v2')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Bench press' })).toBeVisible();
  await page.getByRole('button', { name: /^Weight, set 1:/ }).click();
  await expect(page.getByRole('heading', { name: 'Weight' })).toBeVisible();
  await page.getByRole('button', { name: 'Increase Weight' }).click();
  await page.getByRole('button', { name: 'Type it' }).click();
  await expect(page.getByRole('textbox', { name: 'Weight in kg' })).toBeVisible();
  await page.getByRole('button', { name: 'Close Weight' }).click();
  await expect(page.getByRole('heading', { name: 'Weight' })).toBeHidden();
  await page.getByTestId('logger-check-current').click();
  await expect(page.getByRole('radio', { name: 'Hard' })).toBeVisible();

  // Sign out through the web dialog (React Native Web's Alert does nothing on its own).
  await page.goto('/more');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByTestId('web-dialog')).toBeVisible();
  await page.getByTestId('web-dialog-button-0').click();
  await expect(page.getByTestId('auth-submit')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('dawnage-gym-pack'))).toBeNull();

  expect(problems).toEqual([]);
});

test('losing the connection shows the offline strip, as on the phone', async ({ page, context }) => {
  await fakeSupabase(page);
  await signIn(page);
  await context.setOffline(true);
  await expect(page.getByTestId('offline-notice')).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByTestId('offline-notice')).toBeHidden();
});

test('after one online visit the app opens with no signal (service worker shell)', async ({ page, context, browserName }) => {
  // The page registers the worker only on https; 127.0.0.1 is a secure context, so the test registers it itself.
  test.skip(browserName !== 'chromium', 'Playwright drives service workers fully only in Chromium.');
  await fakeSupabase(page);
  await page.goto('/login');
  await expect(page.getByTestId('auth-submit')).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('auth-submit')).toBeVisible();
  await context.setOffline(false);
});

test('the page never disables zoom and links the manifest', async ({ page, request }) => {
  await fakeSupabase(page);
  await page.goto('/login');
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', 'width=device-width, initial-scale=1, viewport-fit=cover');
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest).toMatchObject({ name: 'Dawnage', short_name: 'Dawnage', id: '/', start_url: '/', display: 'standalone' });
  expect(manifest.icons.map((icon: { sizes: string; purpose: string }) => `${icon.sizes} ${icon.purpose}`)).toEqual(['192x192 any', '512x512 any', '512x512 maskable']);
});

test.describe('on an iPhone', () => {
  test.use({ userAgent: IPHONE_UA });

  test('Safari shows the Add to Home Screen card, and sign-in fields are at least 16 px', async ({ page }) => {
    await fakeSupabase(page);
    await page.goto('/login');
    await expect(page.getByText('Add Dawnage to your Home Screen: Share → Add to Home Screen, then sign in there.')).toBeVisible();
    for (const label of ['Email', 'Password']) {
      const size = await page.getByRole('textbox', { name: label }).evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
      expect(size).toBeGreaterThanOrEqual(16);
    }
    await page.getByTestId('install-card-dismiss').click();
    await expect(page.getByTestId('install-card')).toBeHidden();
  });
});

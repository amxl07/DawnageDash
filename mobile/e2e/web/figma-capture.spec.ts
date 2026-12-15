import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

import { fakeSupabase } from './fake-supabase';

/**
 * Captures the real web routes, now with the logo header and floating tab bar, at the prototype's size
 * (390×844 at 2×, reduced motion) for the Figma comparison (scripts/design-diff/pair-web.mjs).
 * Only on request: FIGMA_CAPTURE=<output dir> npm run test:web -- --project=chromium figma-capture
 */
const ROUTES: [name: string, path: string, ready: string][] = [
  ['auth-signin', '/login', 'auth-submit'],
  ['home', '/', 'home-screen'],
  ['checkin', '/check-in', 'checkin-hub'],
  ['training-plan', '/plans', 'tab-training'],
  ['nutrition', '/nutrition', 'tab-nutrition'],
  ['you', '/more', 'tab-you'],
];

test.use({ deviceScaleFactor: 2, reducedMotion: 'reduce' });

for (const scheme of ['light', 'dark'] as const) {
  test(`capture tab roots in ${scheme}`, async ({ page, browserName }) => {
    test.skip(!process.env.FIGMA_CAPTURE || browserName !== 'chromium', 'Set FIGMA_CAPTURE to an output folder.');
    const out = process.env.FIGMA_CAPTURE!;
    mkdirSync(out, { recursive: true });
    await page.clock.setFixedTime(new Date('2026-09-15T04:45:00Z'));
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await fakeSupabase(page);
    for (const [name, path, ready] of ROUTES) {
      if (name === 'home') {
        await page.getByRole('textbox', { name: 'Email' }).fill('alex@example.invalid');
        await page.getByRole('textbox', { name: 'Password' }).fill('fictional-password');
        await page.getByTestId('auth-submit').click();
      } else if (name !== 'auth-signin') {
        await page.goto(path);
      } else {
        await page.goto(path);
        await page.evaluate(() => localStorage.setItem('dawnage-install-dismissed', '1'));
        await page.reload();
      }
      await expect(page.getByTestId(ready).first()).toBeVisible();
      await page.waitForTimeout(1200); // fonts, images and the first data settle
      await page.screenshot({ path: join(out, `${name}-${scheme}.png`) });
    }
  });
}

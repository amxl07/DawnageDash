import { expect, test, type Page } from '@playwright/test';

import { CERTIFICATES, FULL_PROFILE } from '../../src/features/coach/coachFixture';
import { fakeSupabase, type CoachState } from './fake-supabase';

const NOW = new Date('2026-12-17T04:45:00Z');
const NAME = 'Riya Menon';
const full = (): CoachState => ({ name: NAME, profile: FULL_PROFILE, certificates: CERTIFICATES });

async function signIn(page: Page) {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Email' }).fill('alex@example.invalid');
  await page.getByRole('textbox', { name: 'Password' }).fill('fictional-password');
  await page.getByTestId('auth-submit').click();
  await expect(page.getByTestId('home-screen')).toBeVisible();
}

/** What is read or tapped and stands beyond the edge of the screen, but for a row that scrolls by itself. */
const beyondTheEdge = (page: Page) => page.evaluate(() => {
  const out = [...document.querySelectorAll<HTMLElement>('body *')].filter((element) => {
    const { width, left, right } = element.getBoundingClientRect();
    const says = element.matches('input, textarea, button, [role]') || [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
    if (!says || !width || (right <= window.innerWidth + 1 && left >= -1)) return false;
    for (let parent = element.parentElement; parent; parent = parent.parentElement) if (['auto', 'scroll'].includes(getComputedStyle(parent).overflowX)) return false;
    return true;
  }).map((element) => element.getAttribute('aria-label') ?? element.textContent?.slice(0, 40) ?? element.tagName);
  return document.documentElement.scrollWidth > window.innerWidth ? [...out, 'the page itself'] : out;
});

const line = (page: Page, name = NAME) => page.getByRole('button', { name: `Your coach ${name}. Open their profile` });

test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(NOW); });

test('without a coach Home says nothing about one', async ({ page }) => {
  await fakeSupabase(page, undefined, { name: null });
  await signIn(page);
  await expect(page.getByRole('button', { name: 'Check in', exact: true })).toBeVisible();
  await expect(page.getByText(/coach/i)).toHaveCount(0);
});

test('a coach with only a name is text, and opens nothing', async ({ page }) => {
  await fakeSupabase(page, undefined, { name: NAME });
  await signIn(page);
  await expect(page.getByText(/^Your coach\s+Riya Menon$/)).toBeVisible();
  await expect(page.getByRole('button', { name: /coach|Riya/i })).toHaveCount(0);
});

test('a long name wraps on a small phone, one word or many', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const name of ['Anantha Padmanabhan Venkataraman Subramaniam Krishnamoorthy A', 'A'.repeat(60)]) {
    await page.unrouteAll();
    await fakeSupabase(page, undefined, { ...full(), name });
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await signIn(page);
    await expect(line(page, name)).toBeVisible();
    expect(await beyondTheEdge(page)).toEqual([]);
    const { height } = (await line(page, name).boundingBox())!;
    expect(height).toBeGreaterThanOrEqual(44);
  }
});

test('their photo is on Home and, in the sheet of an exercise, beside the notes without opening anything', async ({ page }) => {
  await fakeSupabase(page, undefined, full());
  await signIn(page);
  const photo = page.locator('img[src*="/coach_media/"]');
  await expect(line(page).locator(photo)).toBeVisible();

  await page.goto('/plans');
  await page.getByRole('button', { name: /Day 1/ }).first().click();
  // The day behind the sheet has the coach's note too, and there the photo opens their profile.
  await expect(page.getByRole('button', { name: 'Open Riya Menon’s profile' })).toBeVisible();
  await page.getByRole('button', { name: /^Bench press/ }).click();
  const sheet = page.getByLabel('Bottom Sheet', { exact: true });
  await expect(sheet.getByText('Control the lowering phase.')).toBeVisible();
  await expect(sheet.locator(photo)).toBeVisible();
  await expect(sheet.getByRole('button', { name: /profile/ })).toHaveCount(0);
});

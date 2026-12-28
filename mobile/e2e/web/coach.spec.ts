import { expect, test, type Page } from '@playwright/test';

import { CERTIFICATES, FULL_PROFILE, MIXES } from '../../src/features/coach/coachFixture';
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

/** How the parts of the profile stand, in the sheet that is open. */
const standing = (page: Page) => page.getByTestId('coach-profile').evaluate((all) => {
  const box = (node: Element) => node.getBoundingClientRect();
  const parts = [...all.children].map(box);
  const sheet = all.ownerDocument.querySelector('[aria-label="Close Your coach"]')!.getBoundingClientRect();
  return {
    empty: parts.filter((one) => one.height < 16).length,
    gaps: parts.slice(1).map((one, i) => Math.round(one.top - parts[i].bottom)),
    // From the top of the sheet's heading to the bottom of its last part.
    high: Math.max(...parts.map((one) => one.bottom)) - sheet.top,
    screen: window.innerHeight,
  };
});
const openProfile = async (page: Page) => { await line(page).click(); await expect(page.getByTestId('coach-profile')).toBeInViewport(); };
const closeProfile = async (page: Page) => { await page.getByRole('button', { name: 'Close Your coach' }).click(); await expect(page.getByTestId('coach-profile')).toHaveCount(0); };

for (const { mix, profile, certificates, headings, says } of MIXES) {
  test(`the profile, ${mix}: only what is there, the same space between, and as high as that`, async ({ page }) => {
    await fakeSupabase(page, undefined, { name: NAME, profile, certificates });
    await signIn(page);
    await expect(page.getByText(/^Your coach\s+Riya Menon$/)).toBeVisible();
    if (mix === 'only a name') { await expect(line(page)).toHaveCount(0); return; }
    await openProfile(page);
    const sheet = page.getByTestId('coach-profile');
    await expect(sheet.getByRole('heading')).toHaveText(headings);
    for (const words of says) await expect(sheet).toContainText(words);
    expect(await sheet.innerText()).not.toMatch(/[–—]|\badd(ed)?\b|\byet\b|missing|nothing/i);
    expect(await beyondTheEdge(page)).toEqual([]);
    // Measured once the parts have arrived.
    await expect.poll(async () => (await standing(page)).gaps.filter((gap) => gap !== 24)).toEqual([]);
    const { empty, high, screen } = await standing(page);
    expect(empty).toBe(0);
    // Very little in it: a small card at the bottom, not a tall empty sheet.
    if (['only a title', 'one fact', 'one certificate', 'only WhatsApp'].includes(mix)) expect(high).toBeLessThan(screen / 2);
  });
}

test('a photo that can’t be had leaves the name and the title', async ({ page }) => {
  await fakeSupabase(page, undefined, { ...full(), pictures: false });
  await signIn(page);
  await openProfile(page);
  await expect(page.getByRole('heading', { name: NAME })).toBeInViewport();
  await expect(page.getByTestId('coach-photo')).toHaveCount(0);
  await expect(page.locator('img[src*="/coach_media/"]')).toHaveCount(0);
  await expect(page.getByTestId('coach-profile').getByText('Strength & nutrition coach')).toBeInViewport();
});

test('the reader comes to the title of the sheet, and back to what opened it', async ({ page }) => {
  await fakeSupabase(page, undefined, full());
  await signIn(page);
  await line(page).focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => document.activeElement?.textContent)).toBe('Your coach');
  await closeProfile(page);
  await expect(line(page)).toBeFocused();
});

for (const width of [390, 320]) {
  test(`from Home to the profile, a certificate and back, ${width} wide`, async ({ page, context, browserName }) => {
    if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
    await fakeSupabase(page, undefined, full());
    await signIn(page);
    await openProfile(page);
    const row = page.getByRole('button', { name: /^Certified Personal Trainer/ });
    await row.click();
    const title = page.getByText('Certificate', { exact: true });
    await expect(title).toBeInViewport();
    await expect.poll(() => page.evaluate(() => document.activeElement?.textContent)).toBe('Certificate');
    await expect(page.getByText('Checked by Dawnage on 12 Nov 2026')).toBeVisible();
    // The picture whole, in its place and large.
    const open = page.getByRole('button', { name: 'Open the picture large' });
    await expect(open).toBeVisible();
    expect(await open.locator('img').evaluate((img: HTMLImageElement) => [img.naturalWidth > 0, getComputedStyle(img).objectFit])).toEqual([true, 'contain']);
    expect(await beyondTheEdge(page)).toEqual([]);
    await open.click();
    const large = page.getByTestId('picture-large');
    await expect(large).toBeInViewport({ ratio: 1 });
    const whole = (await large.boundingBox())!;
    expect(whole.width).toBeCloseTo(width, 0);
    await page.getByRole('button', { name: 'Larger' }).click();
    await expect.poll(async () => (await large.boundingBox())!.width).toBeCloseTo(width * 2.5, 0);
    // It begins in the middle.
    await expect.poll(async () => Math.abs((await large.boundingBox())!.x + width * 0.75)).toBeLessThan(2);
    await page.getByRole('button', { name: 'Close picture' }).click();
    await expect(large).toHaveCount(0);
    await expect(open).toBeFocused();
    if (browserName === 'chromium') {
      await page.getByRole('button', { name: 'Copy ID' }).click();
      await expect(page.getByText('Copied', { exact: true })).toBeVisible();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('T-000001');
    }
    // Back to the same place in the profile, and from there to Home.
    await page.getByRole('button', { name: 'Close Certificate' }).click();
    await expect(title).toHaveCount(0);
    await expect(row).toBeFocused();
    await expect(row).toBeInViewport();
    await closeProfile(page);
    await expect(line(page)).toBeFocused();
  });
}

test('the longest words stay within a small phone, in the profile and in a certificate', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const word = 'W'.repeat(60);
  const [first] = CERTIFICATES;
  await fakeSupabase(page, undefined, {
    name: `Riya ${word}`,
    profile: { ...FULL_PROFILE, title: word, specialties: [word, 'Strength'], about: word, approach: [word], achievements: [{ year: 2024, text: word }, { year: null, text: word }], languages: [word], availability: word },
    certificates: [{ ...first, name: word, issuer: word, credential_id: word }],
  });
  await signIn(page);
  await page.getByRole('button', { name: /^Your coach Riya/ }).click();
  const photo = page.getByTestId('coach-photo');
  await expect(photo).toBeInViewport();
  expect(await beyondTheEdge(page)).toEqual([]);
  // The name keeps within the photo it stands on, however many lines it takes. Both measured at once: the sheet may still be sliding up.
  const name = page.getByTestId('coach-profile').getByRole('heading').first();
  expect(await name.evaluate((node, box) => {
    const [inner, outer] = [node.getBoundingClientRect(), box!.getBoundingClientRect()];
    return [inner.top >= outer.top, inner.bottom <= outer.bottom];
  }, await photo.elementHandle())).toEqual([true, true]);
  await page.getByRole('button', { name: new RegExp(`^${word}`) }).click();
  await expect(page.getByText('Certificate', { exact: true })).toBeInViewport();
  expect(await beyondTheEdge(page)).toEqual([]);
  // Taller than this phone, so it scrolls.
  await page.getByRole('button', { name: 'Copy ID' }).scrollIntoViewIfNeeded();
  await expect(page.getByRole('button', { name: 'Copy ID' })).toBeInViewport({ ratio: 1 });
});

test('without a connection the words of the profile are there, and no picture', async ({ page, context }) => {
  const server = await fakeSupabase(page, undefined, full());
  await signIn(page);
  // The small photo has to be there before the connection goes: one still on its way rightly leaves the letter.
  await expect.poll(() => line(page).locator('img').evaluateAll((all) => all.map((img) => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0))).toEqual([true]);
  server.offline = true;
  await context.setOffline(true);
  await openProfile(page);
  const sheet = page.getByTestId('coach-profile');
  await expect(sheet.getByRole('heading')).toHaveText(MIXES[0].headings);
  await expect(page.getByTestId('coach-photo')).toHaveCount(0);
  await page.getByRole('button', { name: /^Certified Personal Trainer/ }).click();
  await expect(page.getByText('T-000001')).toBeInViewport();
  await expect(page.getByTestId('certificate-picture')).toHaveCount(0);
  await expect(page.locator('img[src*="/coach_media/"]:visible')).toHaveCount(1);
});

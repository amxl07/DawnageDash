/** What the page refuses (scripts/page-policy.ts and the headers in vercel.json): what a script that got into it would try, and other sites showing it. */
import { expect, test, type Page } from '@playwright/test';
import { fakeSupabase } from './fake-supabase';
import { NOW, authSession } from './fixtures';
import { pageErrors } from './page-errors';

const openToday = async (page: Page) => {
  await page.clock.setFixedTime(NOW);
  const fake = await fakeSupabase(page, 'coach');
  await page.addInitScript((session) => localStorage.setItem('sb-preview-auth-token', JSON.stringify(session)), authSession('coach'));
  await page.goto('/coach/today');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.waitForLoadState('networkidle');
  return fake;
};
const ran = (page: Page) => page.evaluate(() => (window as unknown as { ran?: string[] }).ran ?? []);

test('a script put into the page doesn’t run: written in it, in an attribute, or from another address', async ({ page }) => {
  const errors = await pageErrors(page);
  const fake = await openToday(page);
  expect(errors).toEqual([]);   // the page itself needs nothing of the kind
  await page.evaluate(() => {
    const written = document.createElement('script');
    written.textContent = '(window.ran = window.ran || []).push("written")';
    document.body.append(written);
    const outside = document.createElement('script');
    outside.src = 'https://evil.invalid/steal.js';
    document.body.append(outside);
    document.body.insertAdjacentHTML('beforeend', '<img src="/no-such-picture" onerror="(window.ran = window.ran || []).push(\'attribute\')">');
  });
  await expect.poll(() => errors.map((e) => e.split(' on /')[0]).sort()).toEqual([
    "the page's policy refused script-src-attr inline",
    "the page's policy refused script-src-elem https://evil.invalid/steal.js",
    "the page's policy refused script-src-elem inline",
  ]);
  expect(await ran(page)).toEqual([]);
  expect(fake.external).toEqual([]);   // nobody was asked
});

test('data goes to the project’s own address only, also not to another Supabase project', async ({ page }) => {
  const fake = await openToday(page);
  const send = (url: string) => page.evaluate((to) => fetch(to, { method: 'POST', body: 'a client’s data' }).then(() => 'sent', () => 'refused'), url);
  expect(await send('https://evil.invalid/collect')).toBe('refused');
  expect(await send('https://someone-else.supabase.co/rest/v1/collect')).toBe('refused');
  expect(fake.external).toEqual([]);   // refused by the page, not by the tests' own network
  expect(await page.evaluate(() => fetch('https://preview.invalid/rest/v1/users?select=id').then((r) => r.status))).toBe(200);
});

test('no other site can show the dashboard in a frame', async ({ page, request, baseURL }) => {
  const headers = (await request.get('/login')).headers();
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['content-security-policy']).toBe("frame-ancestors 'none'");
  // The same server under its other name is another site to the browser.
  const other = `${baseURL!.replace('127.0.0.1', 'localhost')}/other-site`;
  await page.route(other, (route) => route.fulfill({ contentType: 'text/html', body: `<link rel="icon" href="data:,"><h1>Win a prize</h1><iframe src="${baseURL}/login"></iframe>` }));
  await page.goto(other);   // waits for the frame too
  await expect(page.getByRole('heading', { name: 'Win a prize' })).toBeVisible();
  expect(page.frames()).toHaveLength(2);
  expect(await page.frames()[1].evaluate(() => document.getElementById('root'))).toBeNull();
});

test('the saved appearance is still applied before the app has loaded', async ({ page }) => {
  await fakeSupabase(page, 'coach');
  await page.addInitScript(() => localStorage.setItem('dawnage-dash-theme', 'dark'));
  await page.route('**/assets/index-*.js', (route) => route.abort('failed'));
  await page.goto('/login');
  await expect(page.locator('html')).toHaveClass(/\bdark\b/);
});

test('inside the page only a YouTube video can be shown, as the introduction for clients is', async ({ page }) => {
  const errors = await pageErrors(page);
  await openToday(page);
  await page.route('https://www.youtube.com/embed/**', (route) => route.fulfill({ contentType: 'text/html', body: '<p>The video</p>' }));
  const show = (title: string, src: string) => page.evaluate((frame) => { document.body.append(Object.assign(document.createElement('iframe'), frame)); }, { title, src });
  await show('Video', 'https://www.youtube.com/embed/fictional?rel=0');
  await expect(page.frameLocator('iframe[title="Video"]').getByText('The video')).toBeVisible();
  expect(errors).toEqual([]);
  await show('Sign-in that isn’t ours', 'https://evil.invalid/login');
  await expect.poll(() => errors).toContainEqual(expect.stringMatching(/refused frame-src https:\/\/evil\.invalid/));
});

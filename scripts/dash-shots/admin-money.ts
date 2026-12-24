/** What the tests of the admin's Business and Payouts pages share: signing in, and every write with the address it went to. */
import { expect, type Page, type Route } from '@playwright/test';
import { fakeSupabase } from './fake-supabase';
import { NOW, authSession, type Row } from './fixtures';
import { pageErrors } from './page-errors';

export async function asAdmin(page: Page) {
  const errors = await pageErrors(page);
  await page.clock.setFixedTime(NOW);
  await page.setViewportSize({ width: 1440, height: 900 });
  const fake = await fakeSupabase(page, 'admin');
  await page.addInitScript((session) => localStorage.setItem('sb-preview-auth-token', JSON.stringify(session)), authSession('admin'));
  // The fake keeps table, method and body; which rows a change was aimed at is in the address.
  const sent: [string, unknown][] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.hostname !== 'preview.invalid' || !url.pathname.startsWith('/rest/v1/') || ['GET', 'HEAD', 'OPTIONS'].includes(request.method())) return;
    sent.push([`${request.method()} ${url.pathname.slice('/rest/v1/'.length)}${url.search}`, request.postData() ? JSON.parse(request.postData()!) : null]);
  });
  return { ...fake, errors, sent };
}

export const rowId = (tables: Record<string, Row[]>, name: string) => String(tables.users.find((u) => u.full_name === name)!.id);
export const paymentOf = (tables: Record<string, Row[]>, name: string) => tables.client_payments.find((p) => p.client_id === rowId(tables, name))!;

export const main = (page: Page) => page.getByRole('main');
export const row = (page: Page, name: string) => main(page).getByRole('row').filter({ hasText: name });

/** Refuses the reads whose address matches, until the returned call. */
export async function failing(page: Page, pattern: RegExp) {
  const match = (url: URL) => url.hostname === 'preview.invalid' && pattern.test(url.pathname + url.search);
  const answer = (route: Route) => (route.request().method() === 'OPTIONS' || route.request().method() !== 'GET' ? route.fallback() : route.abort('failed'));
  await page.route(match, answer);
  return () => page.unroute(match, answer);
}

/** Holds back the reads whose address matches, until the returned call: a read that waits for its connection. */
export async function held(page: Page, pattern: RegExp) {
  let release = () => {};
  const wait = new Promise<void>((resolve) => { release = resolve; });
  await page.route((url) => url.hostname === 'preview.invalid' && pattern.test(url.pathname + url.search), async (route) => {
    if (route.request().method() !== 'OPTIONS') await wait;
    await route.fallback();
  });
  return release;
}

/** Nothing more is written. */
export async function settled(page: Page, sent: unknown[], count: number) {
  await expect.poll(() => sent.length).toBe(count);
  await page.waitForTimeout(400);
  expect(sent.length).toBe(count);
}

/**
 * Holds the answer to the first request of this method on this table, until the returned call. `arrived` settles once it is waiting:
 * what happens between a write and the reload after it can be arranged.
 */
export async function holdOne(page: Page, method: string, table: string) {
  let release = () => {};
  let came = () => {};
  const wait = new Promise<void>((resolve) => { release = resolve; });
  const arrived = new Promise<void>((resolve) => { came = resolve; });
  let taken = false;
  await page.route((url) => url.hostname === 'preview.invalid' && url.pathname === `/rest/v1/${table}`, async (route) => {
    if (!taken && route.request().method() === method) {
      taken = true;
      came();
      await wait;
    }
    await route.fallback();
  });
  return { release, arrived };
}

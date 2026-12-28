/** What the tests of the admin's Business and Payouts pages share: signing in, and every write with the address it went to. */
import { expect, type Page, type Route } from '@playwright/test';
import { fakeSupabase, isReport } from './fake-supabase';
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
    if (url.hostname !== 'preview.invalid' || !url.pathname.startsWith('/rest/v1/') || ['GET', 'HEAD', 'OPTIONS'].includes(request.method()) || isReport(url)) return;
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
export async function holdOne(page: Page, method: string, table: string, where = /./) {
  let release = () => {};
  let came = () => {};
  const wait = new Promise<void>((resolve) => { release = resolve; });
  const arrived = new Promise<void>((resolve) => { came = resolve; });
  let taken = false;
  await page.route((url) => url.hostname === 'preview.invalid' && url.pathname === `/rest/v1/${table}`, async (route) => {
    if (!taken && route.request().method() === method && where.test(route.request().url())) {
      taken = true;
      came();
      await wait;
    }
    await route.fallback();
  });
  return { release, arrived };
}

const writeOn = (table: string) => (url: URL) => url.hostname === 'preview.invalid' && url.pathname === `/rest/v1/${table}`;

/**
 * The next write of this method on this table arrives and its answer is lost: `arrive` does to the fake's tables what the database did.
 * Held, when `hold` is given, until it settles.
 */
export async function answerLost(page: Page, method: string, table: string, arrive: (body: any) => void, hold?: Promise<void>) {
  let taken = false;
  await page.route(writeOn(table), async (route) => {
    const request = route.request();
    if (taken || request.method() !== method) return route.fallback();
    taken = true;
    arrive(request.postData() ? request.postDataJSON() : null);
    await hold;
    await route.abort('failed');
  });
}

/** Every write of this method on this table is refused by the database, with a code, or by something on the way, without one. */
export async function refused(page: Page, method: string, table: string, error: { code?: string; message: string }, where = /./, status = 400) {
  await page.route(writeOn(table), (route) => (route.request().method() !== method || !where.test(route.request().url()) ? route.fallback()
    : route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(error) })));
}

/** By its markup: while a dialog is open, the messages over it are hidden from a search by role. */
export const toasts = (page: Page) => page.locator('[role="region"][aria-label^="Notifications"]');

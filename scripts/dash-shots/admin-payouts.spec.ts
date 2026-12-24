/** The admin's Payouts page: every write it makes, byte for byte, and what it shows. */
import { expect, test, type Page } from '@playwright/test';
import { asAdmin, failing, held, holdOne, main, row, settled } from './admin-money';
import { COACH_ID, NOW, type Row } from './fixtures';

const PATH = '/admin/payouts';
const STAMP = NOW.toISOString();
let errors: string[];
let sent: [string, unknown][];
let tables: Record<string, Row[]>;

test.beforeEach(async ({ page }) => {
  ({ errors, sent, tables } = await asAdmin(page));
});
test.afterEach(() => { expect(errors).toEqual([]); });

const dialog = (page: Page) => page.getByRole('dialog');
const markPaid = (page: Page, name: string) => row(page, name).getByRole('button', { name: /^Mark (as )?paid/i });
const previousMonth = (page: Page) => main(page).getByRole('button', { name: 'Previous month' }).click();

test('writes: a month’s first payout is added with what was calculated', async ({ page }) => {
  await page.goto(PATH);
  await markPaid(page, 'Riya Menon').click();
  await expect(dialog(page).locator('input[type="number"]')).toHaveValue('14160');
  await dialog(page).getByRole('button', { name: 'Record Payout' }).click();
  await settled(page, sent, 1);
  expect(sent).toEqual([['POST coach_payouts?select=*', {
    coach_id: COACH_ID, payout_month: 12, payout_year: 2026, gross_amount: 47200, commission_percentage: 30, commission_amount: 14160,
    status: 'paid', payment_method: null, payment_date: '2026-12-19', notes: null,
  }]]);
});

test('writes: a pending record is changed, with the amount, method, date and note chosen', async ({ page }) => {
  const record = tables.coach_payouts.find((p) => p.coach_id === COACH_ID && p.payout_month === 11)!;
  await page.goto(PATH);
  await previousMonth(page);
  await markPaid(page, 'Riya Menon').click();
  await expect(dialog(page).locator('input[type="number"]')).toHaveValue('21360');
  await dialog(page).locator('input[type="number"]').fill('1234.567');
  await dialog(page).getByRole('combobox').click();
  await page.getByRole('option', { name: 'Bank Transfer' }).click();
  await dialog(page).locator('input[type="date"]').fill('2026-12-03');
  await dialog(page).getByPlaceholder('Any notes about this payout').fill('Part one');
  await dialog(page).getByRole('button', { name: 'Record Payout' }).click();
  await settled(page, sent, 1);
  expect(sent).toEqual([[`PATCH coach_payouts?id=eq.${record.id}&select=*`, {
    gross_amount: 71200, commission_percentage: 30, commission_amount: 1234.57, status: 'paid',
    payment_method: 'bank_transfer', payment_date: '2026-12-03', notes: 'Part one', updated_at: STAMP,
  }]]);
});

test('writes: cancelling records nothing, and an emptied amount can’t be recorded', async ({ page }) => {
  await page.goto(PATH);
  await markPaid(page, 'Dev Patel').click();
  await dialog(page).locator('input[type="number"]').fill('');
  await expect(dialog(page).getByRole('button', { name: 'Record Payout' })).toBeDisabled();
  await dialog(page).getByRole('button', { name: 'Cancel' }).click();
  await settled(page, sent, 0);
});

const values = (page: Page) => main(page).getByTestId('tile-value');
const tile = (page: Page, name: string) => main(page).getByRole('group', { name });
const cells = (page: Page, name: string) => row(page, name).getByRole('cell');

test('the month’s totals and each coach’s share', async ({ page }) => {
  await page.goto(PATH);
  await expect(main(page).getByRole('heading', { level: 1 })).toHaveText('Payouts');
  await expect(main(page)).toContainText('Payout for December 2026 is due by 4 Jan 2027');
  await expect(values(page)).toHaveText(['₹25,260', '₹0', '₹25,260']);
  await expect(tile(page, 'Payable')).toContainText('3 coaches with earnings');
  await expect(tile(page, 'Paid out')).toContainText('0 payouts completed');
  await expect(row(page, 'Riya Menon')).toContainText('6 clients this month');
  await expect(cells(page, 'Riya Menon')).toHaveText(['30%', '₹47,200', '₹14,160', 'Pending', 'Mark as paid']);
});

test('months by name: back and forward, never past this one; a paid month says how', async ({ page }) => {
  await page.goto(PATH);
  const next = main(page).getByRole('button', { name: 'Next month' });
  await expect(next).toBeDisabled();
  await previousMonth(page);
  await previousMonth(page);
  await expect(main(page).getByRole('heading', { level: 2 })).toHaveText('October 2026 payouts');
  await expect(cells(page, 'Riya Menon').nth(3)).toHaveText('Paid₹18,600 · Bank transfer · 30 Oct 2026');
  await expect(row(page, 'Riya Menon').getByRole('button')).toHaveCount(0);
  await expect(tile(page, 'Paid out')).toContainText('3 payouts completed');
  await next.click();
  await expect(main(page).getByRole('heading', { level: 2 })).toHaveText('November 2026 payouts');
});

test('a coach owed nothing is not “pending”, and a commission never set is not 0 %', async ({ page }) => {
  tables.coach_commissions = tables.coach_commissions.filter((c) => c.coach_id !== COACH_ID);
  await page.goto(PATH);
  await expect(cells(page, 'Riya Menon')).toHaveText(['Not set', '₹47,200', '₹0', 'Nothing due', '']);
});

test('what the figures assume or leave out is said in full', async ({ page }) => {
  tables.users = tables.users.map((u) => (u.full_name === 'Asha Rao' ? { ...u, package_duration: null } : u));
  tables.coach_client_history = tables.coach_client_history.filter((h) => h.client_id !== tables.users.find((u) => u.full_name === 'Vikram Shah')!.id);
  await page.goto(PATH);
  const note = main(page).getByRole('note', { name: 'Check before paying' });
  await expect(note).toContainText('1 client without assignment history (their current coach is assumed): Vikram Shah');
  await expect(note).toContainText('1 client missing package duration (left out of these figures): Asha Rao');
});

test('history: paid and pending, by status and by coach', async ({ page }) => {
  await page.goto(PATH);
  await main(page).getByRole('tab', { name: 'Payout history' }).click();
  const rows = main(page).locator('tbody tr');
  await expect(rows).toHaveCount(6);
  await main(page).getByRole('combobox', { name: 'Status' }).click();
  await page.getByRole('option', { name: 'Paid' }).click();
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText('October 2026');
  await main(page).getByRole('searchbox', { name: 'Search by coach name' }).fill('dev');
  await expect(rows.locator('th, td')).toHaveText(['Dev Patel', 'October 2026', '₹53,000', '25%', '₹13,250', 'Bank transfer', '30 Oct 2026', 'Paid']);
});

for (const [table, retry] of [
  ['coach_payouts', 'Retry payouts'], ['coach_commissions', 'Retry commissions'], ['client_payments', 'Retry payments'], ['coach_client_history', 'Retry coach history'],
] as const) {
  test(`${table} that can’t be read give no figures and no payout to record, and come back`, async ({ page }) => {
    const mend = await failing(page, new RegExp(`/rest/v1/${table}`));
    await page.goto(PATH);
    for (const name of ['Payable', 'Paid out', 'Pending']) await expect(tile(page, name)).toContainText('Couldn\'t load');
    await expect(main(page).getByRole('button', { name: retry, exact: true })).toBeVisible();
    await expect(main(page)).not.toContainText(/₹|No coaches|No payout|Check before paying|0 payouts/);
    await expect(main(page).getByRole('button', { name: /^Mark as paid/ })).toHaveCount(0);
    await mend();
    await main(page).getByRole('button', { name: retry, exact: true }).click();
    await expect(values(page)).toHaveText(['₹25,260', '₹0', '₹25,260']);
    await expect(markPaid(page, 'Riya Menon')).toBeEnabled();
    expect(sent).toEqual([]);
  });
}

test('payouts still being read are not “pending”, and nothing is offered', async ({ page }) => {
  const release = await held(page, /\/rest\/v1\/coach_payouts/);
  await page.goto(PATH);
  await expect(main(page).getByRole('status', { name: 'Loading the payouts' })).toBeVisible();
  await expect(main(page)).not.toContainText(/₹|Pending0|Mark as paid|0 payouts/);
  release();
  await expect(markPaid(page, 'Riya Menon')).toBeEnabled();
});

test('a payout recorded, but not read back, can’t be recorded again', async ({ page }) => {
  await page.goto(PATH);
  await expect(markPaid(page, 'Riya Menon')).toBeEnabled();
  const mend = await failing(page, /\/rest\/v1\/coach_payouts\?select=\*&order/);
  await markPaid(page, 'Riya Menon').click();
  await dialog(page).getByRole('button', { name: 'Record Payout' }).click();
  await expect(main(page)).toContainText('Couldn\'t load payouts again. These figures are from before.');
  await expect(markPaid(page, 'Riya Menon')).toBeDisabled();
  await expect(markPaid(page, 'Dev Patel')).toBeDisabled();
  await mend();
  await main(page).getByRole('button', { name: 'Retry payouts' }).click();
  await expect(cells(page, 'Riya Menon').nth(3)).toContainText('Paid₹14,160');
  await expect(markPaid(page, 'Dev Patel')).toBeEnabled();
  expect(sent).toHaveLength(1);
});

test('at 390 nothing scrolls sideways, and by keyboard the dialog gives the focus back', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(PATH);
  const button = main(page).getByRole('button', { name: 'Mark as paid: Riya Menon' });
  await expect(button).toBeVisible();
  const fits = () => page.evaluate(() => Array.from(document.querySelectorAll('main, main *, html')).every((el) => !['auto', 'scroll'].includes(getComputedStyle(el).overflowX) || el.scrollWidth <= el.clientWidth) && document.documentElement.scrollWidth <= 390);
  expect(await fits()).toBe(true);
  expect((await button.boundingBox())!.height).toBe(44);
  await button.press('Enter');
  await expect(dialog(page)).toContainText('Riya Menon — December 2026');
  await page.waitForTimeout(500);   // the dialog library takes Escape a moment after it opens
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(button).toBeFocused();
  await main(page).getByRole('tab', { name: 'Payout history' }).click();
  await expect(main(page).getByRole('listitem').filter({ hasText: 'Dev Patel' }).first()).toBeVisible();
  expect(await fits()).toBe(true);
});

test('a payout written as the connection drops is not offered again, and is sent once; the warning stays', async ({ page, context }) => {
  tables.users = tables.users.map((u) => (u.full_name === 'Asha Rao' ? { ...u, package_duration: null } : u));
  await page.goto(PATH);
  const note = main(page).getByRole('note', { name: 'Check before paying' });
  await expect(note).toBeVisible();
  const write = await holdOne(page, 'POST', 'coach_payouts');
  await markPaid(page, 'Riya Menon').click();
  await dialog(page).getByRole('button', { name: 'Record Payout' }).click();
  await write.arrived;
  await context.setOffline(true);
  write.release();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(main(page)).toContainText('Waiting for a connection. These figures are from before.');
  await expect(markPaid(page, 'Riya Menon')).toBeDisabled();
  await expect(markPaid(page, 'Dev Patel')).toBeDisabled();
  await expect(note).toBeVisible();
  await context.setOffline(false);
  await expect(cells(page, 'Riya Menon').nth(3)).toContainText('Paid');
  await expect(markPaid(page, 'Dev Patel')).toBeEnabled();
  await expect(main(page)).not.toContainText('Waiting for a connection');
  await settled(page, sent, 1);
});

test('the warning stays with figures from before a failed reload', async ({ page }) => {
  tables.users = tables.users.map((u) => (u.full_name === 'Asha Rao' ? { ...u, package_duration: null } : u));
  await page.goto(PATH);
  await expect(markPaid(page, 'Riya Menon')).toBeEnabled();
  await failing(page, /\/rest\/v1\/coach_payouts\?select=\*&order/);
  await markPaid(page, 'Riya Menon').click();
  await dialog(page).getByRole('button', { name: 'Record Payout' }).click();
  await expect(main(page)).toContainText('These figures are from before.');
  await expect(main(page).getByRole('note', { name: 'Check before paying' })).toBeVisible();
});

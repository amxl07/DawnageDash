/** The admin's Payouts page: every write it makes, byte for byte, and what it shows. */
import { expect, test, type Page } from '@playwright/test';
import { answerLost, asAdmin, failing, held, holdOne, main, refused, row, settled, toasts } from './admin-money';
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

// ---- Money faults ----

const amountField = (page: Page) => dialog(page).locator('input[type="number"]');
const dateField = (page: Page) => dialog(page).locator('input[type="date"]');
const noteField = (page: Page) => dialog(page).getByPlaceholder('Any notes about this payout');
const recordButton = (page: Page) => dialog(page).getByRole('button', { name: /^Record/ });

for (const [typed, saved] of [['0', 0], ['750.50', 750.5]] as const) {
  test(`a payout amount of ${typed} is saved as typed`, async ({ page }) => {
    await page.goto(PATH);
    await markPaid(page, 'Riya Menon').click();
    await amountField(page).fill(typed);
    await recordButton(page).click();
    await settled(page, sent, 1);
    expect((sent[0][1] as Row).commission_amount).toBe(saved);
  });
}

test('a payout amount below 0 is not sent, and stays to be put right', async ({ page }) => {
  await page.goto(PATH);
  await markPaid(page, 'Riya Menon').click();
  await amountField(page).fill('-5');
  await recordButton(page).click();
  await expect(toasts(page)).toContainText('Enter an amount of 0 or more');
  await expect(toasts(page).locator('li.destructive')).toHaveCount(1);
  await expect(amountField(page)).toHaveValue('-5');
  await settled(page, sent, 0);
});

for (const way of ['Escape', 'the X', 'a click outside', 'Cancel'] as const) {
  test(`a payout dialog closed with ${way} leaves nothing for the next coach`, async ({ page }) => {
    await page.goto(PATH);
    await markPaid(page, 'Riya Menon').click();
    await amountField(page).fill('5');
    await dateField(page).fill('2026-12-01');
    await dialog(page).getByRole('combobox').click();
    await page.getByRole('option', { name: 'Cash' }).click();
    await noteField(page).fill('Left over');
    await page.waitForTimeout(500);   // the dialog library takes Escape and outside clicks a moment after it opens
    if (way === 'Escape') await page.keyboard.press('Escape');
    else if (way === 'Cancel') await dialog(page).getByRole('button', { name: 'Cancel' }).click();
    else if (way === 'the X') await dialog(page).getByRole('button', { name: 'Close' }).click();
    else await page.mouse.click(10, 10);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.clock.setFixedTime(new Date('2026-12-20T04:00:00Z'));
    await markPaid(page, 'Dev Patel').click();
    await expect(dialog(page)).toContainText('Dev Patel');
    await expect(amountField(page)).not.toHaveValue('5');
    await expect(amountField(page)).not.toHaveValue('');
    await expect(dateField(page)).toHaveValue('2026-12-20');
    await expect(dialog(page).getByRole('combobox')).toHaveText('Select method');
    await expect(noteField(page)).toHaveValue('');
  });
}

test.describe('just after midnight in India, on the 1st', () => {
  test.use({ timezoneId: 'Asia/Kolkata' });
  test('the page is on January and a payout is dated that day', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-31T19:30:00Z'));
    await page.goto(PATH);
    await expect(main(page).getByRole('heading', { level: 2 })).toHaveText('January 2027 payouts');
    await markPaid(page, 'Riya Menon').click();
    await expect(dateField(page)).toHaveValue('2027-01-01');
    await recordButton(page).click();
    await settled(page, sent, 1);
    expect(sent[0][1]).toMatchObject({ payout_month: 1, payout_year: 2027, payment_date: '2027-01-01' });
  });
});

const chooseYear = async (page: Page, year: string) => {
  await main(page).getByRole('combobox', { name: 'Year' }).click();
  await page.getByRole('option', { name: year }).click();
};

test('choosing a year never lands on a month that hasn’t come', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-15T06:00:00Z'));
  await page.goto(PATH);
  await previousMonth(page);
  await expect(main(page).getByRole('heading', { level: 2 })).toHaveText('December 2026 payouts');
  await chooseYear(page, '2027');
  await expect(main(page).getByRole('heading', { level: 2 })).toHaveText('January 2027 payouts');
  await expect(main(page).getByRole('button', { name: 'Next month' })).toBeDisabled();
});

// The page can't be steered to a later month any more; a clock that is set back still puts the chosen one in the future.
test('a month after this one has no “Next month” and no “Mark as paid”', async ({ page }) => {
  await page.goto(PATH);
  await expect(markPaid(page, 'Riya Menon')).toBeEnabled();
  await page.clock.setFixedTime(new Date('2026-11-19T04:45:00Z'));
  await main(page).getByRole('tab', { name: 'Payout history' }).click();
  await main(page).getByRole('tab', { name: 'Monthly payouts' }).click();
  await expect(main(page).getByRole('heading', { level: 2 })).toHaveText('December 2026 payouts');
  await expect(main(page).getByRole('button', { name: 'Next month' })).toBeDisabled();
  await expect(row(page, 'Riya Menon')).toContainText('₹14,160');
  await expect(main(page).getByRole('button', { name: /^Mark as paid/ })).toHaveCount(0);
});

test('a dialog left open for a month that is now after this one sends nothing', async ({ page }) => {
  await page.goto(PATH);
  await markPaid(page, 'Riya Menon').click();
  await page.clock.setFixedTime(new Date('2026-11-19T04:45:00Z'));
  await recordButton(page).click();
  await settled(page, sent, 0);
});

test('a payout that arrived but wasn’t answered is read again and said to be perhaps saved', async ({ page }) => {
  await page.goto(PATH);
  await markPaid(page, 'Riya Menon').click();
  await noteField(page).fill('Kept');
  await answerLost(page, 'POST', 'coach_payouts', (body) => { tables.coach_payouts = [...tables.coach_payouts, { id: 'lost', ...body }]; });
  const reread = await held(page, /coach_payouts\?select=\*&order/);
  await recordButton(page).click();
  await expect(toasts(page)).toContainText('No answer from the server');
  await expect(toasts(page)).toContainText('Riya Menon\'s payout for December 2026 may have been saved. Check it before you record it again.');
  await expect(recordButton(page)).toBeDisabled();
  reread();
  await expect(recordButton(page)).toBeEnabled();
  await expect(noteField(page)).toHaveValue('Kept');
  await expect(page.locator('main tbody tr').filter({ hasText: 'Riya Menon' })).toContainText('Paid₹14,160');
  await settled(page, sent, 1);
});

test('a payout the database refuses keeps its own message', async ({ page }) => {
  await page.goto(PATH);
  await markPaid(page, 'Riya Menon').click();
  await noteField(page).fill('Kept');
  await refused(page, 'POST', 'coach_payouts', { code: '23505', message: 'duplicate key value' });
  await recordButton(page).click();
  await expect(toasts(page)).toContainText('duplicate key value');
  await expect(toasts(page)).not.toContainText(/may have been saved|No answer/);
  await expect(recordButton(page)).toBeEnabled();
  await expect(noteField(page)).toHaveValue('Kept');
});

test('a late success of one coach’s payout leaves the next coach’s dialog as it is', async ({ page }) => {
  await page.goto(PATH);
  const write = await holdOne(page, 'POST', 'coach_payouts');
  await markPaid(page, 'Riya Menon').click();
  await recordButton(page).click();
  await write.arrived;
  await dialog(page).getByRole('button', { name: 'Close' }).click();
  await markPaid(page, 'Dev Patel').click();
  await noteField(page).fill('For Dev');
  write.release();
  await expect(toasts(page)).toContainText('Payout recorded successfully');
  await expect(recordButton(page)).toBeEnabled();
  await expect(dialog(page)).toContainText('Dev Patel');
  await expect(noteField(page)).toHaveValue('For Dev');
});

test('a payout still waiting for a connection is recorded for the month it was made for', async ({ page, context }) => {
  await page.goto(PATH);
  await markPaid(page, 'Riya Menon').click();
  await context.setOffline(true);
  await recordButton(page).click();
  await dialog(page).getByRole('button', { name: 'Close' }).click();
  await previousMonth(page);
  await context.setOffline(false);
  await settled(page, sent, 1);
  expect(sent[0][1]).toMatchObject({ payout_month: 12, payout_year: 2026 });
});

// ---- Fix round 1 ----

test('a payout pressed twice at once is sent once', async ({ page }) => {
  await page.goto(PATH);
  await markPaid(page, 'Riya Menon').click();
  await recordButton(page).evaluate((b) => { (b as HTMLButtonElement).click(); (b as HTMLButtonElement).click(); });
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.waitForTimeout(400);
  expect(sent).toHaveLength(1);
});

test('a payout dialog that is fading out after its save can’t send it again', async ({ page }) => {
  await page.goto(PATH);
  await markPaid(page, 'Riya Menon').click();
  await page.addStyleTag({ content: '[role="dialog"][data-state="closed"] { animation-duration: 30s !important; }' });
  await recordButton(page).click();
  await expect(page.locator('main tbody tr').filter({ hasText: 'Riya Menon' })).toContainText('Paid₹14,160');
  const gone = page.locator('[role="dialog"][data-state="closed"] button').filter({ hasText: 'Record Payout' });
  await expect(gone).toBeDisabled();
  await gone.evaluate((b) => (b as HTMLButtonElement).click());
  await settled(page, sent, 1);
});

const sidebar = (page: Page, name: 'Business' | 'Payouts') => page.getByRole('link', { name, exact: true }).first();

test('a payout under way is not offered again after leaving the page and coming back', async ({ page }) => {
  await page.goto('/admin/business');
  await expect(main(page).getByRole('heading', { level: 1 })).toHaveText('Business');
  await sidebar(page, 'Payouts').click();
  const write = await holdOne(page, 'POST', 'coach_payouts');
  await markPaid(page, 'Riya Menon').click();
  await recordButton(page).click();
  await write.arrived;
  await expect(dialog(page).getByRole('button', { name: 'Recording...', exact: true })).toBeDisabled();
  await dialog(page).getByRole('button', { name: 'Close' }).click();
  await markPaid(page, 'Dev Patel').click();   // another coach's, on the same visit: its button keeps its words
  await expect(dialog(page).getByRole('status').filter({ hasText: 'Another payout is still being saved.' })).toBeVisible();
  await expect(dialog(page).getByRole('button', { name: 'Record Payout', exact: true })).toBeDisabled();
  await dialog(page).getByRole('button', { name: 'Close' }).click();
  await sidebar(page, 'Business').click();
  await expect(main(page).getByRole('heading', { level: 1 })).toHaveText('Business');
  await sidebar(page, 'Payouts').click();
  await markPaid(page, 'Dev Patel').click();
  await expect(dialog(page).getByRole('status').filter({ hasText: 'Another payout is still being saved.' })).toBeVisible();
  await expect(recordButton(page)).toBeDisabled();
  write.release();
  await expect(toasts(page)).toContainText('Payout recorded successfullyRiya Menon, December 2026');
  await expect(dialog(page)).not.toContainText('is still being saved');
  await expect(recordButton(page)).toBeEnabled();
  await settled(page, sent, 1);
});

test('a gateway’s error without a code is no answer, and a refusal is named once its dialog is gone', async ({ page }) => {
  await page.goto(PATH);
  await markPaid(page, 'Riya Menon').click();
  await refused(page, 'POST', 'coach_payouts', { message: 'Bad Gateway' }, /./, 502);
  await recordButton(page).click();
  await expect(toasts(page)).toContainText('No answer from the server');
  await expect(toasts(page)).toContainText('Riya Menon\'s payout for December 2026 may have been saved.');
  await dialog(page).getByRole('button', { name: 'Close' }).click();
  let refuse = () => {};
  const wait = new Promise<void>((resolve) => { refuse = resolve; });
  await page.route((url) => url.pathname === '/rest/v1/coach_payouts', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    await wait;
    await route.fulfill({ status: 400, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: '42501', message: 'refused here' }) });
  });
  await markPaid(page, 'Riya Menon').click();
  await recordButton(page).click();
  await dialog(page).getByRole('button', { name: 'Close' }).click();
  await markPaid(page, 'Dev Patel').click();
  refuse();
  await expect(toasts(page)).toContainText('Riya Menon: refused here');
});

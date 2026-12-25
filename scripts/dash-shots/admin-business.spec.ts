/** The admin's Business page: every write it makes, byte for byte, and what it shows. */
import { expect, test, type Page } from '@playwright/test';
import { answerLost, asAdmin, failing, held, holdOne, main, paymentOf, refused, row, rowId, settled, toasts } from './admin-money';
import { COACH_ID, NOW, type Row } from './fixtures';

const PATH = '/admin/business';
const STAMP = NOW.toISOString();
let errors: string[];
let sent: [string, unknown][];
let tables: Record<string, Row[]>;

test.beforeEach(async ({ page }) => {
  ({ errors, sent, tables } = await asAdmin(page));
});
test.afterEach(() => { expect(errors).toEqual([]); });

const dialog = (page: Page) => page.getByRole('dialog');
const open = async (page: Page, tab: 'Payments' | 'Commissions') => {
  await page.goto(PATH);
  await main(page).getByRole('tab', { name: tab }).click();
};
const pick = async (page: Page, option: string) => {
  await dialog(page).getByRole('combobox').click();
  await page.getByRole('option', { name: option, exact: true }).click();
};

test('writes: a first deal amount is added as pending', async ({ page }) => {
  const asha = rowId(tables, 'Asha Rao');
  tables.client_payments = tables.client_payments.filter((p) => p.client_id !== asha);
  await open(page, 'Payments');
  await row(page, 'Asha Rao').getByTitle('Set deal amount').click();
  await dialog(page).getByPlaceholder('e.g. 30000').fill('30000.50');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await settled(page, sent, 1);
  expect(sent).toEqual([['POST client_payments?select=*', { client_id: asha, total_amount: 30000.5, payment_status: 'pending', notes: null }]]);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('writes: editing a deal amount changes that client’s row only', async ({ page }) => {
  const asha = rowId(tables, 'Asha Rao');
  const payment = paymentOf(tables, 'Asha Rao');
  await open(page, 'Payments');
  await row(page, 'Asha Rao').getByTitle('Edit deal amount').click();
  await expect(dialog(page).getByPlaceholder('e.g. 30000')).toHaveValue('61200');
  await dialog(page).getByPlaceholder('e.g. 30000').fill('');
  await dialog(page).getByRole('button', { name: 'Save' }).click();   // not an amount: nothing is sent
  await dialog(page).getByPlaceholder('e.g. 30000').fill('50000');
  await dialog(page).getByPlaceholder('e.g. 3-month package, referred by...').fill('Renewal');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await settled(page, sent, 2);
  expect(sent).toEqual([
    [`PATCH client_payments?client_id=eq.${asha}&select=*`, { total_amount: 50000, notes: 'Renewal', updated_at: STAMP }],
    [`PATCH client_payments?id=eq.${payment.id}`, { payment_status: 'pending', updated_at: STAMP }],
  ]);
});

test('writes: a payment with its method and note, then the status that follows', async ({ page }) => {
  const payment = paymentOf(tables, 'Asha Rao');
  await open(page, 'Payments');
  await row(page, 'Asha Rao').getByTitle('Record payment').click();
  await dialog(page).getByRole('button', { name: 'Record Payment' }).click();   // no amount: nothing is sent
  await dialog(page).getByPlaceholder('e.g. 15000').fill('15000.25');
  await dialog(page).locator('input[type="date"]').fill('2026-12-17');
  await pick(page, 'UPI');
  await dialog(page).getByPlaceholder('e.g. First installment').fill('First installment');
  await dialog(page).getByRole('button', { name: 'Record Payment' }).click();
  await settled(page, sent, 2);
  expect(sent).toEqual([
    ['POST payment_transactions?select=*', { client_payment_id: payment.id, amount: 15000.25, payment_date: '2026-12-17', payment_method: 'upi', notes: 'First installment' }],
    [`PATCH client_payments?id=eq.${payment.id}`, { payment_status: 'partial', updated_at: STAMP }],
  ]);
});

test('writes: a payment with nothing but the amount is dated today and completes the deal', async ({ page }) => {
  const payment = paymentOf(tables, 'Sana Qureshi');
  await open(page, 'Payments');
  await row(page, 'Sana Qureshi').getByTitle('Record payment').click();
  await dialog(page).getByPlaceholder('e.g. 15000').fill('12000');
  await dialog(page).getByRole('button', { name: 'Record Payment' }).click();
  await settled(page, sent, 2);
  expect(sent).toEqual([
    ['POST payment_transactions?select=*', { client_payment_id: payment.id, amount: 12000, payment_date: '2026-12-19', payment_method: null, notes: null }],
    [`PATCH client_payments?id=eq.${payment.id}`, { payment_status: 'paid', updated_at: STAMP }],
  ]);
});

test('writes: deleting a transaction asks first, deletes once, then recalculates', async ({ page }) => {
  const payment = paymentOf(tables, 'Sana Qureshi');
  const transaction = tables.payment_transactions.find((t) => t.client_payment_id === payment.id)!;
  await open(page, 'Payments');
  await row(page, 'Sana Qureshi').getByTitle('View transactions').click();
  page.once('dialog', (asked) => void asked.accept());   // the browser's own question, where the page still uses it
  await dialog(page).locator('button:has(svg.lucide-trash2)').click();
  const ask = page.getByRole('alertdialog');
  if (await ask.count()) await ask.getByRole('button', { name: 'Delete' }).click();
  await settled(page, sent, 2);
  expect(sent).toEqual([
    [`DELETE payment_transactions?id=eq.${transaction.id}`, null],
    [`PATCH client_payments?id=eq.${payment.id}`, { payment_status: 'pending', updated_at: STAMP }],
  ]);
});

test('writes: a commission is changed for that coach only', async ({ page }) => {
  await open(page, 'Commissions');
  await row(page, 'Riya Menon').getByTitle('Set commission %').click();
  await expect(dialog(page).getByPlaceholder('e.g. 15')).toHaveValue('30');
  await dialog(page).getByPlaceholder('e.g. 15').fill('101');
  await dialog(page).getByRole('button', { name: 'Save' }).click();   // not a percentage: nothing is sent
  await dialog(page).getByPlaceholder('e.g. 15').fill('27.5');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await settled(page, sent, 1);
  expect(sent).toEqual([[`PATCH coach_commissions?coach_id=eq.${COACH_ID}&select=*`, { commission_percentage: 27.5, updated_at: STAMP }]]);
});

test('writes: a coach’s first commission is added', async ({ page }) => {
  tables.coach_commissions = tables.coach_commissions.filter((c) => c.coach_id !== COACH_ID);
  await open(page, 'Commissions');
  await row(page, 'Riya Menon').getByTitle('Set commission %').click();
  await expect(dialog(page).getByPlaceholder('e.g. 15')).toHaveValue('');
  await dialog(page).getByPlaceholder('e.g. 15').fill('0');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await settled(page, sent, 1);
  expect(sent).toEqual([['POST coach_commissions?select=*', { coach_id: COACH_ID, commission_percentage: 0 }]]);
});

const tile = (page: Page, name: string) => main(page).getByRole('group', { name });
const values = (page: Page) => main(page).getByTestId('tile-value');
const region = (page: Page, name: string) => main(page).getByRole('region', { name });

test('the overview’s totals, statuses, earnings and latest payments', async ({ page }) => {
  await page.goto(PATH);
  await expect(main(page).getByRole('heading', { level: 1 })).toHaveText('Business');
  await expect(values(page)).toHaveText(['₹4,65,600', '₹3,01,200', '₹1,64,400', '₹84,300']);
  await expect(tile(page, 'Collected')).toContainText('65% of revenue');
  await expect(tile(page, 'Pending')).toContainText('3 partly paid · 2 pending');
  await expect(tile(page, 'Coach commissions')).toContainText('Of money collected · net ₹2,16,900');
  await expect(region(page, 'Payment status breakdown').getByRole('listitem')).toHaveText(['Paid 9 · 64%', 'Partly paid 3 · 22%', 'Pending 2 · 14%', 'No deal set 0 · 0%']);
  await expect(region(page, 'Coach earnings').getByRole('row').filter({ hasText: 'Riya Menon' }).getByRole('cell')).toHaveText(['30%', '8', '₹1,80,000', '₹54,000']);
  const recent = region(page, 'Recent transactions').locator('tbody tr');
  await expect(recent).toHaveCount(10);
  await expect(recent.first().locator('th, td')).toHaveText(['Zoya Ansari', '29 Nov 2026', '₹12,000', 'Bank transfer', '–']);
});

test('a deal of a deleted account is still revenue, and takes no client out of “No deal set”', async ({ page }) => {
  tables.client_payments = tables.client_payments.map((p) => (p.client_id === rowId(tables, 'Tara Bose') ? { ...p, client_id: null } : p));
  await page.goto(PATH);
  await expect(tile(page, 'Revenue')).toContainText('14 client deals');
  await expect(region(page, 'Payment status breakdown').getByRole('listitem').last()).toHaveText(/^No deal set 1 /);
});

test('payments: each client’s amounts and state, filtered and searched', async ({ page }) => {
  tables.client_payments = tables.client_payments.filter((p) => p.client_id !== rowId(tables, 'Vikram Shah'));
  await open(page, 'Payments');
  await expect(row(page, 'Asha Rao').getByRole('cell')).toHaveText(['Riya Menon', '₹61,200', '₹0', '₹61,200', 'Pending', '']);
  await expect(row(page, 'Sana Qureshi').getByRole('cell')).toHaveText(['Riya Menon', '₹24,000', '₹12,000', '₹12,000', 'Partly paid', '']);
  await expect(row(page, 'Priya Nair').getByRole('cell')).toHaveText(['Riya Menon', '₹12,000', '₹12,000', '₹0', 'Paid', '']);
  await expect(row(page, 'Vikram Shah').getByRole('cell')).toHaveText(['Riya Menon', '–', '–', '–', 'No deal set', '']);
  await expect(row(page, 'Vikram Shah').getByRole('button')).toHaveCount(1);
  const names = main(page).locator('tbody th span.font-semibold');
  await main(page).getByRole('combobox', { name: 'Status' }).click();
  await page.getByRole('option', { name: 'Partly paid' }).click();
  await expect(names).toHaveCount(3);
  await main(page).getByRole('searchbox', { name: 'Search by client, email or coach' }).fill('meera');
  await expect(names).toHaveText(['Meghna Sethi']);
});

test('commissions: “Not set” is not 0 %, and the totals say what they count', async ({ page }) => {
  tables.coach_commissions = tables.coach_commissions.filter((c) => c.coach_id !== COACH_ID);
  await open(page, 'Commissions');
  await expect(row(page, 'Riya Menon').getByRole('cell').first()).toHaveText('Not set');
  await expect(row(page, 'Dev Patel').getByRole('cell').first()).toHaveText('25%');
  await expect(main(page).getByRole('region', { name: 'Totals' })).toContainText('All deals, with or without a coach');
  await main(page).getByRole('searchbox', { name: 'Search coaches' }).fill('dev');
  await expect(main(page).locator('tbody tr')).toHaveCount(1);
});

test('the payment history shows paise, adds up, and follows a delete', async ({ page }) => {
  const payment = paymentOf(tables, 'Sana Qureshi');
  tables.payment_transactions = [...tables.payment_transactions, { id: 'half', client_payment_id: payment.id, amount: 100.5, payment_date: '2026-12-17', payment_method: 'cash', notes: 'Part', created_at: STAMP }];
  await open(page, 'Payments');
  await row(page, 'Sana Qureshi').getByRole('button', { name: 'View transactions of Sana Qureshi' }).click();
  await expect(dialog(page)).toContainText('Sana Qureshi · Deal: ₹24,000');
  await expect(dialog(page).getByRole('listitem').first()).toContainText(/₹100\.50.*17 Dec 2026 · Cash.*Part/);
  await expect(dialog(page)).toContainText('Total Paid₹12,100.50');
  await expect(dialog(page)).toContainText('Remaining₹11,899.50');

  const bin = dialog(page).getByRole('button', { name: 'Delete ₹100.50 of 17 Dec 2026' });
  await bin.press('Enter');
  const ask = page.getByRole('alertdialog');
  await expect(ask.getByRole('heading')).toHaveText('Delete ₹100.50 from Sana Qureshi, 17 Dec 2026?');
  await ask.getByRole('button', { name: 'Keep it' }).press('Enter');
  await expect(ask).toHaveCount(0);
  await expect(bin).toBeFocused();
  await settled(page, sent, 0);
  await bin.press('Enter');
  await expect(ask.getByRole('button', { name: 'Keep it' })).toBeFocused();
  await page.waitForTimeout(500);   // the dialog library takes Escape a moment after the question opens
  await page.keyboard.press('Escape');
  await expect(ask).toHaveCount(0);
  await expect(dialog(page)).toBeVisible();
  await settled(page, sent, 0);

  await bin.click();
  await ask.getByRole('button', { name: 'Delete' }).dblclick();
  await settled(page, sent, 2);
  await expect(dialog(page).getByRole('listitem')).toHaveCount(1);
  await expect(dialog(page)).toContainText('Total Paid₹12,000');
});

test('a history that can’t be read is not “no payments”, and comes back with Retry', async ({ page }) => {
  await open(page, 'Payments');
  const mend = await failing(page, /payment_transactions\?.*client_payment_id=eq/);
  await row(page, 'Sana Qureshi').getByTitle('View transactions').click();
  await expect(dialog(page)).toContainText('Couldn\'t load the payment history');
  await expect(dialog(page)).not.toContainText(/No payments|Total Paid|Remaining/);
  await mend();
  await dialog(page).getByRole('button', { name: 'Retry payment history' }).click();
  await expect(dialog(page)).toContainText('Total Paid₹12,000');
});

for (const [table, retry, broken] of [
  ['client_payments', 'Retry payments', ['Revenue', 'Collected', 'Pending', 'Coach commissions']],
  ['payment_transactions', 'Retry transactions', ['Collected', 'Pending', 'Coach commissions']],
  ['coach_commissions', 'Retry commissions', ['Coach commissions']],
] as const) {
  test(`${table} that can’t be read are not ₹0 or “nothing”, nothing is recorded from them, and they come back`, async ({ page }) => {
    const mend = await failing(page, new RegExp(`/rest/v1/${table}`));
    await page.goto(PATH);
    for (const name of broken) await expect(tile(page, name)).toContainText('Couldn\'t load');
    await expect(main(page)).not.toContainText(/₹0|No transactions|No coaches|No deals/);
    await main(page).getByRole('tab', { name: 'Commissions' }).click();
    await expect(main(page).getByRole('button', { name: retry })).toBeVisible();
    await expect(main(page).getByTitle('Set commission %')).toHaveCount(0);
    await expect(main(page).getByRole('table')).toHaveCount(0);
    await main(page).getByRole('tab', { name: 'Payments' }).click();
    if (table !== 'coach_commissions') await expect(main(page).getByTitle(/deal amount|Record payment/)).toHaveCount(0);
    await mend();
    if (table !== 'coach_commissions') await main(page).getByRole('button', { name: retry }).click();
    await main(page).getByRole('tab', { name: 'Commissions' }).click();
    if (table === 'coach_commissions') await main(page).getByRole('button', { name: retry }).click();
    await expect(row(page, 'Riya Menon').getByRole('cell').first()).toHaveText('30%');
    await main(page).getByRole('tab', { name: 'Overview' }).click();
    await expect(values(page)).toHaveText(['₹4,65,600', '₹3,01,200', '₹1,64,400', '₹84,300']);
    expect(sent).toEqual([]);
  });
}

test('figures from before a failed refresh stay, say so, and offer no further writes', async ({ page }) => {
  await open(page, 'Payments');
  const mend = await failing(page, /\/rest\/v1\/client_payments\?select=\*&order/);
  await row(page, 'Asha Rao').getByTitle('Edit deal amount').click();
  await dialog(page).getByPlaceholder('e.g. 30000').fill('50000');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(main(page)).toContainText('Couldn\'t load payments again. These figures are from before.');
  await expect(row(page, 'Asha Rao').getByTitle('Record payment')).toBeDisabled();
  await expect(row(page, 'Asha Rao')).toContainText('₹61,200');
  await mend();
  await main(page).getByRole('button', { name: 'Retry payments' }).click();
  await expect(row(page, 'Asha Rao').getByRole('cell').nth(1)).toHaveText('₹50,000');
  await expect(row(page, 'Asha Rao').getByTitle('Record payment')).toBeEnabled();
});

test('figures still being read are not ₹0, and nothing is offered', async ({ page }) => {
  const release = await held(page, /\/rest\/v1\/client_payments/);
  await page.goto(PATH);
  await expect(tile(page, 'Revenue').getByRole('status', { name: 'Loading' })).toBeVisible();
  await expect(main(page).getByRole('status', { name: 'Loading the payment statuses' })).toBeVisible();
  await expect(main(page)).not.toContainText(/₹|No transactions/);
  await main(page).getByRole('tab', { name: 'Payments' }).click();
  await expect(main(page).getByRole('status', { name: 'Loading the payments' })).toBeVisible();
  await expect(main(page).getByTitle(/deal amount|Record payment/)).toHaveCount(0);
  release();
  await expect(row(page, 'Asha Rao').getByTitle('Record payment')).toBeEnabled();
});

test('at 390 nothing scrolls sideways, and each client’s actions are 44px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const fits = () => page.evaluate(() => Array.from(document.querySelectorAll('main, main *, html')).every((el) => !['auto', 'scroll'].includes(getComputedStyle(el).overflowX) || el.scrollWidth <= el.clientWidth) && document.documentElement.scrollWidth <= 390);
  await page.goto(PATH);
  await expect(values(page).first()).toHaveText('₹4,65,600');
  expect(await fits()).toBe(true);
  for (const tab of ['Payments', 'Commissions']) {
    await main(page).getByRole('tab', { name: tab }).click();
    await expect(main(page).getByRole('listitem').filter({ hasText: 'Riya Menon' }).first()).toBeVisible();
    expect(await fits()).toBe(true);
  }
  await main(page).getByRole('tab', { name: 'Payments' }).click();
  const button = main(page).getByRole('button', { name: 'Record payment from Asha Rao' });
  const box = (await button.boundingBox())!;
  expect([box.width, box.height]).toEqual([44, 44]);
  await button.click();
  await expect(dialog(page)).toContainText('Asha Rao — Deal: ₹61,200');
});

test('by keyboard: a dialog opens from its button and gives the focus back', async ({ page }) => {
  await open(page, 'Payments');
  for (const title of ['Edit deal amount', 'Record payment', 'View transactions']) {
    const button = row(page, 'Asha Rao').getByTitle(title);
    await button.press('Enter');
    await expect(dialog(page)).toBeVisible();
    await page.waitForTimeout(500);   // the dialog library takes Escape a moment after it opens
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    await expect(button).toBeFocused();
  }
});

test('a payment written as the connection drops is not offered again, and is sent once', async ({ page, context }) => {
  await open(page, 'Payments');
  const status = await holdOne(page, 'PATCH', 'client_payments');   // the write's last request
  await row(page, 'Sana Qureshi').getByTitle('Record payment').click();
  await dialog(page).getByPlaceholder('e.g. 15000').fill('2000');
  await dialog(page).getByRole('button', { name: 'Record Payment' }).click();
  await status.arrived;
  await context.setOffline(true);
  status.release();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(main(page)).toContainText('Waiting for a connection. These figures are from before.');
  await expect(row(page, 'Sana Qureshi').getByRole('cell').nth(2)).toHaveText('₹12,000');
  for (const title of ['Edit deal amount', 'Record payment']) await expect(row(page, 'Sana Qureshi').getByTitle(title)).toBeDisabled();
  await row(page, 'Sana Qureshi').getByTitle('View transactions').click();   // it writes nothing, so it still opens
  for (const bin of await dialog(page).getByRole('button', { name: /^Delete/ }).all()) await expect(bin).toBeDisabled();
  await dialog(page).getByRole('button', { name: 'Close' }).click();
  await context.setOffline(false);
  await expect(row(page, 'Sana Qureshi').getByRole('cell').nth(2)).toHaveText('₹14,000');
  await expect(row(page, 'Sana Qureshi').getByTitle('Record payment')).toBeEnabled();
  await expect(main(page)).not.toContainText('Waiting for a connection');
  await settled(page, sent, 2);   // the payment and the status, each once
});

// A dialog opened while an earlier write is still on its way: when that write lands, the figures are read again underneath it.
for (const { dialogName, tab, opener, name, field, typed } of [
  { dialogName: 'deal', tab: 'Payments', opener: 'Edit deal amount', name: 'Save', field: 'e.g. 30000', typed: '50000' },
  { dialogName: 'payment', tab: 'Payments', opener: 'Record payment', name: 'Record Payment', field: 'e.g. 15000', typed: '700' },
  { dialogName: 'commission', tab: 'Commissions', opener: 'Set commission %', name: 'Save', field: 'e.g. 15', typed: '40' },
] as const) {
  test(`the ${dialogName} dialog keeps what is typed and can’t be saved while the figures are read again`, async ({ page }) => {
    await open(page, 'Payments');
    // The earlier write is of another kind, so that its success leaves this dialog open.
    const first = dialogName === 'payment' ? 'Edit deal amount' : 'Record payment';
    const write = await holdOne(page, 'PATCH', 'client_payments');
    await row(page, 'Sana Qureshi').getByTitle(first).click();
    await dialog(page).getByRole('spinbutton').fill('24000');
    await dialog(page).getByRole('button', { name: first === 'Record payment' ? 'Record Payment' : 'Save' }).click();
    await write.arrived;
    await dialog(page).getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await main(page).getByRole('tab', { name: tab }).click();
    await row(page, tab === 'Payments' ? 'Asha Rao' : 'Riya Menon').getByTitle(opener).click();
    await dialog(page).getByPlaceholder(field).fill(typed);
    // The page's own reload: saving a deal also reads it, to work its status out.
    const reload = await holdOne(page, 'GET', 'client_payments', /select=\*/);
    write.release();
    await reload.arrived;
    const save = dialog(page).getByRole('button', { name, exact: true });
    await expect(save).toBeDisabled();
    await expect(dialog(page).getByPlaceholder(field)).toHaveValue(typed);
    reload.release();
    await expect(save).toBeEnabled();
    await expect(dialog(page).getByPlaceholder(field)).toHaveValue(typed);
  });
}

// ---- Money faults ----

const amountField = (page: Page) => dialog(page).getByPlaceholder('e.g. 15000');
const dateField = (page: Page) => dialog(page).locator('input[type="date"]');
const noteField = (page: Page) => dialog(page).getByPlaceholder('e.g. First installment');
const recordButton = (page: Page) => dialog(page).getByRole('button', { name: 'Record Payment' });
const openPayment = async (page: Page, name: string) => { await row(page, name).getByTitle('Record payment').click(); };
const fillPayment = async (page: Page, amount: string) => {
  await amountField(page).fill(amount);
  await dateField(page).fill('2026-12-01');
  await pick(page, 'Cash');
  await noteField(page).fill('Left over');
};
const expectFresh = async (page: Page, day = '2026-12-19') => {
  await expect(amountField(page)).toHaveValue('');
  await expect(dateField(page)).toHaveValue(day);
  await expect(dialog(page).getByRole('combobox')).toHaveText('Select method');
  await expect(noteField(page)).toHaveValue('');
};

for (const way of ['Escape', 'Cancel', 'the X', 'a click outside'] as const) {
  test(`a payment dialog closed with ${way} leaves nothing for the next client`, async ({ page }) => {
    await open(page, 'Payments');
    await openPayment(page, 'Sana Qureshi');
    await fillPayment(page, '700');
    await page.waitForTimeout(500);   // the dialog library takes Escape and outside clicks a moment after it opens
    if (way === 'Escape') await page.keyboard.press('Escape');
    else if (way === 'Cancel') await dialog(page).getByRole('button', { name: 'Cancel' }).click();
    else if (way === 'the X') await dialog(page).getByRole('button', { name: 'Close' }).click();
    else await page.mouse.click(10, 10);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await openPayment(page, 'Asha Rao');
    await expect(dialog(page)).toContainText('Asha Rao');
    await expectFresh(page);
    await settled(page, sent, 0);
  });
}

test('a page left open overnight offers the new day', async ({ page }) => {
  await open(page, 'Payments');
  await openPayment(page, 'Asha Rao');
  await expect(dateField(page)).toHaveValue('2026-12-19');
  await dialog(page).getByRole('button', { name: 'Cancel' }).click();
  await page.clock.setFixedTime(new Date('2026-12-20T04:00:00Z'));
  await openPayment(page, 'Asha Rao');
  await expect(dateField(page)).toHaveValue('2026-12-20');
});

test.describe('just after midnight in India, on the 1st', () => {
  test.use({ timezoneId: 'Asia/Kolkata' });
  test('a payment is dated that day, not the London one', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-31T19:30:00Z'));
    await open(page, 'Payments');
    await openPayment(page, 'Asha Rao');
    await expect(dateField(page)).toHaveValue('2027-01-01');
    await amountField(page).fill('100');
    await recordButton(page).click();
    await settled(page, sent, 2);
    expect((sent[0][1] as Row).payment_date).toBe('2027-01-01');
  });
});

const NOT_UPDATED = 'Its status couldn\'t be updated. It will be worked out again with the next payment.';
for (const broken of ['the read of the deal', 'the read of the transactions', 'the write of the status'] as const) {
  const breakIt = async (page: Page) => {
    if (broken === 'the read of the deal') await failing(page, /client_payments\?select=total_amount/);
    else if (broken === 'the read of the transactions') await failing(page, /payment_transactions\?select=amount/);
    else await refused(page, 'PATCH', 'client_payments', { code: '42501', message: 'refused' });
  };
  const patches = broken === 'the write of the status' ? 1 : 0;

  test(`when ${broken} fails after a payment, the payment counts and no wrong status is written`, async ({ page }) => {
    const payment = paymentOf(tables, 'Sana Qureshi');
    await open(page, 'Payments');
    await openPayment(page, 'Sana Qureshi');
    await amountField(page).fill('2000');
    await breakIt(page);
    await recordButton(page).click();
    await expect(toasts(page)).toContainText('Payment recorded');
    await expect(toasts(page)).toContainText(NOT_UPDATED);
    await expect(toasts(page).locator('li.destructive')).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(row(page, 'Sana Qureshi').getByRole('cell').nth(2)).toHaveText('₹14,000');
    await settled(page, sent, 1 + patches);
    expect(sent.map(([to]) => to)).toEqual(['POST payment_transactions?select=*', ...(patches ? [`PATCH client_payments?id=eq.${payment.id}`] : [])]);
    expect(paymentOf(tables, 'Sana Qureshi').payment_status).toBe('partial');
  });

  test(`when ${broken} fails after a delete, it says so and writes no wrong status`, async ({ page }) => {
    const payment = paymentOf(tables, 'Sana Qureshi');
    const transaction = tables.payment_transactions.find((t) => t.client_payment_id === payment.id)!;
    await open(page, 'Payments');
    await row(page, 'Sana Qureshi').getByTitle('View transactions').click();
    await expect(dialog(page)).toContainText('Total Paid₹12,000');
    await breakIt(page);
    await dialog(page).getByRole('button', { name: /^Delete/ }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
    await expect(toasts(page)).toContainText('Transaction deleted');
    await expect(toasts(page)).toContainText(NOT_UPDATED);
    await expect(toasts(page).locator('li.destructive')).toHaveCount(0);
    await expect(dialog(page)).toContainText('No payments recorded yet');
    await settled(page, sent, 1 + patches);
    expect(sent.map(([to]) => to)).toEqual([`DELETE payment_transactions?id=eq.${transaction.id}`, ...(patches ? [`PATCH client_payments?id=eq.${payment.id}`] : [])]);
  });
}

test('a payment that arrived but wasn’t answered is shown, said to be perhaps saved, and there once', async ({ page }) => {
  const payment = paymentOf(tables, 'Sana Qureshi');
  const mine = () => tables.payment_transactions.filter((t) => t.client_payment_id === payment.id);
  await open(page, 'Payments');
  await openPayment(page, 'Sana Qureshi');
  await fillPayment(page, '2000');
  await expect(dialog(page)).toContainText('Sana Qureshi — Deal: ₹24,000 · Paid so far: ₹12,000');
  await answerLost(page, 'POST', 'payment_transactions', (body) => { tables.payment_transactions = [...tables.payment_transactions, { id: 'lost', created_at: STAMP, ...body }]; });
  const reread = await held(page, /payment_transactions\?select=\*&order/);
  await recordButton(page).click();
  await expect(toasts(page)).toContainText('No answer from the server');
  await expect(toasts(page)).toContainText('Sana Qureshi\'s payment may have been saved. Check their figures before you record it again.');
  await expect(recordButton(page)).toBeDisabled();
  await expect(amountField(page)).toHaveValue('2000');
  await expect(noteField(page)).toHaveValue('Left over');
  reread();
  await expect(recordButton(page)).toBeEnabled();
  await expect(dialog(page)).toContainText('Paid so far: ₹14,000');
  await expect(page.locator('main tbody tr').filter({ hasText: 'Sana Qureshi' }).locator('td').nth(2)).toHaveText('₹14,000');
  await expect(amountField(page)).toHaveValue('2000');
  await expect(dateField(page)).toHaveValue('2026-12-01');
  await settled(page, sent, 2);   // the payment, then its status
  expect(mine()).toHaveLength(2);   // the fixture's one and this one
});

test('a delete that arrived but wasn’t answered is read again', async ({ page }) => {
  await open(page, 'Payments');
  await row(page, 'Sana Qureshi').getByTitle('View transactions').click();
  await expect(dialog(page)).toContainText('Total Paid₹12,000');
  const payment = paymentOf(tables, 'Sana Qureshi');
  await answerLost(page, 'DELETE', 'payment_transactions', () => { tables.payment_transactions = tables.payment_transactions.filter((t) => t.client_payment_id !== payment.id); });
  await dialog(page).getByRole('button', { name: /^Delete/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(toasts(page)).toContainText('No answer from the server');
  await expect(toasts(page)).toContainText('Sana Qureshi\'s payment may have been deleted. Check their payments before you delete it again.');
  await expect(dialog(page)).toContainText('No payments recorded yet');
  await settled(page, sent, 2);
  expect(sent[1]).toEqual([`PATCH client_payments?id=eq.${payment.id}`, { payment_status: 'pending', updated_at: STAMP }]);
});

test('a delete whose answer is lost after its dialog was closed doesn’t open it again', async ({ page }) => {
  await open(page, 'Payments');
  await row(page, 'Sana Qureshi').getByTitle('View transactions').click();
  let lose = () => {};
  await answerLost(page, 'DELETE', 'payment_transactions', () => {}, new Promise<void>((resolve) => { lose = resolve; }));
  await dialog(page).getByRole('button', { name: /^Delete/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await dialog(page).getByRole('button', { name: 'Close' }).click();
  lose();
  await expect(toasts(page)).toContainText('No answer from the server');
  await settled(page, sent, 2);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

for (const { what, tab, opener, name, method, table, field, typed, button, words } of [
  { what: 'deal amount', tab: 'Payments', opener: 'Edit deal amount', name: 'Asha Rao', method: 'PATCH', table: 'client_payments', field: 'e.g. 30000', typed: '50000', button: 'Save', words: 'Asha Rao\'s deal amount' },
  { what: 'commission', tab: 'Commissions', opener: 'Set commission %', name: 'Riya Menon', method: 'PATCH', table: 'coach_commissions', field: 'e.g. 15', typed: '40', button: 'Save', words: 'Riya Menon\'s commission' },
] as const) {
  test(`a ${what} that wasn’t answered is read again and said to be perhaps saved`, async ({ page }) => {
    await open(page, tab);
    await row(page, name).getByTitle(opener).click();
    await dialog(page).getByPlaceholder(field).fill(typed);
    await answerLost(page, method, table, (body) => {
      tables[table] = tables[table].map((r) => (r[table === 'client_payments' ? 'client_id' : 'coach_id'] === rowId(tables, name) ? { ...r, ...body } : r));
    });
    const reread = await held(page, new RegExp(`${table}\\?select=\\*&order`));
    await dialog(page).getByRole('button', { name: button, exact: true }).click();
    await expect(toasts(page)).toContainText('No answer from the server');
    await expect(toasts(page)).toContainText(`${words} may have been saved. Check it before you set it again.`);
    await expect(dialog(page).getByRole('button', { name: button, exact: true })).toBeDisabled();
    reread();
    await expect(dialog(page).getByRole('button', { name: button, exact: true })).toBeEnabled();
    await expect(dialog(page).getByPlaceholder(field)).toHaveValue(typed);
    await expect(page.locator('main tbody tr').filter({ hasText: name })).toContainText(table === 'client_payments' ? '₹50,000' : '40%');
    await settled(page, sent, table === 'client_payments' ? 2 : 1);
  });
}

test('a payment the database refuses keeps its own message, and what was typed', async ({ page }) => {
  await open(page, 'Payments');
  await openPayment(page, 'Sana Qureshi');
  await fillPayment(page, '2000');
  await refused(page, 'POST', 'payment_transactions', { code: '42501', message: 'new row violates row-level security policy' });
  await recordButton(page).click();
  await expect(toasts(page)).toContainText('Error');
  await expect(toasts(page)).toContainText('new row violates row-level security policy');
  await expect(toasts(page)).not.toContainText(/may have been saved|No answer/);
  await expect(recordButton(page)).toBeEnabled();
  await expect(amountField(page)).toHaveValue('2000');
  await expect(noteField(page)).toHaveValue('Left over');
  await settled(page, sent, 1);
});

// A success that comes late: the dialog open by then is another one, and keeps what is in it.
for (const { what, tab, opener, method, table, field, button, typed, first, next, words } of [
  { what: 'payment', tab: 'Payments', opener: 'Record payment', method: 'POST', table: 'payment_transactions', field: 'e.g. 15000', button: /^Record/, typed: '700', first: 'Sana Qureshi', next: 'Asha Rao', words: 'Payment recorded successfully' },
  { what: 'payment (same client, opened again)', tab: 'Payments', opener: 'Record payment', method: 'POST', table: 'payment_transactions', field: 'e.g. 15000', button: /^Record/, typed: '700', first: 'Sana Qureshi', next: 'Sana Qureshi', words: 'Payment recorded successfully' },
  { what: 'deal', tab: 'Payments', opener: 'Edit deal amount', method: 'PATCH', table: 'client_payments', field: 'e.g. 30000', button: /^Sav/, typed: '50000', first: 'Sana Qureshi', next: 'Asha Rao', words: 'Deal amount set successfully' },
  { what: 'commission', tab: 'Commissions', opener: 'Set commission %', method: 'PATCH', table: 'coach_commissions', field: 'e.g. 15', button: /^Sav/, typed: '40', first: 'Riya Menon', next: 'Dev Patel', words: 'Commission updated successfully' },
] as const) {
  test(`a late success of a ${what} leaves the dialog opened since as it is`, async ({ page }) => {
    await open(page, tab);
    const write = await holdOne(page, method, table);
    await row(page, first).getByTitle(opener).click();
    await dialog(page).getByPlaceholder(field).fill('25');
    await dialog(page).getByRole('button', { name: button }).click();
    await write.arrived;
    await dialog(page).getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await row(page, next).getByTitle(opener).click();
    await dialog(page).getByPlaceholder(field).fill(typed);
    write.release();
    await expect(toasts(page)).toContainText(words);
    await expect(dialog(page).getByRole('button', { name: button })).toBeEnabled();
    await expect(dialog(page)).toContainText(next);
    await expect(dialog(page).getByPlaceholder(field)).toHaveValue(typed);
  });
}

test('nothing paid yet is “Paid so far: ₹0” in the payment dialog', async ({ page }) => {
  await open(page, 'Payments');
  await openPayment(page, 'Asha Rao');
  await expect(dialog(page)).toContainText('Asha Rao — Deal: ₹61,200 · Paid so far: ₹0');
});

for (const { why, name, before, typed, after } of [
  { why: 'a raised deal is no longer “Paid”', name: 'Priya Nair', before: 'paid', typed: '24000', after: 'partial' },
  { why: 'saving a deal as it was puts a wrong status right', name: 'Asha Rao', before: 'paid', typed: '61200', after: 'pending' },
] as const) {
  test(why, async ({ page }) => {
    const id = paymentOf(tables, name).id;
    tables.client_payments = tables.client_payments.map((p) => (p.id === id ? { ...p, payment_status: before } : p));
    await open(page, 'Payments');
    await row(page, name).getByTitle('Edit deal amount').click();
    await dialog(page).getByPlaceholder('e.g. 30000').fill(typed);
    await dialog(page).getByRole('button', { name: 'Save' }).click();
    await settled(page, sent, 2);
    expect(sent[1]).toEqual([`PATCH client_payments?id=eq.${id}`, { payment_status: after, updated_at: STAMP }]);
    await expect(toasts(page)).toContainText('Deal amount set successfully');
    await expect(row(page, name)).toContainText(after === 'partial' ? 'Partly paid' : 'Pending');
  });
}

for (const broken of ['the read of the transactions', 'the write of the status'] as const) {
  test(`when ${broken} fails after a deal is edited, the amount counts as saved and no wrong status is written`, async ({ page }) => {
    await open(page, 'Payments');
    await row(page, 'Priya Nair').getByTitle('Edit deal amount').click();
    await dialog(page).getByPlaceholder('e.g. 30000').fill('24000');
    if (broken === 'the read of the transactions') await failing(page, /payment_transactions\?select=amount/);
    else await refused(page, 'PATCH', 'client_payments', { code: '42501', message: 'refused' }, /\?id=eq\./);
    await dialog(page).getByRole('button', { name: 'Save' }).click();
    await expect(toasts(page)).toContainText('Deal amount saved');
    await expect(toasts(page)).toContainText(NOT_UPDATED);
    await expect(toasts(page).locator('li.destructive')).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(row(page, 'Priya Nair').getByRole('cell').nth(1)).toHaveText('₹24,000');
    await settled(page, sent, broken === 'the write of the status' ? 2 : 1);
    expect(paymentOf(tables, 'Priya Nair').payment_status).toBe('paid');
  });
}

// ---- Fix round 1 ----

/** The dialog takes half a minute to fade out, so that it can be pressed while it goes. */
const slowFade = (page: Page) => page.addStyleTag({ content: '[role="dialog"][data-state="closed"] { animation-duration: 30s !important; }' });
const leaving = (page: Page) => page.locator('[role="dialog"][data-state="closed"]');
const press = (button: HTMLElement | SVGElement) => (button as HTMLButtonElement).click();

for (const { what, tab, name, opener, field, typed, button, method, table, shown } of [
  { what: 'payment', tab: 'Payments', name: 'Sana Qureshi', opener: 'Record payment', field: 'e.g. 15000', typed: '700', button: 'Record Payment', method: 'POST', table: 'payment_transactions', shown: '₹12,700' },
  { what: 'deal amount', tab: 'Payments', name: 'Asha Rao', opener: 'Edit deal amount', field: 'e.g. 30000', typed: '50000', button: 'Save', method: 'PATCH', table: 'client_payments', shown: '₹50,000' },
  { what: 'commission', tab: 'Commissions', name: 'Riya Menon', opener: 'Set commission %', field: 'e.g. 15', typed: '40', button: 'Save', method: 'PATCH', table: 'coach_commissions', shown: '40%' },
] as const) {
  // A deal's save is followed by its status: that is a second PATCH, and not a second save.
  const saves = () => sent.filter(([to]) => to.startsWith(`${method} ${table}?`) && !to.includes('?id=eq.'));

  test(`a ${what} pressed twice at once is sent once`, async ({ page }) => {
    await open(page, tab);
    await row(page, name).getByTitle(opener).click();
    await dialog(page).getByPlaceholder(field).fill(typed);
    await dialog(page).getByRole('button', { name: button, exact: true }).evaluate((b) => { (b as HTMLButtonElement).click(); (b as HTMLButtonElement).click(); });
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.waitForTimeout(400);
    expect(saves()).toHaveLength(1);
  });

  test(`a ${what} dialog that is fading out after its save can’t send it again`, async ({ page }) => {
    await open(page, tab);
    await row(page, name).getByTitle(opener).click();
    await dialog(page).getByPlaceholder(field).fill(typed);
    await slowFade(page);
    await dialog(page).getByRole('button', { name: button, exact: true }).click();
    await expect(page.locator('main tbody tr').filter({ hasText: name })).toContainText(shown);   // the figures are back
    const gone = leaving(page).locator('button').filter({ hasText: new RegExp(`^${button}$`) });
    await expect(gone).toBeDisabled();
    await gone.evaluate(press);
    await page.waitForTimeout(400);
    expect(saves()).toHaveLength(1);
  });
}

const sidebar = (page: Page, name: 'Business' | 'Payouts') => page.getByRole('link', { name, exact: true }).first();
const BUSY = 'Another payment is still being saved.';

/** Both pages have been opened, so that leaving and coming back needs nothing from the network. */
const visitBoth = async (page: Page) => {
  await page.goto('/admin/payouts');
  await expect(main(page).getByRole('heading', { level: 1 })).toHaveText('Payouts');
  await sidebar(page, 'Business').click();
  await main(page).getByRole('tab', { name: 'Payments' }).click();
};
const leaveAndReturn = async (page: Page) => {
  await sidebar(page, 'Payouts').click();
  await expect(main(page).getByRole('heading', { level: 1 })).toHaveText('Payouts');
  await sidebar(page, 'Business').click();
  await main(page).getByRole('tab', { name: 'Payments' }).click();
};

for (const how of ['an answer that is still out', 'no connection'] as const) {
  test(`a payment under way with ${how} is not offered again after leaving the page and coming back`, async ({ page, context }) => {
    const payment = paymentOf(tables, 'Sana Qureshi');
    await visitBoth(page);
    const write = how === 'no connection' ? null : await holdOne(page, 'POST', 'payment_transactions');
    await openPayment(page, 'Sana Qureshi');
    await amountField(page).fill('2000');
    if (!write) await context.setOffline(true);
    await recordButton(page).click();
    await write?.arrived;
    await dialog(page).getByRole('button', { name: 'Close' }).click();
    await leaveAndReturn(page);
    await openPayment(page, 'Sana Qureshi');
    await amountField(page).fill('2000');
    await expect(dialog(page).getByRole('status').filter({ hasText: BUSY })).toBeVisible();
    await expect(dialog(page).getByRole('button', { name: /^Record/ })).toBeDisabled();
    if (write) write.release();
    else await context.setOffline(false);
    await expect(toasts(page)).toContainText('Payment recorded successfully');
    await expect(dialog(page)).toContainText('Paid so far: ₹14,000');
    await expect(dialog(page)).not.toContainText(BUSY);
    await expect(recordButton(page)).toBeEnabled();
    await expect(amountField(page)).toHaveValue('2000');
    expect(tables.payment_transactions.filter((t) => t.client_payment_id === payment.id)).toHaveLength(2);
    await settled(page, sent, 2);
  });
}

test('a payment that ends while another page is open has its figures read again', async ({ page }) => {
  await visitBoth(page);
  const write = await holdOne(page, 'POST', 'payment_transactions');
  await openPayment(page, 'Sana Qureshi');
  await amountField(page).fill('2000');
  await recordButton(page).click();
  await write.arrived;
  await dialog(page).getByRole('button', { name: 'Close' }).click();
  await sidebar(page, 'Payouts').click();
  write.release();
  await expect(toasts(page)).toContainText('Payment recorded successfully');
  await sidebar(page, 'Business').click();
  await main(page).getByRole('tab', { name: 'Payments' }).click();
  await expect(row(page, 'Sana Qureshi').getByRole('cell').nth(2)).toHaveText('₹14,000');
});

for (const { kind, tab, opener, method, table, field, button, first, next, own, normal } of [
  { kind: 'payment', tab: 'Payments', opener: 'Record payment', method: 'POST', table: 'payment_transactions', field: 'e.g. 15000', button: /^Record/, first: 'Sana Qureshi', next: 'Asha Rao' , own: 'Recording...', normal: 'Record Payment' },
  { kind: 'deal amount', tab: 'Payments', opener: 'Edit deal amount', method: 'PATCH', table: 'client_payments', field: 'e.g. 30000', button: /^Sav/, first: 'Sana Qureshi', next: 'Asha Rao' , own: 'Saving...', normal: 'Save' },
  { kind: 'commission', tab: 'Commissions', opener: 'Set commission %', method: 'PATCH', table: 'coach_commissions', field: 'e.g. 15', button: /^Sav/, first: 'Riya Menon', next: 'Dev Patel' , own: 'Saving...', normal: 'Save' },
] as const) {
  test(`while a ${kind} is on its way, another dialog of that kind says why it waits, and its own says nothing`, async ({ page }) => {
    await open(page, tab);
    const write = await holdOne(page, method, table);
    await row(page, first).getByTitle(opener).click();
    await dialog(page).getByPlaceholder(field).fill('25');
    await dialog(page).getByRole('button', { name: button }).click();
    await write.arrived;
    await expect(dialog(page).getByRole('button', { name: own, exact: true })).toBeDisabled();
    await expect(dialog(page)).not.toContainText('is still being saved');
    await dialog(page).getByRole('button', { name: 'Close' }).click();
    await row(page, next).getByTitle(opener).click();
    await expect(dialog(page).getByRole('status').filter({ hasText: `Another ${kind} is still being saved.` })).toBeVisible();
    await expect(dialog(page).getByRole('button', { name: normal, exact: true })).toBeDisabled();
    await expect(dialog(page)).not.toContainText(own);
    write.release();
    await expect(dialog(page)).not.toContainText('is still being saved');
  });
}

test('while a delete is on its way, no delete is offered, also after leaving the page', async ({ page }) => {
  await visitBoth(page);
  await row(page, 'Sana Qureshi').getByTitle('View transactions').click();
  const write = await holdOne(page, 'DELETE', 'payment_transactions');
  await dialog(page).getByRole('button', { name: /^Delete/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await write.arrived;
  await dialog(page).getByRole('button', { name: 'Close' }).click();
  await leaveAndReturn(page);
  await row(page, 'Sana Qureshi').getByTitle('View transactions').click();
  await expect(dialog(page).getByRole('button', { name: /^Delete/ })).toBeDisabled();
  write.release();
  await expect(toasts(page)).toContainText('Transaction deleted');
  await expect(dialog(page)).toContainText('No payments recorded yet');   // the history opened on this visit
});

test('a delete that succeeds after its history was closed doesn’t open it again', async ({ page }) => {
  await open(page, 'Payments');
  await row(page, 'Sana Qureshi').getByTitle('View transactions').click();
  const write = await holdOne(page, 'DELETE', 'payment_transactions');
  await dialog(page).getByRole('button', { name: /^Delete/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await write.arrived;
  await dialog(page).getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  write.release();
  await expect(toasts(page)).toContainText('Transaction deleted');
  await settled(page, sent, 2);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('the success messages name the client and the amount', async ({ page }) => {
  await open(page, 'Payments');
  await openPayment(page, 'Sana Qureshi');
  await amountField(page).fill('5000');
  await recordButton(page).click();
  await expect(toasts(page)).toContainText('Payment recorded successfullySana Qureshi, ₹5,000');
  await row(page, 'Sana Qureshi').getByTitle('View transactions').click();
  await dialog(page).getByRole('button', { name: 'Delete ₹5,000 of 19 Dec 2026' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(toasts(page)).toContainText('Transaction deletedSana Qureshi, ₹5,000');
});

test('when the status can’t be updated, the client is named before that is said', async ({ page }) => {
  await open(page, 'Payments');
  await openPayment(page, 'Sana Qureshi');
  await amountField(page).fill('5000');
  await failing(page, /payment_transactions\?select=amount/);
  await recordButton(page).click();
  await expect(toasts(page)).toContainText(`Payment recordedSana Qureshi, ₹5,000. ${NOT_UPDATED}`);
});

test('a lost answer that comes over another client’s dialog names its own client', async ({ page }) => {
  await open(page, 'Payments');
  await openPayment(page, 'Sana Qureshi');
  await amountField(page).fill('2000');
  let lose = () => {};
  await answerLost(page, 'POST', 'payment_transactions', () => {}, new Promise<void>((resolve) => { lose = resolve; }));
  await recordButton(page).click();
  await dialog(page).getByRole('button', { name: 'Close' }).click();
  await openPayment(page, 'Asha Rao');
  lose();
  await expect(toasts(page)).toContainText('Sana Qureshi\'s payment may have been saved. Check their figures before you record it again.');
});

for (const { what, tab, opener, field, button, method, table, first, next } of [
  { what: 'payment', tab: 'Payments', opener: 'Record payment', field: 'e.g. 15000', button: /^Record/, method: 'POST', table: 'payment_transactions', first: 'Sana Qureshi', next: 'Asha Rao' },
  { what: 'deal', tab: 'Payments', opener: 'Edit deal amount', field: 'e.g. 30000', button: /^Sav/, method: 'PATCH', table: 'client_payments', first: 'Sana Qureshi', next: 'Asha Rao' },
  { what: 'commission', tab: 'Commissions', opener: 'Set commission %', field: 'e.g. 15', button: /^Sav/, method: 'PATCH', table: 'coach_commissions', first: 'Riya Menon', next: 'Dev Patel' },
] as const) {
  test(`a refused ${what} is named once its dialog is no longer the open one`, async ({ page }) => {
    await open(page, tab);
    let refuse = () => {};
    const wait = new Promise<void>((resolve) => { refuse = resolve; });
    await page.route((url) => url.pathname === `/rest/v1/${table}`, async (route) => {
      if (route.request().method() !== method) return route.fallback();
      await wait;
      await route.fulfill({ status: 400, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: '42501', message: 'refused here' }) });
    });
    await row(page, first).getByTitle(opener).click();
    await dialog(page).getByPlaceholder(field).fill('25');
    await dialog(page).getByRole('button', { name: button }).click();
    await dialog(page).getByRole('button', { name: 'Close' }).click();
    await row(page, next).getByTitle(opener).click();
    refuse();
    await expect(toasts(page)).toContainText(`${first}: refused here`);
  });
}

for (const what of ['payment', 'deal'] as const) {
  test(`a lost answer of a ${what} is followed by its status`, async ({ page }) => {
    const payment = paymentOf(tables, 'Sana Qureshi');   // 12,000 of 24,000 paid
    const status = [`PATCH client_payments?id=eq.${payment.id}`, { payment_status: what === 'payment' ? 'paid' : 'partial', updated_at: STAMP }];
    tables.client_payments = tables.client_payments.map((p) => (p.id === payment.id && what === 'deal' ? { ...p, payment_status: 'paid' } : p));
    await open(page, 'Payments');
    if (what === 'payment') {
      await openPayment(page, 'Sana Qureshi');
      await amountField(page).fill('12000');
      await answerLost(page, 'POST', 'payment_transactions', (body) => { tables.payment_transactions = [...tables.payment_transactions, { id: 'lost', created_at: STAMP, ...body }]; });
      await recordButton(page).click();
    } else {
      await row(page, 'Sana Qureshi').getByTitle('Edit deal amount').click();
      await dialog(page).getByPlaceholder('e.g. 30000').fill('30000');
      await answerLost(page, 'PATCH', 'client_payments', (body) => { tables.client_payments = tables.client_payments.map((p) => (p.id === payment.id ? { ...p, ...body } : p)); });
      await dialog(page).getByRole('button', { name: 'Save' }).click();
    }
    await expect(toasts(page)).toContainText('No answer from the server');
    await settled(page, sent, 2);
    expect(sent[1]).toEqual(status);
    await expect(page.locator('main tbody tr').filter({ hasText: 'Sana Qureshi' })).toContainText(what === 'payment' ? 'Paid' : 'Partly paid');
  });
}

test('with nothing getting through, a lost payment writes no status and says only that', async ({ page }) => {
  await open(page, 'Payments');
  await openPayment(page, 'Sana Qureshi');
  await amountField(page).fill('2000');
  await page.route(/preview\.invalid\/rest\//, (route) => (route.request().method() === 'OPTIONS' ? route.fallback() : route.abort('failed')));
  await recordButton(page).click();
  await expect(toasts(page)).toContainText('No answer from the server');
  await expect(toasts(page).locator('li')).toHaveCount(1);
  await settled(page, sent, 1);
});

test('a first deal whose answer is lost is one write', async ({ page }) => {
  const asha = rowId(tables, 'Asha Rao');
  tables.client_payments = tables.client_payments.filter((p) => p.client_id !== asha);
  await open(page, 'Payments');
  await row(page, 'Asha Rao').getByTitle('Set deal amount').click();
  await dialog(page).getByPlaceholder('e.g. 30000').fill('30000');
  await answerLost(page, 'POST', 'client_payments', () => {});
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(toasts(page)).toContainText('No answer from the server');
  await settled(page, sent, 1);
});

test('a history opened while a payment is out shows it once it is read, without a flash or losing the focus', async ({ page }) => {
  const payment = paymentOf(tables, 'Sana Qureshi');
  await open(page, 'Payments');
  await openPayment(page, 'Sana Qureshi');
  await amountField(page).fill('2000');
  let lose = () => {};
  await answerLost(page, 'POST', 'payment_transactions', () => {}, new Promise<void>((resolve) => { lose = resolve; }));
  await recordButton(page).click();
  await dialog(page).getByRole('button', { name: 'Close' }).click();
  await row(page, 'Sana Qureshi').getByTitle('View transactions').click();
  await expect(dialog(page)).toContainText('Total Paid₹12,000');
  const close = dialog(page).getByRole('button', { name: 'Close' });
  await close.focus();
  const reread = await held(page, /payment_transactions\?select=\*&client_payment_id=eq/);
  const asked = page.waitForRequest(/payment_transactions\?select=\*&client_payment_id=eq/);
  tables.payment_transactions = [...tables.payment_transactions, { id: 'lost', client_payment_id: payment.id, amount: 2000, payment_date: '2026-12-19', payment_method: null, notes: null, created_at: STAMP }];
  lose();
  await expect(toasts(page)).toContainText('No answer from the server');
  await asked;
  await expect(dialog(page).getByRole('listitem')).toHaveCount(1);   // what was there stays while it is read
  await expect(dialog(page).getByRole('status', { name: 'Loading the payment history' })).toHaveCount(0);
  reread();
  await expect(dialog(page).getByRole('listitem')).toHaveCount(2);
  await expect(dialog(page)).toContainText('Total Paid₹14,000');
  await expect(close).toBeFocused();
  await close.click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

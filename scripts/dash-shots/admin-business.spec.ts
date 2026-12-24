/** The admin's Business page: every write it makes, byte for byte, and what it shows. */
import { expect, test, type Page } from '@playwright/test';
import { asAdmin, failing, held, holdOne, main, paymentOf, row, rowId, settled } from './admin-money';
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
  await open(page, 'Payments');
  await row(page, 'Asha Rao').getByTitle('Edit deal amount').click();
  await expect(dialog(page).getByPlaceholder('e.g. 30000')).toHaveValue('61200');
  await dialog(page).getByPlaceholder('e.g. 30000').fill('');
  await dialog(page).getByRole('button', { name: 'Save' }).click();   // not an amount: nothing is sent
  await dialog(page).getByPlaceholder('e.g. 30000').fill('50000');
  await dialog(page).getByPlaceholder('e.g. 3-month package, referred by...').fill('Renewal');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await settled(page, sent, 1);
  expect(sent).toEqual([[`PATCH client_payments?client_id=eq.${asha}&select=*`, { total_amount: 50000, notes: 'Renewal', updated_at: STAMP }]]);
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
    const reload = await holdOne(page, 'GET', 'client_payments');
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

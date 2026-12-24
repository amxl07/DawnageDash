import assert from 'node:assert/strict';
import test from 'node:test';
import { clampMonth, dateWords, dueWords, localDay, methodWords, moneyStatus, monthNotBegun, paymentParts, paymentStatusFor, payoutAmount, periodWords, rupees, rupeesExact, writeFailure } from '../client/src/lib/admin-money';

test('rupees in Indian grouping: 0 is ₹0, a missing amount is a dash', () => {
  assert.equal(rupees(465600), '₹4,65,600');
  assert.equal(rupees(0), '₹0');
  assert.equal(rupees(-0.001), '₹0');
  assert.equal(rupees(-5000), '-₹5,000');
  assert.equal(rupees(null), '–');
  assert.equal(rupees(undefined), '–');
  assert.equal(rupees(Number.NaN), '–');
  assert.equal(rupees(1234.57), '₹1,235');
});

test('a single record or a dialog shows its paise, and only when it has some', () => {
  assert.equal(rupeesExact(1234.57), '₹1,234.57');
  assert.equal(rupeesExact(15000.5), '₹15,000.50');
  assert.equal(rupeesExact(12000), '₹12,000');
  assert.equal(rupeesExact(0.1 + 0.2), '₹0.30');
  assert.equal(rupeesExact(5000.000000001), '₹5,000');
  assert.equal(rupeesExact(null), '–');
});

test('every status has its word; overdue is known but never made up', () => {
  assert.deepEqual(moneyStatus('paid'), { tone: 'success', label: 'Paid' });
  assert.deepEqual(moneyStatus('partial'), { tone: 'warning', label: 'Partly paid' });
  assert.deepEqual(moneyStatus('pending'), { tone: 'neutral', label: 'Pending' });
  assert.deepEqual(moneyStatus('overdue'), { tone: 'danger', label: 'Overdue' });
  assert.deepEqual(moneyStatus('no_deal'), { tone: 'neutral', label: 'No deal set' });
  assert.deepEqual(moneyStatus('refunded'), { tone: 'neutral', label: 'refunded' });
});

test('the breakdown counts every deal and every client without one, in whole shares of 100', () => {
  const clients = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  // The third deal belongs to a deleted account: it must not take a client out of "No deal set".
  const payments = [{ client_id: 'a', payment_status: 'paid' }, { client_id: 'b', payment_status: 'partial' }, { client_id: null, payment_status: 'paid' }];
  const parts = paymentParts(clients, payments);
  assert.deepEqual(parts.map((p) => [p.name, p.count, p.share]), [['Paid', 2, 50], ['Partly paid', 1, 25], ['Pending', 0, 0], ['No deal set', 1, 25]]);
  assert.equal(paymentParts(clients, [{ client_id: 'a', payment_status: 'overdue' }]).find((p) => p.name === 'Overdue')?.count, 1);
  assert.deepEqual(paymentParts([], []).map((p) => p.share), [0, 0, 0, 0]);
});

test('dates, months and methods in words', () => {
  assert.equal(dateWords('2026-12-17'), '17 Dec 2026');
  assert.equal(dateWords(null), '–');
  assert.equal(dateWords('soon'), 'soon');
  assert.equal(periodWords(12, 2026), 'December 2026');
  assert.equal(dueWords(12, 2026), '4 Jan 2027');
  assert.equal(dueWords(1, 2026), '4 Feb 2026');
  assert.equal(methodWords('bank_transfer'), 'Bank transfer');
  assert.equal(methodWords('upi'), 'UPI');
  assert.equal(methodWords(null), '–');
  assert.equal(methodWords('net_banking'), 'Net banking');
});

test('the day is the one where the admin is, not the one in London', () => {
  const zone = process.env.TZ;
  process.env.TZ = 'Asia/Kolkata';
  try {
    const oneAm = new Date('2026-12-31T19:30:00Z');   // 01:00 on 1 January in India
    assert.equal(oneAm.toISOString().slice(0, 10), '2026-12-31');
    assert.equal(localDay(oneAm), '2027-01-01');
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
});

test('a month that hasn’t come yet is never the chosen one', () => {
  const june = new Date(2026, 5, 15);
  for (let month = 1; month <= 12; month++) {
    assert.equal(clampMonth(month, 2025, june), month);
    assert.equal(clampMonth(month, 2026, june), Math.min(month, 6));
    assert.equal(clampMonth(month, 2027, june), 6);
    assert.equal(monthNotBegun(month, 2025, june), false);
    assert.equal(monthNotBegun(month, 2026, june), month > 6);
    assert.equal(monthNotBegun(month, 2027, june), true);
  }
});

test('the status that follows from the payments, summed in whole paise', () => {
  assert.equal(paymentStatusFor(['3333.33', '3333.33', '3333.34'], '10000'), 'paid');
  assert.equal(paymentStatusFor([0.1, 0.7], 0.8), 'paid');   // 0.7999999999999999 as rupees
  assert.equal(paymentStatusFor([10000.01], 10000), 'paid');
  assert.equal(paymentStatusFor([9999.99], 10000), 'partial');
  assert.equal(paymentStatusFor([0.01], 10000), 'partial');
  assert.equal(paymentStatusFor([], 10000), 'pending');
  assert.equal(paymentStatusFor([0], 10000), 'pending');
});

test('a payout amount is what was typed, to the paisa; less than 0 or not a number is none', () => {
  assert.equal(payoutAmount('0'), 0);
  assert.equal(payoutAmount('750.50'), 750.5);
  assert.equal(payoutAmount('1234.567'), 1234.57);
  for (const typed of ['-5', '-0.01', '-0.001', '', '  ', 'abc', '12abc', 'Infinity', '1e400']) assert.equal(payoutAmount(typed), null, typed);
});

test('a lost answer names who it is about; a refusal keeps its own words, with the name once its dialog is gone', () => {
  const lost = { message: 'TypeError: Failed to fetch', code: '' };
  const said = (what: Parameters<typeof writeFailure>[1], about: Parameters<typeof writeFailure>[2]) => writeFailure(lost, what, about).description;
  assert.deepEqual(writeFailure(lost, 'payment', { name: 'Sana Kapoor', open: true }), {
    title: 'No answer from the server', description: 'Sana Kapoor\'s payment may have been saved. Check their figures before you record it again.', variant: 'destructive',
  });
  assert.equal(said('deal amount', { name: 'Sana Kapoor' }), 'Sana Kapoor\'s deal amount may have been saved. Check it before you set it again.');
  assert.equal(said('delete', { name: 'Sana Kapoor' }), 'Sana Kapoor\'s payment may have been deleted. Check their payments before you delete it again.');
  assert.equal(said('payout', { name: 'Rahul Menon', period: 'November 2026' }), 'Rahul Menon\'s payout for November 2026 may have been saved. Check it before you record it again.');
  assert.equal(said('commission', { name: 'Rahul Menon' }), 'Rahul Menon\'s commission may have been saved. Check it before you set it again.');
  assert.equal(said('payment', {}), 'This client\'s payment may have been saved. Check their figures before you record it again.');
  assert.equal(said('commission', {}), 'This coach\'s commission may have been saved. Check it before you set it again.');
  assert.equal(writeFailure({ message: 'Bad Gateway' }, 'payout', { period: 'May 2026' }).description, 'This coach\'s payout for May 2026 may have been saved. Check it before you record it again.');
  const refusal = { message: 'refused', code: '42501' };
  assert.deepEqual(writeFailure(refusal, 'payment', { name: 'Sana Kapoor', open: true }), { title: 'Error', description: 'refused', variant: 'destructive' });
  assert.equal(writeFailure(refusal, 'payment', { name: 'Sana Kapoor' }).description, 'Sana Kapoor: refused');
});

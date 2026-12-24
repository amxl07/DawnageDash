import assert from 'node:assert/strict';
import test from 'node:test';
import { dateWords, dueWords, methodWords, moneyStatus, paymentParts, periodWords, rupees, rupeesExact } from '../client/src/lib/admin-money';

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

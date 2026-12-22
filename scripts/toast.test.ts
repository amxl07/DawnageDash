// Which messages stay on screen when another one comes (N6 of the 11b re-review).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reducer } from '../client/src/hooks/use-toast';

type State = Parameters<typeof reducer>[0];
const add = (state: State, id: string, title: string, duration?: number): State => reducer(state, { type: 'ADD_TOAST', toast: { id, title, duration, open: true } });
const ids = (s: State) => s.toasts.map((t) => t.id);

test('one message at a time, but one that waits to be closed is not replaced', () => {
  let s = add(add({ toasts: [] }, '1', 'Saved'), '2', 'Copied');
  assert.deepEqual(ids(s), ['2']);
  s = add(add(s, '3', "Couldn't publish Asha's plan.", Infinity), '4', 'Copied');
  assert.deepEqual(ids(s), ['4', '3']);
  s = add(s, '5', "Couldn't publish Priya's plan.", Infinity);
  assert.deepEqual(ids(s), ['5', '3']);
  assert.deepEqual(ids(add(s, '6', "Couldn't publish Asha's plan.", Infinity)), ['6', '5']);   // the same news again: once
});
test('a closed message makes room', () => {
  const s = add({ toasts: [] }, '1', "Couldn't publish Asha's plan.", Infinity);
  assert.deepEqual(ids(add({ toasts: s.toasts.map((t) => ({ ...t, open: false })) }, '2', 'Copied')), ['2']);
});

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
test('a newer message about the same takes the place of the old one, whatever it says', () => {
  const about = (id: string, title: string, what?: string) => ({ type: 'ADD_TOAST' as const, toast: { id, title, about: what, duration: Infinity, open: true } });
  let s = reducer({ toasts: [] }, about('1', "Couldn't publish Asha's plan.", 'plan:asha'));
  s = reducer(s, about('2', "Couldn't publish Priya's plan.", 'plan:priya'));
  s = reducer(s, about('3', "Couldn't confirm that Asha's plan was saved.", 'plan:asha'));
  assert.deepEqual(ids(s), ['3', '2']);
  assert.deepEqual(ids(reducer(reducer(s, about('4', 'One')), about('5', 'Two'))), ['5', '4', '3', '2']);   // about nothing in particular: both stay
});
test('a closed message makes room', () => {
  const s = add({ toasts: [] }, '1', "Couldn't publish Asha's plan.", Infinity);
  assert.deepEqual(ids(add({ toasts: s.toasts.map((t) => ({ ...t, open: false })) }, '2', 'Copied')), ['2']);
});

test('two messages about different things both wait, even with the same words in the title', () => {
  const about = (id: string, what: string) => ({ type: 'ADD_TOAST' as const, toast: { id, title: "Asha Rao's weekly check-in", about: what, duration: Infinity, open: true } });
  let s = reducer(reducer({ toasts: [] }, about('1', 'mark:one')), about('2', 'mark:two'));
  assert.deepEqual(ids(s), ['2', '1']);
  s = reducer(s, about('3', 'mark:one'));
  assert.deepEqual(ids(s), ['3', '2']);
});

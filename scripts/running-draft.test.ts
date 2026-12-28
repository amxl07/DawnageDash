/** What the coach types in the running plan's editor, and the plan it becomes. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { planProblems, type PlannedRun, type RunWeek } from '../shared/running-plan';
import { leavingPath } from '../client/src/lib/leave-guard';
import {
  blankRun, blankWeeks, byDay, copyReplaces, draftOf, freeDay, laterWeeks, mondays, planProblemsOf, startMonday, weeksOf, type WeekDraft,
} from '../client/src/lib/running-draft';

const ids = () => { let n = 0; return () => `id-${++n}`; };
const NONE = new Map<string, PlannedRun>();
const planned = (over: Partial<PlannedRun> = {}): PlannedRun => ({ id: 'r', day: 2, type: 'Zone 2', minutes: 25, km: null, intensity: null, effort: null, note: null, ...over });

test('the Mondays to start on: this week’s and the next eight, next week’s first', () => {
  assert.deepEqual(mondays('2026-12-19'), ['2026-12-14', '2026-12-21', '2026-12-28', '2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25', '2027-02-01', '2027-02-08']);
  assert.equal(startMonday('2026-12-19'), '2026-12-21');
  assert.equal(startMonday('2026-12-20'), '2026-12-21');   // a Sunday belongs to the week before
  assert.equal(startMonday('2026-12-21'), '2026-12-21');   // on a Monday, today
  assert.equal(mondays('2026-12-20')[0], '2026-12-14');
  assert.equal(mondays('2026-12-21')[0], '2026-12-21');
});

test('new weeks have one empty run on each chosen day, each with its own id', () => {
  const weeks = blankWeeks(3, [4, 2], ids());
  assert.deepEqual(weeks.map((w) => w.runs.map((r) => r.day)), [[2, 4], [2, 4], [2, 4]]);
  assert.equal(new Set(weeks.flatMap((w) => w.runs.map((r) => r.id))).size, 6);
  assert.deepEqual(weeks[0].runs[0], { id: 'id-1', day: 2, type: '', amount: '', unit: 'min', intensity: '', effort: '', note: '' });
});

test('what is typed becomes the plan: trimmed, empty is null, a comma is a point', () => {
  const draft: WeekDraft[] = [{ note: '  Slowly ', runs: [
    { ...blankRun(2, 'a'), type: ' Zone 2 ', amount: ' 25 ', intensity: ' ', effort: '4', note: 'Flat' },
    { ...blankRun(7, 'b'), type: 'Long', amount: '7,5', unit: 'km' },
  ] }, { note: ' ', runs: [] }];
  const weeks: RunWeek[] = [{ note: 'Slowly', runs: [
    { id: 'a', day: 2, type: 'Zone 2', minutes: 25, km: null, intensity: null, effort: 4, note: 'Flat' },
    { id: 'b', day: 7, type: 'Long', minutes: null, km: 7.5, intensity: null, effort: null, note: null },
  ] }, { note: null, runs: [] }];
  assert.deepEqual(weeksOf(draft, NONE), weeks);
  assert.deepEqual(weeksOf(draftOf(weeks), NONE), weeks);
});

test('a logged run is sent as it is in the plan, whatever a field would have made of it', () => {
  const odd = planned({ type: ' Zone 2 ', note: '' });
  assert.deepEqual(weeksOf(draftOf([{ note: null, runs: [odd] }]), new Map([['r', odd]]))[0].runs[0], odd);
});

test('words instead of a number are a problem at that field, not zero', () => {
  const draft: WeekDraft[] = [{ note: '', runs: [{ ...blankRun(2, 'a'), type: 'Easy', amount: 'half' }, { ...blankRun(4, 'b'), type: 'Easy', amount: 'far', unit: 'km' }, blankRun(5, 'c')] }];
  assert.deepEqual(planProblemsOf(draft, NONE).map((p) => [p.runId, p.field, p.message]), [
    ['a', 'amount', 'Give whole minutes, from 1 to 600'], ['b', 'amount', 'Give 0.1 to 100 km'],
    ['c', 'type', 'Say what kind of run it is'], ['c', 'amount', 'Say how long or how far'],
  ]);
});

test('two runs on one day: the problem is at the one that can be changed', () => {
  const logged = planned({ id: 'done', day: 7 });
  const draft: WeekDraft[] = [{ note: '', runs: [{ ...blankRun(7, 'mine'), type: 'Easy', amount: '20' }, ...draftOf([{ note: null, runs: [logged] }])[0].runs] }];
  assert.deepEqual(planProblemsOf(draft, new Map([['done', logged]])).map((p) => [p.runId, p.field]), [['mine', 'day']]);
});

test('the plan is saved in the order of the days', () => {
  assert.deepEqual(byDay([{ note: null, runs: [planned({ id: 'b', day: 5 }), planned({ id: 'a', day: 1 })] }])[0].runs.map((r) => r.id), ['a', 'b']);
});

test('the first free weekday', () => {
  assert.equal(freeDay([]), 1);
  assert.equal(freeDay([blankRun(1, 'a'), blankRun(3, 'b')]), 2);
  assert.equal(freeDay([1, 2, 3, 4, 5, 6, 7].map((day) => blankRun(day, String(day)))), null);
});

test('copying asks only when something written would go', () => {
  const filled = (id: string, over = {}) => ({ ...blankRun(2, id), type: 'Zone 2', amount: '25', ...over });
  const week = (...runs: WeekDraft['runs']): WeekDraft => ({ note: '', runs });
  assert.equal(copyReplaces([week(filled('a')), week(blankRun(2, 'b')), week(blankRun(4, 'c'))], 1, new Set()), false);   // only empty runs
  assert.equal(copyReplaces([week(filled('a')), week(filled('b'))], 1, new Set()), false);                                  // the same run
  assert.equal(copyReplaces([week(filled('a')), week(filled('b', { amount: '30' }))], 1, new Set()), true);
  assert.equal(copyReplaces([week(filled('a')), week(filled('b', { day: 4 }))], 1, new Set()), true);
  assert.equal(copyReplaces([week(filled('a')), week(filled('b', { amount: '30' }))], 1, new Set(['b'])), false);            // logged: it stays
  assert.equal(copyReplaces([week(filled('z', { amount: '9' })), week(filled('a')), week(filled('b'))], 2, new Set()), false); // earlier weeks aren't touched
  assert.equal(laterWeeks(1, 8), 'weeks 2 to 8');
  assert.equal(laterWeeks(7, 8), 'week 8');
});

test('the plan’s rules see what the editor sends', () => {
  assert.deepEqual(planProblems(weeksOf(blankWeeks(2, [], ids()), NONE)).map((p) => p.message), ['Add at least one run']);
});

test('leavingPath: another view of the same page counts only for who asks for it', () => {
  const here = 'https://dash.example/clients/1/training?view=running';
  const click = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };
  const link = (href: string) => ({ href: new URL(href, here).href, target: '', download: '' });
  assert.equal(leavingPath(click, link('/clients/1/training'), here), null);
  assert.equal(leavingPath(click, link('/clients/1/training'), here, true), '/clients/1/training');
  assert.equal(leavingPath(click, link('/clients/1/training?view=running&run=2'), here, true), '/clients/1/training?view=running&run=2');
  assert.equal(leavingPath(click, link('/clients/1/training?view=running'), here, true), null);
  assert.equal(leavingPath(click, link('#top'), here, true), null);
});

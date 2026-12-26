/** The words and order of the coach's Clients page: view from the URL, sorting, searching, and what each cell says. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildRosterEntry, type RosterEntry } from '../client/src/lib/coach-roster';
import {
  clientLine, packageLine, parseSort, parseView, searchEntries, sortEntries, VIEW_LABELS, viewPath, weekLabel, weightText, workoutLine,
} from '../client/src/lib/roster-view';
import { EMPTY_CLIENT, rosterInputs, USERS } from './fixtures/roster';

/** Saturday 19 December 2026. */
const TODAY = new Date(2026, 11, 19, 10, 15);
const ENTRIES = rosterInputs(TODAY, [...USERS, EMPTY_CLIENT]).map(buildRosterEntry);
const of = (first: string) => ENTRIES.find((e) => e.name.startsWith(`${first} `))!;
const names = (list: RosterEntry[]) => list.map((e) => e.name.split(' ')[0]);
const pkg = (endDate: string | null, more: Partial<RosterEntry['pkg']> = {}): RosterEntry['pkg'] =>
  ({ progress: 0.5, startDate: '2026-01-01', months: 3, endDate, endingSoon: false, ended: false, toRenew: false, ...more });

test('the view is the URL’s, and anything else means all', () => {
  assert.equal(parseView('view=silent'), 'silent');
  assert.equal(parseView('view=to_review&x=1'), 'to_review');
  for (const search of ['', 'view=', 'view=nonsense', 'view=ALL', 'other=silent', 'view=toString']) assert.equal(parseView(search), 'all');
  assert.equal(viewPath('all'), '/coach/clients');
  assert.equal(viewPath('ending'), '/coach/clients?view=ending');
});

test('the two views of who isn’t current have an address and a name', () => {
  assert.deepEqual([parseView('view=not_started'), parseView('view=finished')], ['not_started', 'finished']);
  assert.deepEqual([VIEW_LABELS.not_started, VIEW_LABELS.finished], ['Not started', 'Finished']);
  assert.equal(viewPath('not_started'), '/coach/clients?view=not_started');
});

test('the sort is in the address too; defaults are left out, and each keeps the other', () => {
  assert.equal(parseSort('view=silent&sort=ending'), 'ending');
  for (const search of ['', 'sort=', 'sort=nonsense', 'sort=NAME', 'sort=toString']) assert.equal(parseSort(search), 'attention', search);
  assert.equal(viewPath('all', 'attention'), '/coach/clients');
  assert.equal(viewPath('all', 'name'), '/coach/clients?sort=name');
  assert.equal(viewPath('silent', 'ending'), '/coach/clients?view=silent&sort=ending');
});

test('the address is built without URLSearchParams.size, which iOS 16 does not have', () => {
  const size = Object.getOwnPropertyDescriptor(URLSearchParams.prototype, 'size')!;
  delete (URLSearchParams.prototype as { size?: number }).size;
  try {
    assert.equal(viewPath('all'), '/coach/clients');
    assert.equal(viewPath('silent'), '/coach/clients?view=silent');
    assert.equal(viewPath('silent', 'ending'), '/coach/clients?view=silent&sort=ending');
  } finally {
    Object.defineProperty(URLSearchParams.prototype, 'size', size);
  }
});

test('search: name or e-mail, case and outer spaces ignored', () => {
  assert.deepEqual(names(searchEntries(ENTRIES, '  VIKRAM ')), ['Vikram']);
  assert.deepEqual(names(searchEntries(ENTRIES, 'sana.qureshi@')), ['Sana']);
  assert.equal(searchEntries(ENTRIES, '   ').length, ENTRIES.length);
  assert.deepEqual(searchEntries(ENTRIES, 'xyz'), []);
  assert.deepEqual(searchEntries([{ ...of('Asha'), email: null }], 'example'), []);
});

test('sort by attention: the highest score first, ties by name', () => {
  const list = sortEntries(ENTRIES, 'attention');
  for (let i = 1; i < list.length; i++) {
    const [a, b] = [list[i - 1], list[i]];
    assert.ok(a.score > b.score || (a.score === b.score && a.name.localeCompare(b.name) < 0), `${a.name} before ${b.name}`);
  }
});

test('sort by attention: current clients come before the others, whatever their score and name', () => {
  const [priya, zoya] = [of('Priya'), of('Zoya')];
  assert.deepEqual([priya.stage, priya.score, zoya.stage, zoya.score], ['current', 0, 'not_started', 0]);
  const list = [{ ...zoya, name: 'Abe Bose' }, { ...zoya, stage: 'finished' as const, name: 'Zed Bose' }, of('Vikram'), priya];
  assert.deepEqual(names(sortEntries(list, 'attention')), ['Vikram', 'Priya', 'Abe', 'Zed']);
  assert.deepEqual(names(sortEntries(list, 'name')), ['Abe', 'Priya', 'Vikram', 'Zed'], 'the other orders stay');
});

test('sort by name', () => {
  assert.deepEqual(names(sortEntries(ENTRIES, 'name')), ['Arjun', 'Asha', 'Karan', 'Neha', 'Priya', 'Rahul', 'Sana', 'Vikram', 'Zoya']);
});

test('sort by last check-in: never first, then the longest ago', () => {
  assert.deepEqual(names(sortEntries(ENTRIES, 'checkin')), ['Zoya', 'Vikram', 'Karan', 'Sana', 'Rahul', 'Arjun', 'Neha', 'Asha', 'Priya']);
});

test('sort by package end: the soonest first, without dates last', () => {
  const list = sortEntries(ENTRIES, 'ending');
  assert.equal(list.at(-1)!.name, 'Zoya Ansari');
  const ends = list.slice(0, -1).map((e) => e.pkg.endDate!);
  assert.deepEqual(ends, [...ends].sort());
  assert.equal(list[0].name, 'Neha Kapoor');
});

test('sorting leaves the given list as it was', () => {
  const before = names(ENTRIES);
  sortEntries(ENTRIES, 'attention');
  assert.deepEqual(names(ENTRIES), before);
});

test('the line under a name', () => {
  assert.equal(clientLine(of('Vikram')), 'Standard · Strength');
  assert.equal(clientLine({ ...of('Asha'), hasPlan: true, goal: 'Fat loss' }), 'Elite · Fat loss');
  assert.equal(clientLine({ ...of('Asha'), hasPlan: false, goal: 'Fat loss' }), 'Elite · No plan yet');
  assert.equal(clientLine({ ...of('Asha'), hasPlan: true, goal: null }), 'Elite');
});

test('the week’s one accessible name counts the days since their start, up to today', () => {
  assert.equal(weekLabel(of('Vikram'), TODAY), 'Checked in on 0 of 6 days this week');
  assert.equal(weekLabel(of('Karan'), TODAY), 'Checked in on 2 of 6 days this week');
  assert.equal(weekLabel(of('Arjun'), TODAY), 'Checked in on 2 of 4 days this week');   // joined on Wednesday
  const day = { ...of('Asha'), week: { ...of('Asha').week, days: ['done', 'future', 'future', 'future', 'future', 'future', 'future'] as const } };
  assert.equal(weekLabel(day as unknown as RosterEntry, new Date(2026, 11, 14)), 'Checked in on 1 of 1 day this week');
  const later = { ...of('Asha'), week: { ...of('Asha').week, days: Array(7).fill('before_start') as RosterEntry['week']['days'] } };
  assert.equal(weekLabel(later, TODAY), 'Not started yet this week');
});

test('nothing is expected this week of someone who isn’t current', () => {
  const plan = { ...of('Zoya').week, workoutTarget: 5 };   // everybody who was claimed has a plan
  for (const stage of ['not_started', 'finished'] as const) {
    const entry = { ...of('Zoya'), stage, week: plan };
    assert.equal(weekLabel(entry, TODAY), 'No check-ins expected this week');
    assert.equal(workoutLine(entry, TODAY), 'Nothing expected');
  }
});

test('the line under the week dots', () => {
  const entry = of('Asha');
  const week = (workoutTarget: number, workouts: number) => ({ ...entry, week: { ...entry.week, workoutTarget, workouts } });
  assert.equal(workoutLine(week(4, 3), TODAY), '3/4 workouts');
  assert.equal(workoutLine(week(0, 2), TODAY), '2 workouts');
  assert.equal(workoutLine(week(0, 1), TODAY), '1 workout');
  assert.equal(workoutLine(week(0, 0), TODAY), 'No workout plan');
  assert.equal(workoutLine(of('Arjun'), TODAY), 'Joined Wednesday');
  // Monday of this week counts, the Sunday before doesn't.
  assert.equal(workoutLine({ ...week(4, 3), joined: '2026-12-14' }, TODAY), 'Joined Monday');
  assert.equal(workoutLine({ ...week(4, 3), joined: '2026-12-13' }, TODAY), '3/4 workouts');
});

test('the weight change has a real minus sign, and one point is not a trend', () => {
  assert.equal(weightText(-0.4), '−0.4 kg');
  assert.equal(weightText(0.7), '+0.7 kg');
  assert.equal(weightText(2), '+2.0 kg');
  assert.equal(weightText(0), '0.0 kg');
  assert.equal(weightText(-0), '0.0 kg');
  assert.equal(weightText(null), 'Not enough data');
});

test('the package words', () => {
  assert.deepEqual(packageLine(pkg('2027-02-21'), TODAY), { text: 'Ends 21 Feb', tone: 'plain', progress: 0.5 });
  assert.deepEqual(packageLine(pkg('2026-12-24', { endingSoon: true }), TODAY), { text: 'Ends Thu 24 Dec', tone: 'ending', progress: 0.5 });
  assert.equal(packageLine(pkg('2026-12-19', { endingSoon: true }), TODAY).text, 'Ends today');
  assert.equal(packageLine(pkg('2026-12-20', { endingSoon: true }), TODAY).text, 'Ends tomorrow');
  assert.deepEqual(packageLine(pkg('2026-12-03', { ended: true }), TODAY), { text: 'Ended 3 Dec', tone: 'ended', progress: 1 });
  assert.deepEqual(packageLine(pkg(null), TODAY), { text: 'No package dates', tone: 'none', progress: 0 });
});

test('a date more than 330 days away has its year', () => {
  assert.equal(packageLine(pkg('2027-11-14'), TODAY).text, 'Ends 14 Nov');        // 330 days
  assert.equal(packageLine(pkg('2027-11-15'), TODAY).text, 'Ends 15 Nov 2027');   // 331
  assert.equal(packageLine(pkg('2025-12-03', { ended: true }), TODAY).text, 'Ended 3 Dec 2025');
});

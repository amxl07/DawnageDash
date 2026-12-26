import assert from 'node:assert/strict';
import { test } from 'node:test';

// Before any Date is made. The fixtures' rows are stamped mid-afternoon, so their dates hold in other zones too.
process.env.TZ = 'Asia/Kolkata';

const {
  VIEWS, buildRosterEntry, filterView, greeting, lastCheckInLabel, needsYou, primaryAction,
  rosterCounts, rosterWeek, stageOf, standingOf,
} = await import('../client/src/lib/coach-roster');
const { calculateAttentionScore, calculateCompliance, calculateOverallConsistency, calculateWorkoutActivity } =
  await import('../client/src/lib/coach-utils');
const { EMPTY_CLIENT, rosterInputs } = await import('./fixtures/roster');
type Input = import('../client/src/lib/coach-roster').RosterInput;

/** Saturday 19 December 2026, 10:15, on the reader's clock. */
const TODAY = new Date(2026, 11, 19, 10, 15);
const entries = () => rosterInputs(TODAY).map(buildRosterEntry);
const named = (name: string) => entries().find((e) => e.name === name)!;
const names = (list: { name: string }[]) => list.map((e) => e.name.split(' ')[0]);

/** The date n days before TODAY, as a row has it. */
const ago = (n: number) => {
  const d = new Date(2026, 11, 19 - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const noon = (n: number) => new Date(2026, 11, 19 - n, 12).toISOString();
const daily = (...gaps: number[]) => gaps.map((n) => ({ user_id: 'c', date: ago(n) }));
const weeklyRow = (id: string, gap: number, extra: object = {}) => ({ id, user_id: 'c', created_at: noon(gap), ...extra });

/** A client who joined 100 days ago and has sent nothing. */
function input(over: Partial<Omit<Input, 'client'>> & { client?: Partial<Input['client']> } = {}): Input {
  const { client, ...rest } = over;
  return {
    client: {
      id: 'c', full_name: 'Tara Bose', email: 'tara@example.invalid', phone_number: null, avatar_url: null,
      created_at: noon(100), package_type: 'standard', package_duration: null, package_start_date: null,
      profile_data: null, active_meal_plan: null, active_workout_plan: null, taken_on: null, ...client,
    },
    checkIns: [], weekly: [], measurements: [], photos: [], workouts: [], reviewedIds: new Set<string>(), note: null, today: TODAY, ...rest,
  };
}
const entry = (over: Parameters<typeof input>[0] = {}) => buildRosterEntry(input(over));
/** What makes someone a current client without touching the rest: a package that runs, or a workout today. */
const RUNNING = { package_start_date: ago(30), package_duration: 3 };
const TRAINING = { workouts: daily(0) };

// The design's clients

test('Vikram needs attention with joint pain first', () => {
  const e = named('Vikram Shah');
  assert.equal(e.status, 'attention');
  assert.equal(e.score, 50);
  assert.deepEqual(e.reasons, ['Joint pain: Left knee, sharp on squats', 'No check-in in 6 days']);
  assert.equal(e.daysSinceCheckIn, 6);
  assert.equal(e.lastCheckIn, '2026-12-13');
  assert.equal(e.silent, true);
  assert.deepEqual([e.review.state, e.review.label, e.review.daysSince], ['overdue', 'Overdue · 12 days', 12]);
  assert.deepEqual(e.week, { days: ['missed', 'missed', 'missed', 'missed', 'missed', 'future', 'future'], checkIns: 0, workouts: 0, workoutTarget: 4 });
  assert.equal(e.weight.change30d, -0.4);
  assert.equal(e.pkg.endDate, '2027-02-21');
  assert.equal(e.note, 'Travelling for work most weeks.');
});

test('Karan needs attention, with specific reasons in order', () => {
  const e = named('Karan Malhotra');
  assert.equal(e.status, 'attention');
  assert.equal(e.score, 40);
  assert.deepEqual(e.reasons, [
    'Missed sessions: 2', 'Checked in on 4 of the last 10 days', 'No measurements in 20 days', 'No progress photos yet',
  ]);
  assert.deepEqual([e.daysSinceCheckIn, e.week.checkIns, e.week.workouts, e.week.workoutTarget], [4, 2, 1, 3]);
  assert.equal(e.weight.change30d, -1.6);
});

test('Rahul is watch and to review', () => {
  const e = named('Rahul Iyer');
  assert.equal(e.status, 'watch');
  assert.equal(e.score, 20);
  assert.deepEqual(e.reasons, ['Missed sessions: 2 (travel)', 'No measurements in 18 days']);
  assert.deepEqual([e.review.state, e.review.label], ['to_review', 'To review']);
  assert.deepEqual([e.daysSinceCheckIn, e.silent, e.week.workouts, e.weight.change30d], [2, false, 2, 0.7]);
});

test('Neha is on track and ending soon', () => {
  const e = named('Neha Kapoor');
  assert.equal(e.status, 'on_track');
  assert.equal(e.pkg.endDate, '2026-12-24');
  assert.equal(e.pkg.endingSoon, true);
  assert.equal(e.pkg.ended, false);
  assert.ok(e.pkg.progress > 0.9 && e.pkg.progress < 1);
  assert.deepEqual([e.review.state, e.review.label, e.week.workouts, e.week.workoutTarget], ['reviewed', 'Reviewed', 3, 3]);
});

test('Arjun is new with no plan and review none', () => {
  const e = named('Arjun Mehta');
  assert.equal(e.isNew, true);
  assert.equal(e.hasPlan, false);
  assert.deepEqual([e.review.state, e.review.label, e.review.latestId, e.review.latestAt], ['none', 'None yet', null, null]);
  assert.deepEqual(e.week.days, ['before_start', 'before_start', 'missed', 'done', 'done', 'future', 'future']);
  assert.equal(e.weight.points.length, 1);
  assert.equal(e.weight.change30d, null);
  assert.equal(e.status, 'on_track');
  assert.deepEqual(e.reasons, ['No measurements yet', 'No progress photos yet']);
  assert.equal(e.goal, null);
  assert.equal(e.joined, '2026-12-16');
});

test("the rest of the design's rows", () => {
  const rows = entries().map((e) => [e.name, e.packageName, e.goal, e.daysSinceCheckIn, e.week.checkIns, e.week.workouts, e.review.state, e.pkg.endDate]);
  assert.deepEqual(rows.slice(3, 7), [
    ['Sana Qureshi', 'Standard', 'Muscle gain', 3, 3, 3, 'to_review', '2027-06-09'],
    ['Asha Rao', 'Elite', 'Fat loss', 0, 6, 3, 'to_review', '2027-06-20'],
    ['Neha Kapoor', 'Beginner', 'Fat loss', 1, 5, 3, 'reviewed', '2026-12-24'],
    ['Priya Nair', 'Elite', 'Recomposition', 0, 6, 4, 'reviewed', '2027-07-18'],
  ]);
  const asha = named('Asha Rao');
  assert.deepEqual([asha.initials, asha.email, asha.phone, asha.avatarUrl, asha.hasPlan], ['AR', 'asha.rao@example.invalid', '+919800000105', null, true]);
  assert.deepEqual([asha.pkg.startDate, asha.pkg.months, asha.weight.change30d], ['2026-09-20', 9, -1.8]);
});

test('counts match the canvas', () => {
  assert.deepEqual(rosterCounts(entries()), { all: 8, attention: 2, watch: 1, toReview: 4, silent: 3, ending: 1, isNew: 1, current: 8, notStarted: 0, finished: 0 });
});

test('needsYou order', () => {
  assert.deepEqual(names(needsYou(entries())), ['Vikram', 'Karan', 'Rahul', 'Neha', 'Asha', 'Sana']);
});

test('needsYou breaks a tie on score by name', () => {
  const e = named('Asha Rao');
  const tie = [{ ...e, name: 'Zed' }, { ...e, name: 'Abe' }, { ...e, name: 'Mo', score: 5 }];
  assert.deepEqual(names(needsYou(tie)), ['Mo', 'Abe', 'Zed']);
});

test('filterView for every view', () => {
  const all = entries();
  assert.deepEqual(VIEWS, ['all', 'attention', 'watch', 'to_review', 'silent', 'ending', 'new', 'not_started', 'finished']);
  assert.deepEqual(VIEWS.map((v) => names(filterView(all, v))), [
    ['Vikram', 'Karan', 'Rahul', 'Sana', 'Asha', 'Neha', 'Priya', 'Arjun'],
    ['Vikram', 'Karan'], ['Rahul'], ['Karan', 'Rahul', 'Sana', 'Asha'], ['Vikram', 'Karan', 'Sana'], ['Neha'], ['Arjun'], [], [],
  ]);
});

test('primaryAction is review, then renew, then open', () => {
  assert.deepEqual(primaryAction(named('Asha Rao')), { kind: 'review', label: 'Review check-in' });
  assert.deepEqual(primaryAction(named('Neha Kapoor')), { kind: 'renew', label: 'Renew package' });
  assert.deepEqual(primaryAction(named('Vikram Shah')), { kind: 'open', label: 'Open client' });
  const neha = named('Neha Kapoor');
  assert.equal(primaryAction({ ...neha, review: { ...neha.review, state: 'to_review' } }).kind, 'review');
});

test('greeting changes at noon and at five', () => {
  const at = (h: number, m: number) => greeting(new Date(2026, 11, 19, h, m), 'Riya');
  assert.equal(at(0, 0), 'Good morning, Riya');
  assert.equal(at(11, 59), 'Good morning, Riya');
  assert.equal(at(12, 0), 'Good afternoon, Riya');
  assert.equal(at(16, 59), 'Good afternoon, Riya');
  assert.equal(at(17, 0), 'Good evening, Riya');
});

test("this week's numbers for the design's roster", () => {
  const week = rosterWeek(rosterInputs(TODAY));
  assert.deepEqual([week.clients, week.checkedInToday, week.workouts, week.workoutTarget], [8, 2, 16, 31]);
  assert.ok(week.nutrition! >= 7 && week.nutrition! <= 8);
  const each = rosterInputs(TODAY).map((i) => calculateOverallConsistency(i.checkIns, TODAY));
  assert.equal(week.consistency, Math.round(each.reduce((a, b) => a + b, 0) / 8));
});

test('rosterWeek averages the scores above 0 of the last 7 days, and consistency over clients', () => {
  const scored = (gap: number, nutrition_score: number) => ({ user_id: 'c', date: ago(gap), nutrition_score });
  const week = rosterWeek([
    input({ checkIns: [scored(0, 8), scored(6, 7), scored(7, 1), scored(1, 0)] }),
    input({ checkIns: [scored(2, 7)] }),
    input(),
  ]);
  assert.equal(week.nutrition, 7.3);
  assert.equal(week.checkedInToday, 1);
  // 25 (two of the eight weeks), 13 and 0
  assert.equal(week.consistency, 13);
});

test('rosterWeek with an empty roster', () => {
  assert.deepEqual(rosterWeek([]), { clients: 0, checkedInToday: 0, workouts: 0, workoutTarget: 0, nutrition: null, consistency: null });
});

// The five review cases

test('entry for a client with no records', () => {
  const [e] = rosterInputs(TODAY, [EMPTY_CLIENT]).map(buildRosterEntry);
  assert.equal(e.lastCheckIn, null);
  assert.equal(e.daysSinceCheckIn, null);
  assert.equal(lastCheckInLabel(e), 'Never');
  assert.deepEqual([e.stage, e.status, e.score, e.reasons, e.silent], ['not_started', 'not_started', 0, [], false]);
  assert.deepEqual([e.review.state, e.review.label], ['none', 'Not due']);
  assert.deepEqual(e.pkg, { progress: 0, startDate: null, months: null, endDate: null, endingSoon: false, ended: false, toRenew: false });
  assert.deepEqual(e.weight, { points: [], change30d: null });
  assert.deepEqual(e.week, { days: Array(7).fill('before_start'), checkIns: 0, workouts: 0, workoutTarget: 0 });
  assert.deepEqual([e.goal, e.hasPlan, e.note, e.packageName, e.isNew], [null, false, null, 'Standard', false]);
  assert.doesNotMatch(JSON.stringify(e), /NaN|Infinity|Invalid/);
});

test('counts for an empty roster', () => {
  assert.deepEqual(rosterCounts([]), { all: 0, attention: 0, watch: 0, toReview: 0, silent: 0, ending: 0, isNew: 0, current: 0, notStarted: 0, finished: 0 });
  assert.deepEqual(needsYou([]), []);
});

test('review state uses the newest check-in and reviews up to it', () => {
  const newest = `${ago(1)}T12:00:00.123456+00:00`;
  const two = [weeklyRow('a', 8), { id: 'b', user_id: 'c', created_at: newest }];
  const before = entry({ weekly: [...two].reverse() });
  assert.equal(before.review.state, 'to_review');
  assert.equal(before.review.latestId, 'b');
  assert.equal(before.review.latestAt, newest); // untouched: a Date would drop the microseconds
  assert.equal(entry({ weekly: two }).review.latestAt, newest);
  // One "Mark reviewed" up to latestAt clears both...
  const reviewedIds = new Set(['a', 'b']);
  assert.equal(entry({ weekly: two, reviewedIds }).review.state, 'reviewed');
  // ...and a check-in sent after it is to review again.
  assert.equal(entry({ weekly: [...two, weeklyRow('c', 0)], reviewedIds }).review.state, 'to_review');
});

test('review state by age', () => {
  const state = (gap: number, reviewed: boolean) => {
    const e = entry({ ...TRAINING, weekly: [weeklyRow('a', gap)], reviewedIds: new Set(reviewed ? ['a'] : []) });
    return [e.review.state, e.review.label];
  };
  assert.deepEqual(state(14, false), ['to_review', 'To review']);
  assert.deepEqual(state(15, false), ['overdue', 'Overdue · 15 days']);
  assert.deepEqual(state(10, true), ['reviewed', 'Reviewed']);
  assert.deepEqual(state(11, true), ['overdue', 'Overdue · 11 days']);
});

test('review state of a client who never sent one counts from the later of joining and the package start', () => {
  const state = (joined: number, start: string | null) => {
    const e = entry({ ...TRAINING, client: { created_at: noon(joined), package_start_date: start } });
    return [e.review.state, e.review.label];
  };
  assert.deepEqual(state(14, null), ['none', 'None yet']);
  assert.deepEqual(state(15, null), ['overdue', 'Overdue · 15 days']);
  assert.deepEqual(state(100, ago(14)), ['none', 'None yet']);
  assert.deepEqual(state(100, ago(-5)), ['none', 'None yet']);
  assert.deepEqual(state(100, ago(20)), ['overdue', 'Overdue · 20 days']);
});

test('week dots skip days before the start', () => {
  // Joined on Wednesday (3 days ago).
  assert.deepEqual(entry({ client: { created_at: noon(3) } }).week.days,
    ['before_start', 'before_start', 'missed', 'missed', 'missed', 'future', 'future']);
  // The package starts later than the joining, in the future, and they checked in anyway: they started that day (B30).
  const later = entry({ client: { package_start_date: ago(-3) }, checkIns: daily(2) });
  assert.deepEqual(later.week.days, ['before_start', 'before_start', 'before_start', 'done', 'missed', 'future', 'future']);
  assert.equal(later.week.checkIns, 1);
  // The package starts on Friday, after joining long ago.
  assert.deepEqual(entry({ client: { package_start_date: ago(1), package_duration: 3 } }).week.days,
    ['before_start', 'before_start', 'before_start', 'before_start', 'missed', 'future', 'future']);
});

test('weight change needs two points', () => {
  const weighed = (...rows: [number, number | string | null][]) =>
    entry({ checkIns: rows.map(([gap, morning_weight]) => ({ user_id: 'c', date: ago(gap), morning_weight })) }).weight;
  assert.deepEqual(weighed(), { points: [], change30d: null });
  assert.deepEqual(weighed([1, 70], [2, null]), { points: [{ date: ago(1), kg: 70 }], change30d: null });
  assert.equal(weighed([1, 70], [31, 75]).change30d, null);
  assert.deepEqual(weighed([0, '70.2'], [30, 71], [31, 90]), { points: [{ date: ago(30), kg: 71 }, { date: ago(0), kg: 70.2 }], change30d: -0.8 });
});

// Dates, labels and fields

test('last check-in labels, with and without one', () => {
  const label = (over: Parameters<typeof input>[0]) => lastCheckInLabel(entry(over));
  assert.equal(label({ checkIns: daily(0, 5) }), 'Today');
  assert.equal(label({ checkIns: daily(1) }), 'Yesterday');
  assert.equal(label({ checkIns: daily(6) }), '6 days ago');
  assert.equal(label({ client: { ...RUNNING, created_at: noon(60) } }), 'Never');
  assert.equal(label({ client: { ...RUNNING, created_at: noon(61) } }), 'None in 60 days');
  assert.equal(entry({ client: { ...RUNNING, created_at: noon(60) } }).reasons[0], 'No check-ins yet');
  assert.equal(entry({ client: { ...RUNNING, created_at: noon(61) } }).reasons[0], 'No check-in in 60 days');
});

test('silent is 3 days without a check-in, or joined 3 or more days ago without any', () => {
  assert.equal(entry({ checkIns: daily(2) }).silent, false);
  assert.equal(entry({ checkIns: daily(3) }).silent, true);
  assert.equal(entry({ client: { ...RUNNING, created_at: noon(2) } }).silent, false);
  assert.equal(entry({ client: { ...RUNNING, created_at: noon(3) } }).silent, true);
  assert.equal(entry({ client: { ...RUNNING, created_at: null } }).silent, true);
  // A new or coming package doesn't make a long-quiet client any less quiet.
  assert.equal(entry({ client: { ...RUNNING, package_start_date: ago(1) } }).silent, true);
  assert.equal(entry({ client: { ...RUNNING, package_start_date: ago(-7) } }).silent, true);
});

test('ending soon is 0 to 14 days left', () => {
  // One month from `start` ends `left` days after 19 December.
  const pkg = (end: string) => {
    const [y, m, d] = end.split('-').map(Number);
    return entry({ client: { package_start_date: `${m === 1 ? y - 1 : y}-${String(m === 1 ? 12 : m - 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`, package_duration: 1 } }).pkg;
  };
  const flags = (end: string) => [pkg(end).endingSoon, pkg(end).ended];
  assert.deepEqual(flags('2026-12-19'), [true, false]);
  assert.deepEqual(flags('2027-01-02'), [true, false]);
  assert.deepEqual(flags('2027-01-03'), [false, false]);
  assert.deepEqual(flags('2026-12-18'), [false, true]);
  assert.equal(pkg('2026-12-18').progress, 1);
  assert.equal(pkg('2026-12-19').progress, 1);
});

/** A one-month package ending on this day of December 2026, read on the morning of the 19th. */
const endingOn = (day: number, today: Date, over: Parameters<typeof input>[0] = {}) =>
  entry({ ...over, today, client: { package_start_date: `2026-11-${String(day).padStart(2, '0')}`, package_duration: 1, ...over.client } });

for (const zone of ['Asia/Kolkata', 'America/New_York']) {
  test(`a package is to renew from 14 days before its end to 14 days after it (${zone})`, () => {
    const before = process.env.TZ;
    process.env.TZ = zone;
    try {
      for (const hour of [0, 23]) {
        const today = new Date(2026, 11, 19, hour, 30);
        const flags = (day: number) => { const { endingSoon, ended, toRenew } = endingOn(day, today).pkg; return [endingSoon, ended, toRenew]; };
        assert.deepEqual(flags(19), [true, false, true], 'ends today');
        assert.deepEqual(flags(18), [false, true, true], 'ended yesterday');
        assert.deepEqual(flags(5), [false, true, true], 'ended 14 days ago');
        assert.deepEqual(flags(4), [false, true, false], 'ended 15 days ago');
        assert.equal(entry({ today }).pkg.toRenew, false, 'no package');
        // Renewed from the day the old term ended, 5 days ago.
        assert.equal(entry({ today, client: { package_start_date: '2026-12-14', package_duration: 3 } }).pkg.toRenew, false, 'renewed');
      }
    } finally {
      if (before === undefined) delete process.env.TZ; else process.env.TZ = before;
    }
  });
}

test('a lapsed package puts an on-track client in Needs you, to renew, after a check-in to review', () => {
  // Checked in every day, weekly check-in reviewed, measured and photographed: nothing but the package.
  const steady = {
    checkIns: daily(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13),
    weekly: [weeklyRow('w', 2)], reviewedIds: new Set(['w']),
    measurements: [{ user_id: 'c', date: ago(2) }], photos: [{ user_id: 'c', date: ago(2) }],
  };
  const lapsed = endingOn(14, TODAY, steady);
  assert.equal(lapsed.status, 'on_track');
  assert.equal(lapsed.review.state, 'reviewed');
  assert.deepEqual(needsYou([lapsed]), [lapsed]);
  assert.equal(primaryAction(lapsed).kind, 'renew');
  assert.deepEqual(filterView([lapsed], 'ending'), [], 'not among those ending soon');
  assert.deepEqual(needsYou([endingOn(4, TODAY, steady)]), []);
  const waiting = endingOn(14, TODAY, { ...steady, reviewedIds: new Set<string>() });
  assert.equal(primaryAction(waiting).kind, 'review');
});

test('a package ends the same day months later, or on the last day of a shorter month', () => {
  const end = (package_start_date: string, package_duration: number) => entry({ client: { package_start_date, package_duration } }).pkg.endDate;
  assert.equal(end('2027-01-31', 1), '2027-02-28');
  assert.equal(end('2028-01-31', 1), '2028-02-29');
  assert.equal(end('2026-08-31', 6), '2027-02-28');
});

test('a package starting on the 1st keeps its day in any zone', () => {
  const e = entry({ client: { package_start_date: '2026-12-01', package_duration: 1 }, today: new Date(2026, 11, 1, 0, 30) });
  assert.deepEqual([e.pkg.startDate, e.pkg.endDate, e.pkg.progress], ['2026-12-01', '2027-01-01', 0]);
});

test("a timestamp just before midnight belongs to the day on the reader's clock", () => {
  const late = new Date(2026, 11, 7, 23, 59).toISOString().replace('Z', '+00:00');
  const e = entry({ weekly: [{ id: 'a', user_id: 'c', created_at: late }], client: { created_at: late } });
  assert.equal(e.review.daysSince, 12);
  assert.equal(e.joined, '2026-12-07');
  assert.equal(e.review.latestAt, late);
});

test('new is joined within 14 days', () => {
  assert.equal(entry({ client: { created_at: noon(14) } }).isNew, true);
  assert.equal(entry({ client: { created_at: noon(15) } }).isNew, false);
});

test('workout target and plan survive whatever is in the plan fields', () => {
  const of = (active_workout_plan: string | null, active_meal_plan: string | null = null) => {
    const e = entry({ client: { active_workout_plan, active_meal_plan } });
    return [e.week.workoutTarget, e.hasPlan];
  };
  assert.deepEqual(of(null), [0, false]);
  assert.deepEqual(of('{not json'), [0, false]);
  assert.deepEqual(of('null'), [0, false]);
  assert.deepEqual(of('{"workoutType":"GYM_WORKOUT"}'), [0, true]);
  assert.deepEqual(of('{"workoutType":"ASSESSMENT","daysPerWeek":5}'), [5, false]);
  assert.deepEqual(of(null, '{not json'), [0, false]);
  assert.deepEqual(of(null, '{"calories":1600,"dietType":"Vegetarian"}'), [0, true]);
});

test('names, initials, goal and package names', () => {
  const who = (full_name: string | null, email: string | null) => {
    const e = entry({ client: { full_name, email } });
    return [e.name, e.initials];
  };
  assert.deepEqual(who('  Asha   Devi Rao ', null), ['Asha   Devi Rao', 'AR']);
  assert.deepEqual(who('   ', 'tara@example.invalid'), ['tara@example.invalid', 'T']);
  assert.deepEqual(who(null, null), ['Client', 'C']);
  assert.equal(entry({ client: { profile_data: { goal: ['Fat loss', 'Strength'] } } }).goal, 'Fat loss, Strength');
  assert.equal(entry({ client: { profile_data: { goal: ' ' } } }).goal, null);
  const pkg = (package_type: string | null) => entry({ client: { package_type } }).packageName;
  assert.deepEqual(['premium', 'intermediate', 'basic', 'elite', null, 'gold', 'constructor'].map(pkg),
    ['Elite', 'Standard', 'Beginner', 'Elite', 'Standard', 'Standard', 'Standard']);
});

// Reasons and the score

test('reasons appear exactly when their points are given', () => {
  const fine = { checkIns: daily(0), measurements: daily(1), photos: daily(1) };
  for (const nothing of ['No', 'no', 'None', '', null]) {
    const e = entry({ ...fine, weekly: [weeklyRow('a', 1, { joint_pain: nothing, missed_sessions: nothing, recovery_issues: nothing })] });
    assert.deepEqual([e.score, e.reasons], [0, []], JSON.stringify(nothing));
  }
  assert.equal(entry({ ...fine, weekly: [weeklyRow('a', 1, { missed_sessions: '0' })] }).score, 0);
  const all = entry({ ...fine, weekly: [weeklyRow('a', 1, { joint_pain: ' Hip ', missed_sessions: '1', recovery_issues: 'Sore' })] });
  assert.deepEqual([all.score, all.reasons], [45, ['Joint pain: Hip', 'Missed sessions: 1', 'Recovery: Sore']]);
  // Only the newest weekly check-in counts.
  assert.equal(entry({ ...fine, weekly: [weeklyRow('a', 8, { joint_pain: 'Hip' }), weeklyRow('b', 1)] }).score, 0);

  for (const i of rosterInputs(TODAY)) {
    const given = calculateAttentionScore(i.checkIns, i.weekly, i.measurements, i.photos, TODAY).reasons;
    assert.equal(buildRosterEntry(i).reasons.length, given.length, i.client.full_name!);
  }
});

test('the score and level are the other pages\', for the same rows, padded answers included', () => {
  const fine = { checkIns: daily(0), measurements: daily(1), photos: daily(1) };
  const answers = (joint_pain: string, missed_sessions = 'No', recovery_issues = 'No') => ({ joint_pain, missed_sessions, recovery_issues });
  const cases = [
    { ...fine, weekly: [weeklyRow('a', 1, answers(' none '))] },
    { ...fine, weekly: [weeklyRow('a', 1, answers('No ', ' 0 ', 'none\n'))] },
    { ...fine, weekly: [weeklyRow('a', 1, answers(' Hip ', '2 ', ' Sore'))] },
    { ...fine, weekly: [weeklyRow('a', 8, answers('Hip')), weeklyRow('b', 1, answers('None', '0', 'no'))] },
    { weekly: [weeklyRow('a', 3, answers('no', ' none '))] },
    { checkIns: daily(6, 7), weekly: [weeklyRow('a', 2, answers(' NO', 'No', '  '))] },
  ].map((over) => input(over));
  const level = { high: 'attention', medium: 'watch', low: 'on_track' };
  for (const i of [...cases, ...rosterInputs(TODAY)]) {
    const theirs = calculateAttentionScore(i.checkIns, i.weekly, i.measurements, i.photos, TODAY);
    const e = buildRosterEntry(i);
    assert.deepEqual([e.score, e.status], [theirs.score, level[theirs.level]], JSON.stringify(i.weekly));
  }
});

test('a reason shows the answer trimmed, and an answer of only spaces or a padded denial is none', () => {
  const fine = { checkIns: daily(0), measurements: daily(1), photos: daily(1) };
  const why = (extra: object) => entry({ ...fine, weekly: [weeklyRow('a', 1, extra)] }).reasons;
  assert.deepEqual(why({ joint_pain: ' none ', missed_sessions: ' 2 ' }), ['Missed sessions: 2']);
  assert.deepEqual(why({ joint_pain: ' ', missed_sessions: ' ', recovery_issues: ' ' }), []);
});

test('no "0 of the last 10 days" line beside "No check-in in n days"', () => {
  const e = entry({ checkIns: daily(12), measurements: daily(14), photos: daily(30) });
  assert.deepEqual(e.reasons, ['No check-in in 12 days', 'No measurements in 14 days', 'No progress photos in 30 days']);
  assert.equal(e.score, 55);
});

test('the compliance line names its window when the last 10 days would read as praise', () => {
  const line = (...gaps: number[]) => entry({ checkIns: daily(...gaps), measurements: daily(1), photos: daily(1) }).reasons;
  assert.deepEqual(line(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 29), ['Checked in on 11 of the last 30 days']);
  assert.deepEqual(line(0, 1, 2, 3, 29), ['Checked in on 4 of the last 10 days']);
  assert.deepEqual(line(0, 1, 2, 3, 4, 29), ['Checked in on 6 of the last 30 days']);
  // The window is as long as the history, up to 30 days; check-ins before it don't stretch it.
  assert.deepEqual(line(0, 1, 2, 3, 4, 19, 45), ['Checked in on 6 of the last 20 days']);
});

test('the score helpers can be given the clock', () => {
  const rows = daily(0, 1, 2);
  const later = new Date(2027, 5, 1);
  assert.equal(calculateCompliance(rows, 30, TODAY), 100);
  assert.equal(calculateCompliance(rows, 30, later), 0);
  assert.equal(calculateOverallConsistency(rows, TODAY), 13);
  assert.equal(calculateOverallConsistency(rows, later), 0);
  const done = rows.map((r) => ({ ...r, workout_status: 'done' }));
  assert.equal(calculateWorkoutActivity(done, 4, TODAY).completed, 3);
  assert.equal(calculateWorkoutActivity(done, 4, later).completed, 0);
  assert.equal(calculateAttentionScore(rows, [], rows, rows, TODAY).score, 0);
  assert.equal(calculateAttentionScore(rows, [], rows, rows, later).score, 55);
});

// A package that starts later than the client did (B30)

test('a renewal with a later start still shows this week’s missed days', () => {
  // Renewed today, the new term starting in 5 days; they checked in last week.
  const e = entry({ client: { package_start_date: ago(-5), package_duration: 3 }, checkIns: daily(6, 7, 8) });
  assert.deepEqual(e.week.days, ['missed', 'missed', 'missed', 'missed', 'missed', 'future', 'future']);
});

test('someone who checked in before their package start has started from that day', () => {
  const e = entry({ client: { package_start_date: ago(-5), package_duration: 3 }, checkIns: daily(3) });
  assert.deepEqual(e.week.days, ['before_start', 'before_start', 'done', 'missed', 'missed', 'future', 'future']);
  // The wait for a weekly check-in is counted from then too.
  const waited = entry({ client: { package_start_date: ago(-5), package_duration: 3 }, checkIns: daily(20, 1) });
  assert.deepEqual([waited.review.state, waited.review.daysSince], ['overdue', 20]);
});

test('a new client with a later start and no check-ins stays before the start', () => {
  const e = entry({ client: { created_at: noon(1), package_start_date: ago(-5), package_duration: 3 } });
  assert.deepEqual(e.week.days, Array(7).fill('before_start'));
  assert.equal(e.review.state, 'none');
});

test('rosterWeek compares workouts with targets over the same clients: those who have one', () => {
  const done = (...gaps: number[]) => daily(...gaps).map((r) => ({ ...r, workout_status: 'done' }));
  const planned = { active_workout_plan: JSON.stringify({ daysPerWeek: 3 }) };
  const week = rosterWeek([input({ client: planned, checkIns: done(0, 1) }), input({ checkIns: done(0, 1, 2, 3) })]);
  assert.deepEqual([week.workouts, week.workoutTarget], [2, 3]);
  // With nobody on a target there is only the total to say.
  const none = rosterWeek([input({ checkIns: done(0, 1) }), input({ checkIns: done(2) })]);
  assert.deepEqual([none.workouts, none.workoutTarget], [3, 0]);
});

test('a phone number that did not come as text is read as text, so a list of clients can still be drawn', () => {
  const base = rosterInputs(TODAY)[0];
  const odd = buildRosterEntry({ ...base, client: { ...base.client, phone_number: 9198000 as unknown as string } });
  assert.equal(odd.phone, '9198000');
  assert.equal(buildRosterEntry({ ...base, client: { ...base.client, phone_number: null } }).phone, null);
});

// Who is a current client: the plan's table, read on 26 December 2026

type StageInput = Parameters<typeof stageOf>[0];
const at = (day: string, hour = 12) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, hour, 30); };
const on = (date: string) => [{ user_id: 'c', date }];
/** Joined on 1 January and taken on on 1 February, without a package or a row, unless it says otherwise. */
const stage = (client: Partial<StageInput['client']> = {}, { hour = 10, ...rows }: Partial<Omit<StageInput, 'client'>> & { hour?: number } = {}) =>
  stageOf({
    checkIns: [], weekly: [], workouts: [], today: at('2026-12-26', hour), ...rows,
    client: { created_at: at('2026-01-01').toISOString(), taken_on: at('2026-02-01').toISOString(), package_start_date: null, package_duration: null, ...client },
  });
const pack = (package_start_date: string | null, package_duration: number | null = 3) => ({ package_start_date, package_duration });

for (const zone of ['Asia/Kolkata', 'America/New_York']) {
  const inZone = (name: string, body: () => void) => test(`${name} (${zone})`, () => {
    const before = process.env.TZ;
    process.env.TZ = zone;
    try { body(); } finally { if (before === undefined) delete process.env.TZ; else process.env.TZ = before; }
  });

  inZone("the package's days", () => {
    // Just after midnight and just before it: the hour doesn't move a day.
    for (const hour of [0, 23]) {
      assert.equal(stage(pack('2026-11-01'), { hour }), 'current', 'runs');
      assert.equal(stage(pack('2026-09-12'), { hour }), 'current', 'ended 14 days ago');
      assert.equal(stage(pack('2026-09-11'), { hour }), 'finished', 'ended 15 days ago');
      assert.equal(stage(pack('2027-01-09'), { hour }), 'current', 'starts in 14 days');
      assert.equal(stage(pack('2027-01-10'), { hour }), 'not_started', 'starts in 15 days');
    }
  });

  inZone('who sent something lately is current', () => {
    const over = pack('2026-03-01');
    assert.equal(stage(over), 'finished', 'sent nothing');
    assert.equal(stage(over, { checkIns: on('2026-12-12') }), 'current', 'a check-in 14 days ago');
    assert.equal(stage(over, { checkIns: on('2026-12-11') }), 'finished', 'a check-in 15 days ago');
    assert.equal(stage(over, { workouts: on('2026-12-25') }), 'current', 'a workout yesterday');
    assert.equal(stage(over, { workouts: on('2026-12-11') }), 'finished', 'a workout 15 days ago');
    const weekly = (day: string, hour: number) => [{ id: 'w', user_id: 'c', created_at: at(day, hour).toISOString() }];
    assert.equal(stage(over, { weekly: weekly('2026-12-13', 12) }), 'current', 'a weekly check-in 13 days ago');
    assert.equal(stage(over, { weekly: weekly('2026-12-12', 0) }), 'current', 'just after midnight 14 days ago');
    assert.equal(stage(over, { weekly: weekly('2026-12-11', 23) }), 'finished', 'just before midnight 15 days ago');
    // The newest counts, wherever it stands in the list, and so does a client who never had a package.
    assert.equal(stage(over, { checkIns: [...on('2026-12-20'), ...on('2026-10-01')] }), 'current');
    assert.equal(stage({}, { workouts: on('2026-12-25') }), 'current');
  });

  inZone('renewed early, then quiet: who checked in during the last 60 days stays, however far ahead the new start is', () => {
    const renewed = pack('2027-01-15');   // in 20 days
    const weekly = (day: string, hour: number) => [{ id: 'w', user_id: 'c', created_at: at(day, hour).toISOString() }];
    assert.equal(stage(renewed, { checkIns: on('2026-12-11') }), 'current', 'a check-in 15 days ago');
    assert.equal(stage(renewed, { checkIns: on('2026-10-27') }), 'current', 'a check-in 60 days ago');
    assert.equal(stage(renewed, { checkIns: on('2026-10-26') }), 'not_started', 'a check-in 61 days ago');
    assert.equal(stage(renewed, { weekly: weekly('2026-10-27', 0) }), 'current', 'a weekly check-in 60 days ago');
    assert.equal(stage(renewed, { weekly: weekly('2026-10-26', 23) }), 'not_started', 'a weekly check-in 61 days ago');
    assert.equal(stage(renewed), 'not_started', 'never checked in');
    // Only a start that lies ahead does this: not a package that is over, and not one without dates or a length.
    assert.equal(stage(pack('2026-08-01'), { checkIns: on('2026-12-11') }), 'finished', 'ended on 1 November');
    assert.equal(stage({}, { checkIns: on('2026-12-11') }), 'not_started', 'no package dates');
    assert.equal(stage(pack('2027-01-15', null), { checkIns: on('2026-12-11') }), 'not_started', 'a start without a length');
  });

  inZone('new to this coach', () => {
    const taken = (day: string, hour: number) => stage({ taken_on: at(day, hour).toISOString() });
    assert.equal(taken('2026-12-12', 0), 'current');
    assert.equal(taken('2026-12-11', 23), 'not_started');
    assert.equal(stage({ taken_on: null, created_at: at('2026-12-20').toISOString() }), 'current', 'no record: the day they joined counts');
    assert.equal(stage({ taken_on: null }), 'not_started', 'no record, joined long ago');
    assert.equal(stage({ taken_on: null, created_at: null }), 'not_started', 'neither');
    assert.equal(stage({ created_at: at('2026-12-20').toISOString() }), 'not_started', 'the record counts before the day they joined');
    // Someone who finished with another coach, and has just been taken on.
    assert.equal(stage({ ...pack('2026-03-01'), taken_on: at('2026-12-20').toISOString() }), 'current');
  });
}

test('no package dates', () => {
  assert.equal(stage(pack(null)), 'not_started');
  assert.equal(stage(pack(null, null)), 'not_started');
  assert.equal(stage(pack('2026-11-01', null)), 'not_started', 'a start without a length');
});

test("a client who isn't current", () => {
  const target = { active_workout_plan: JSON.stringify({ daysPerWeek: 4 }) };
  // Everything that would flag a current client: 70 days of silence, a sore knee, nothing measured or photographed.
  const flags = { weekly: [weeklyRow('w', 70, { joint_pain: 'Left knee' })], checkIns: [] };
  const finished = entry({ ...flags, client: { ...target, package_start_date: ago(150), package_duration: 3 } });
  const waiting = entry({ ...flags, client: target });
  for (const [e, stage] of [[finished, 'finished'], [waiting, 'not_started']] as const) {
    assert.deepEqual([e.stage, e.status, e.score, e.reasons], [stage, stage, 0, []]);
    assert.deepEqual([e.silent, e.pkg.endingSoon, e.pkg.toRenew], [false, false, false]);
    assert.deepEqual([e.review.state, e.review.label, e.review.latestId], ['none', 'Not due', 'w']);
    assert.deepEqual([e.week.days, e.week.checkIns, e.week.workouts], [Array(7).fill('before_start'), 0, 0]);
    assert.equal(primaryAction(e).kind, 'open');
  }
  const [vikram] = entries();
  const all = [finished, waiting, vikram];
  assert.deepEqual(needsYou(all), [vikram]);
  assert.deepEqual(['attention', 'watch', 'to_review', 'silent', 'ending'].map((v) => filterView(all, v as typeof VIEWS[number]).filter((e) => e !== vikram)), [[], [], [], [], []]);
  assert.deepEqual([filterView(all, 'not_started'), filterView(all, 'finished'), filterView(all, 'all').length], [[waiting], [finished], 3]);
  const { all: everyone, current, notStarted, finished: done } = rosterCounts(all);
  assert.deepEqual([everyone, current, notStarted, done], [3, 1, 1, 1]);
});

test('standingOf says what the roster says', () => {
  const over = input({ client: { package_start_date: ago(150), package_duration: 3 } });
  for (const i of [...rosterInputs(TODAY), over, { ...over, ...TRAINING }]) {
    const { stage, status, score, reasons } = buildRosterEntry(i);
    assert.deepEqual(standingOf(i), { stage, status, score, reasons }, i.client.full_name!);
  }
  assert.equal(standingOf(over).status, 'finished');
  assert.equal(standingOf({ ...over, ...TRAINING }).status, 'attention');
});

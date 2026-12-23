import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, format } from 'date-fns';
import {
  adherence, checkInValues, energyWord, frontPhotos, latestFirst, mealTotals, photoWeek, scoreOutOfTen, sentBy, stepsText, stressWord, supplementsLine,
  trainingWords, updatedWords, waistSummary, weekTitle, weightChart, workoutWord,
} from '../client/src/lib/client-overview';
import { packageWeek, weightSummary, weightWithChange } from '../client/src/lib/client-facts';
import { buildRosterEntry, checkInReview, startedOn, type ClientRow } from '../client/src/lib/coach-roster';
import type { Meal, MealPlanDraft } from '../client/src/lib/nutrition/types';
import type { MealPointer } from '../client/src/lib/nutrition/plan-io';

const today = new Date(2026, 11, 19, 10, 15);
const day = (ago: number) => format(addDays(today, -ago), 'yyyy-MM-dd');

test('energy and stress: the phone’s words for every value from 1 to 10, the nearest of 2, 5, 7 and 9, a tie takes the lower', () => {
  const values = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  assert.deepEqual(values.map(energyWord), ['Low', 'Low', 'Low', 'Steady', 'Steady', 'Steady', 'Good', 'Good', 'High', 'High']);
  assert.deepEqual(values.map(stressWord), ['Low', 'Low', 'Low', 'Manageable', 'Manageable', 'Manageable', 'Elevated', 'Elevated', 'High', 'High']);
  for (const empty of [null, undefined, 0, '', 'abc']) assert.deepEqual([energyWord(empty), stressWord(empty)], ['—', '—'], String(empty));
});

test('the workout as the phone words it, also in the old capitals', () => {
  assert.deepEqual(['done', 'cardio_day', 'rest_day', 'no', 'Done', 'Cardio', 'Rest', 'No', 'completed', null, ''].map(workoutWord),
    ['Done', 'Cardio', 'Rest day', 'Not today', 'Done', 'Cardio', 'Rest day', 'Not today', 'Done', '—', '—']);
});

test('a check-in’s values: never 0 for an empty one, hours without needless decimals', () => {
  assert.deepEqual(checkInValues({ date: day(0), morning_weight: '62.4', sleep_hours: '7.0', energy_level: 7, stress_level: 5, workout_status: 'done', nutrition_score: 8 }),
    { weight: '62.4 kg', sleep: '7 h', energy: 'Good', stress: 'Manageable', workout: 'Done', nutrition: '8 / 10' });
  assert.equal(checkInValues({ date: day(0), sleep_hours: 7.5 }).sleep, '7.5 h');
  assert.deepEqual(checkInValues({ date: day(0), morning_weight: 0, sleep_hours: 0, energy_level: 0, stress_level: null, workout_status: '', nutrition_score: 0 }),
    { weight: '—', sleep: '—', energy: '—', stress: '—', workout: '—', nutrition: '—' });
});

test('weekly answers: stress out of 10, and steps typed as words stay readable', () => {
  assert.deepEqual(['4', ' 7 ', 'quite high', '', null].map(scoreOutOfTen), ['4 / 10', '7 / 10', 'quite high', '—', '—']);
  assert.deepEqual(['8000', 'about 8000', '8,000', '8k', '', null].map(stepsText), ['8,000', 'about 8000', '8,000', '8k', null, null]);
});

// ------------------------------------------------------------------------------------------------- adherence

const client = (over: Partial<ClientRow> = {}): ClientRow => ({
  id: 'c', full_name: 'Asha Rao', email: null, phone_number: null, avatar_url: null, created_at: `${day(200)}T09:00:00`,
  package_type: 'elite', package_duration: 6, package_start_date: day(100), profile_data: null, active_meal_plan: null,
  active_workout_plan: JSON.stringify({ level: 'Intermediate', workoutType: 'GYM_WORKOUT', daysPerWeek: 4 }), ...over,
});
const daily = (ago: number, over: Record<string, unknown> = {}) => ({ user_id: 'c', date: day(ago), workout_status: 'rest_day', nutrition_score: null, ...over });

test('adherence: the last 28 days up to today, per week', () => {
  const checkIns = [
    ...[0, 1, 2, 3, 27].map((ago) => daily(ago, { workout_status: 'done', nutrition_score: 8 })),
    daily(3, { nutrition_score: 6 }),                                        // the same day twice counts once
    daily(28, { workout_status: 'done', nutrition_score: 1 }),               // outside
    daily(-1, { workout_status: 'done' }),                                   // tomorrow
  ];
  assert.deepEqual(adherence(client(), checkIns, today), { checkIns: 1.25, workouts: 1.25, target: 4, nutrition: 7.7, since: null });
});

test('adherence: someone who started 3 or 10 days ago is divided by the weeks since, never by less than one', () => {
  const three = client({ created_at: `${day(3)}T09:00:00`, package_start_date: day(3) });
  const a = adherence(three, [0, 1, 2].map((ago) => daily(ago, { workout_status: 'done' })), today);
  assert.deepEqual([a.checkIns, a.workouts, format(a.since!, 'd MMM')], [3, 3, '16 Dec']);
  const ten = client({ created_at: `${day(30)}T09:00:00`, package_start_date: day(10) });
  const b = adherence(ten, Array.from({ length: 11 }, (_, ago) => daily(ago)), today);
  assert.equal(b.checkIns, 7);   // 11 days in 11/7 weeks
  assert.equal(format(b.since!, 'd MMM'), '9 Dec');
  // A check-in before the package start counts as started, as on the Clients page.
  const renewed = client({ created_at: `${day(90)}T09:00:00`, package_start_date: day(3) });
  assert.equal(adherence(renewed, [daily(60), daily(0)], today).since, null);
});

test('adherence: no plan has no target, no scores have no average, and nothing at all is zeros', () => {
  assert.deepEqual(adherence(client({ active_workout_plan: null }), [], today), { checkIns: 0, workouts: 0, target: 0, nutrition: null, since: null });
  const unknown = adherence(client({ created_at: null, package_start_date: null }), [], today);
  assert.deepEqual(unknown, { checkIns: 0, workouts: 0, target: 4, nutrition: null, since: null });
});

test('started: the later of joined and package start, but no later than the first check-in', () => {
  const c = client({ created_at: `${day(20)}T09:00:00`, package_start_date: day(10) });
  assert.equal(format(startedOn(c, [])!, 'yyyy-MM-dd'), day(10));
  assert.equal(format(startedOn(c, [daily(15), daily(2)])!, 'yyyy-MM-dd'), day(15));
  assert.equal(startedOn(client({ created_at: null, package_start_date: null }), []), null);
});

test('adherence: a cardio day is a workout, as on the Clients page (B52)', () => {
  const monday = client({ created_at: `${day(5)}T09:00:00`, package_start_date: day(5) });   // this week is all of their time
  const rows = [daily(0, { workout_status: 'cardio_day' }), daily(1, { workout_status: 'done' }), daily(2, { workout_status: 'Cardio' }), daily(3, { workout_status: 'rest_day' }), daily(4, { workout_status: 'done' })];
  const roster = buildRosterEntry({ client: monday, checkIns: rows, weekly: [], measurements: [], photos: [], reviewedIds: new Set(), note: null, today });
  assert.equal(roster.week.workouts, 4);
  assert.equal(adherence(monday, rows, today).workouts, roster.week.workouts);
});

test('adherence: someone whose start is still to come has no numbers yet', () => {
  const later = client({ created_at: `${day(3)}T09:00:00`, package_start_date: day(-10) });
  const a = adherence(later, [], today);
  assert.deepEqual([a.checkIns, a.workouts, a.nutrition, a.since, format(a.starts!, 'd MMM')], [null, null, null, null, '29 Dec']);
  assert.equal(adherence(client({ package_start_date: day(0), created_at: `${day(0)}T09:00:00` }), [], today).starts, undefined);
});

// ------------------------------------------------------------------------------------------------- the review state

test('each check-in: reviewed, to review within 14 days, else not reviewed — the roster’s rule', () => {
  const sent = (ago: number) => `${day(ago)}T18:00:00`;
  assert.deepEqual([checkInReview(sent(40), true, today), checkInReview(sent(0), false, today), checkInReview(sent(14), false, today), checkInReview(sent(15), false, today)],
    ['reviewed', 'to_review', 'to_review', 'not_reviewed']);
  for (const [ago, reviewed, state] of [[2, false, 'to_review'], [12, false, 'to_review'], [20, false, 'overdue'], [12, true, 'overdue'], [2, true, 'reviewed']] as const) {
    const weekly = [{ id: 'w', user_id: 'c', created_at: sent(ago) }];
    const entry = buildRosterEntry({ client: client(), checkIns: [], weekly, measurements: [], photos: [], reviewedIds: new Set(reviewed ? ['w'] : []), note: null, today });
    assert.equal(entry.review.state, state, `${ago} ${reviewed}`);
  }
});

test('newest first, and what a mark up to one of them covers, to the microsecond', () => {
  const rows = ['2026-12-10T10:00:00.000001+05:30', '2026-12-17T10:00:00.000002+05:30', '2026-12-17T10:00:00.000001+05:30'].map((created_at) => ({ created_at }));
  assert.deepEqual(latestFirst(rows).map((r) => r.created_at.slice(8, 10) + r.created_at.slice(25, 26)), ['172', '171', '101']);
  assert.deepEqual(rows.map((r) => sentBy(r.created_at, '2026-12-17T10:00:00.000001+05:30')), [true, false, true]);
});

test('“Week of 7 December”, or nothing without a week', () => {
  assert.equal(weekTitle('2026-12-07', today), 'Week of 7 December');
  assert.equal(weekTitle('2025-12-29', today), 'Week of 29 December 2025');
  assert.deepEqual([weekTitle(null, today), weekTitle('', today)], [null, null]);
});

// ------------------------------------------------------------------------------------------------- weight

const w = (ago: number, kg: number | string | null) => ({ date: day(ago), morning_weight: kg });

test('one function for the 30-day change: text values, zero, the future, one point', () => {
  const rows = [w(40, 70), w(30, '69.5'), w(10, 0), w(2, 68.1), w(-1, 10)];
  assert.deepEqual(weightSummary(rows, day(0)), { latest: 68.1, latestDate: day(2), change: -1.4 });
  assert.deepEqual(weightWithChange(rows, day(0)), { latest: 68.1, change: -1.4 });
  assert.deepEqual(weightSummary([w(2, 68)], day(0)), { latest: 68, latestDate: day(2), change: null });
  assert.deepEqual(weightSummary([w(2, null)], day(0)), { latest: null, latestDate: null, change: null });
  const roster = buildRosterEntry({ client: client(), checkIns: rows.map((r) => ({ user_id: 'c', ...r })), weekly: [], measurements: [], photos: [], reviewedIds: new Set(), note: null, today });
  assert.equal(roster.weight.change30d, -1.4);
});

test('the chart: 8 weeks of weights, whole-kg steps, a few dates', () => {
  assert.deepEqual(weightChart([], day(0)).points, []);
  const one = weightChart([w(3, 62.4)], day(0));
  assert.deepEqual([one.points.length, one.yTicks], [1, [61, 62, 63]]);
  const gap = weightChart([w(56, 90), w(55, 64.6), w(54, '64.2'), w(0, 62.4), w(30, 0)], day(0));
  assert.deepEqual(gap.points.map((p) => [p.day, p.kg]), [[0, 64.6], [1, 64.2], [55, 62.4]]);   // day 56 back is outside the 8 weeks
  assert.deepEqual(gap.yTicks, [62, 63, 64, 65]);
  assert.deepEqual(gap.xTicks, [0, 18, 37, 55]);
  assert.deepEqual(weightChart([w(1, 62), w(0, 62)], day(0)).yTicks, [61, 62, 63]);
  assert.deepEqual(weightChart([w(1, 62), w(0, 62)], day(0)).xTicks, [0, 1]);
  const wide = weightChart([w(1, 62), w(0, 624)], day(0)).yTicks;   // a typing mistake
  assert.ok(wide.length <= 12 && wide[0] <= 62 && wide.at(-1)! >= 624 && wide.every(Number.isInteger), String(wide));
});

test('8 weeks across a daylight-saving change', () => {
  const before = process.env.TZ;
  try {
    for (const [zone, now] of [['America/New_York', '2026-11-20'], ['Pacific/Auckland', '2026-10-20'], ['America/New_York', '2026-04-10']]) {
      process.env.TZ = zone;
      const [y, m, d] = now.split('-').map(Number);
      const at = new Date(y, m - 1, d, 0, 30);
      const rows = [56, 55, 28, 0].map((ago) => ({ date: format(addDays(at, -ago), 'yyyy-MM-dd'), morning_weight: 60 + ago / 10 }));
      const chart = weightChart(rows, format(at, 'yyyy-MM-dd'));
      assert.deepEqual(chart.points.map((p) => p.day), [0, 27, 55], `${zone} ${now}`);
      assert.equal(chart.points[0].date, rows[1].date);
      const all = rows.map((r) => ({ user_id: 'c', ...r, workout_status: 'done' }));
      assert.equal(adherence(client({ created_at: '2025-01-01', package_start_date: '2025-01-01' }), all, at).checkIns, 0.25, zone);
    }
  } finally {
    if (before === undefined) delete process.env.TZ; else process.env.TZ = before;
  }
});

// ------------------------------------------------------------------------------------------------- progress

const m = (ago: number, waist: number | string | null) => ({ date: day(ago), waist });

test('waist since start: text values, 0, one, none', () => {
  assert.deepEqual(waistSummary([]), { lastMeasured: null, waist: null });
  assert.deepEqual(waistSummary([m(3, null), m(10, 0)]), { lastMeasured: day(3), waist: null });
  assert.deepEqual(waistSummary([m(3, '84.00'), m(1, '')]), { lastMeasured: day(1), waist: { value: 84, date: day(3), change: null } });
  assert.deepEqual(waistSummary([m(2, '80.5'), m(40, 83.7), m(20, 82)]), { lastMeasured: day(2), waist: { value: 80.5, date: day(2), change: -3.2 } });
});

test('front photos: the first and the latest, one only once', () => {
  const p = (ago: number, front: string | null) => ({ id: `p${ago}`, date: day(ago), front_url: front, user_id: 'c' });
  assert.deepEqual(frontPhotos([p(1, null)]), []);
  assert.deepEqual(frontPhotos([p(5, 'a'), p(1, null)]).map((x) => x.id), ['p5']);
  assert.deepEqual(frontPhotos([p(1, 'c'), p(30, 'a'), p(9, 'b')]).map((x) => x.id), ['p30', 'p1']);
});

test('photo weeks are the header’s weeks, also for a renewed client; none without a package start or before it', () => {
  const renewed = day(14);   // renewed 14 days ago: "Week 3 of 26", however long they have been checking in
  assert.equal(packageWeek(renewed, 6, day(0))!.week, 3);
  assert.deepEqual([day(0), day(7), day(14), day(15), day(90)].map((d) => photoWeek(d, renewed, 6)), [3, 2, 1, null, null]);
  for (const d of [day(0), day(5), day(13)]) assert.equal(photoWeek(d, renewed, 6), packageWeek(renewed, 6, d)!.week, d);
  assert.deepEqual([photoWeek(day(0), null, 6), photoWeek(day(0), renewed, null)], [null, null]);
});

// ------------------------------------------------------------------------------------------------- plans

test('the training plan in the words of the Plans page', () => {
  const plan = (level: string, workoutType: string, daysPerWeek: number) => JSON.stringify({ level, workoutType, daysPerWeek });
  assert.deepEqual(trainingWords(plan('Intermediate', 'GYM_WORKOUT', 4)), { words: 'Intermediate gym · 4 days', assessment: false });
  assert.deepEqual(trainingWords(plan('Advanced', 'CALIS_COMPOUND_LIFTS', 5)), { words: 'Advanced calisthenics + compound lifts · 5 days', assessment: false });
  assert.deepEqual(trainingWords(plan('Beginner', 'ASSESSMENT', 5)), { words: 'Assessment plan · 5 days', assessment: true });
  assert.deepEqual([null, '', 'not json', '{}'].map(trainingWords), [null, null, null, null]);
  assert.deepEqual([0, 1, 3].map((n) => updatedWords(addDays(today, -n).toISOString(), today)), ['Updated today', 'Updated yesterday', 'Updated 3 days ago']);
  assert.equal(updatedWords(null, today), null);
});

test('supplements in one line: only what the coach entered, nothing about how often (B53)', () => {
  const list = (...rows: [string, string, string?][]) => JSON.stringify(rows.map(([name, serving, timing]) => ({ name, serving, timing })));
  assert.equal(supplementsLine(list(['Creatine', '5 g daily', ''])), 'Creatine 5 g daily');
  assert.equal(supplementsLine(list(['Vitamin D3', '60,000 IU'])), 'Vitamin D3 60,000 IU');
  assert.equal(supplementsLine(list(['Creatine', '5 g', 'Morning'], ['Whey', '1 scoop'], ['D3', ''])), 'Creatine 5 g, Morning + 2 more');
  assert.equal(supplementsLine(list(['Vitamin D3', '', 'With breakfast'])), 'Vitamin D3, With breakfast');
  assert.equal(supplementsLine(list(['', '5 g'])), 'None set');
  for (const none of [null, '', '[]', 'not json', '{}']) assert.equal(supplementsLine(none), 'None set', String(none));
  assert.equal(supplementsLine([{ name: 'Creatine', serving: '5 g' }]), 'Creatine 5 g');   // a jsonb column answers with the list itself
});

test('meal plan totals: against the targets, and no total while a meal lists no calories (B47)', () => {
  const written = (key: Meal['key'], calories: number | null, protein: number | null): Meal => ({ key, title: '', items: [], legacy: { description: 'x', calories, protein, carbs: null, fats: null } });
  const draft = (...meals: Meal[]): MealPlanDraft => ({ dietType: 'Eggetarian', targets: { calories: 1750, protein: 110, carbs: null, fats: null }, meals });
  const pointer = (protein: number | null): MealPointer => ({ calories: 1750, dietType: 'Eggetarian', protein, carbs: null, fats: null });
  const full = mealTotals(draft(written('breakfast', 626, 40), written('lunch', 1000, 57)), pointer(110));
  assert.deepEqual([full.kcal, full.protein], [{ planned: 1626, target: 1750, missing: null }, { planned: 97, target: 110, missing: null }]);
  const gaps = mealTotals(draft(written('breakfast', null, null), written('lunch', 400, 20), written('dinner', null, 10)), pointer(null));
  assert.deepEqual(gaps.kcal, { planned: null, target: 1750, missing: 'Breakfast and dinner list no calories, so there’s no total.' });
  assert.deepEqual(gaps.protein, { planned: null, target: null, missing: 'Breakfast lists no protein, so there’s no total.' });
  const snacks = mealTotals(draft(written('mid_morning_snack', null, 1), written('evening_snack', null, 1)), pointer(null));
  assert.equal(snacks.kcal.missing, 'Mid-morning snack and evening snack list no calories, so there’s no total.');
});

/**
 * Sample data for the screenshot harness: a fictional coach (Riya Menon) with eight clients, shaped like the
 * real tables (see sqlmigrationfiles/ and client/src). "Today" is fixed so every run draws the same pages.
 */
import { toPointer, toSaveMeals } from '../../client/src/lib/nutrition/plan-io';
import type { Food, MealPlanDraft } from '../../client/src/lib/nutrition/types';
import { ashaMeals, foods as CANVAS } from '../fixtures/meal-plan-asha';

export type Row = Record<string, unknown>;

export const TODAY = '2026-12-19';
/** Saturday 19 December 2026, 10:15 in Asia/Kolkata. */
export const NOW = new Date('2026-12-19T04:45:00Z');
export const TIMEZONE = 'Asia/Kolkata';

const uuid = (group: number, n: number) => `00000000-0000-4000-${String(group).padStart(4, '0')}-${String(n).padStart(12, '0')}`;
export const COACH_ID = uuid(1, 1);
export const ADMIN_ID = uuid(1, 2);
export const clientId = (i: number) => uuid(2, i);
export const OTHER_COACH_IDS = [uuid(1, 3), uuid(1, 4)];

export const daysAgo = (n: number): string => {
  const [y, m, d] = TODAY.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - n)).toISOString().slice(0, 10);
};
export const stamp = (n: number, time = '07:30:00') => `${daysAgo(n)}T${time}+05:30`;
/** Deterministic pseudo-random in [0, 1) so the data never changes between runs. */
const noise = (a: number, b: number) => ((Math.sin(a * 12.9898 + b * 78.233) * 43758.5453) % 1 + 1) % 1;

// ---------------------------------------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------------------------------------

type ClientSpec = {
  name: string; pkg: 'elite' | 'standard' | 'beginner'; months: number; startedDaysAgo: number;
  lastCheckInGap: number; adherence: number; weeklyGap: number | null; measurementGap: number | null; photoGap: number | null;
  weight: number; weeklyChange: number; note?: string; coachId?: string;
  goal: string; injuries?: string; allergies?: string; medical?: string;
  weekly?: Partial<Record<'joint_pain' | 'missed_sessions' | 'recovery_issues' | 'feedback', string>>;
};

const RIYA_CLIENTS: ClientSpec[] = [
  { name: 'Vikram Shah', pkg: 'standard', months: 3, startedDaysAgo: 60, lastCheckInGap: 9, adherence: 0.45, weeklyGap: 14, measurementGap: 20, photoGap: 40, weight: 88.4, weeklyChange: -0.2, goal: 'Lose fat', note: 'Travelling for work most weeks. Plan sent as a PDF as well.', weekly: { feedback: 'Hard to eat on plan while travelling.' } },
  { name: 'Karan Malhotra', pkg: 'elite', months: 6, startedDaysAgo: 120, lastCheckInGap: 6, adherence: 0.7, weeklyGap: 8, measurementGap: 9, photoGap: 12, weight: 79.2, weeklyChange: -0.3, goal: 'Build muscle', injuries: 'Left knee', weekly: { joint_pain: 'Left knee hurts on deep squats', feedback: 'Strength is up, knee still sore.' } },
  { name: 'Rahul Iyer', pkg: 'beginner', months: 3, startedDaysAgo: 25, lastCheckInGap: 0, adherence: 0.95, weeklyGap: 4, measurementGap: 5, photoGap: 5, weight: 94.6, weeklyChange: -0.7, goal: 'Lose fat', note: 'Very keen. Keep the plan simple for the first month.' },
  { name: 'Sana Qureshi', pkg: 'standard', months: 3, startedDaysAgo: 45, lastCheckInGap: 1, adherence: 0.8, weeklyGap: 3, measurementGap: 3, photoGap: 10, weight: 63.1, weeklyChange: -0.4, goal: 'Tone up', weekly: { missed_sessions: '2', feedback: 'Missed two sessions after exams.' } },
  { name: 'Asha Rao', pkg: 'elite', months: 6, startedDaysAgo: 60, lastCheckInGap: 0, adherence: 0.92, weeklyGap: 2, measurementGap: 2, photoGap: 2, weight: 68.3, weeklyChange: -0.5, goal: 'Lose fat', allergies: 'Allergic to peanuts and prawns', medical: 'Mild asthma, carries an inhaler', note: 'Eggetarian. Allergic to peanuts and prawns. Prefers a light dinner.', weekly: { feedback: 'Feeling stronger. Dinner portions are filling.' } },
  { name: 'Neha Kapoor', pkg: 'standard', months: 6, startedDaysAgo: 150, lastCheckInGap: 3, adherence: 0.75, weeklyGap: 6, measurementGap: 14, photoGap: 21, weight: 71.8, weeklyChange: -0.2, goal: 'Tone up' },
  { name: 'Priya Nair', pkg: 'beginner', months: 1, startedDaysAgo: 28, lastCheckInGap: 0, adherence: 0.88, weeklyGap: 5, measurementGap: 7, photoGap: 7, weight: 59.4, weeklyChange: -0.3, goal: 'Lose fat', note: 'Package ends in two days. Ask about renewing.' },
  { name: 'Arjun Mehta', pkg: 'elite', months: 3, startedDaysAgo: 80, lastCheckInGap: 12, adherence: 0.3, weeklyGap: 25, measurementGap: 35, photoGap: 50, weight: 101.5, weeklyChange: 0.1, goal: 'Lose fat', injuries: 'Lower back', weekly: { recovery_issues: 'Poor sleep, back stiff', feedback: 'Busy quarter-end at work.' } },
];

const OTHER_CLIENTS: ClientSpec[] = [
  { name: 'Ishaan Verma', pkg: 'standard', months: 3, startedDaysAgo: 50, lastCheckInGap: 1, adherence: 0.8, weeklyGap: 3, measurementGap: 6, photoGap: 9, weight: 82.0, weeklyChange: -0.3, goal: 'Build muscle', coachId: OTHER_COACH_IDS[0] },
  { name: 'Tara Bose', pkg: 'elite', months: 6, startedDaysAgo: 90, lastCheckInGap: 2, adherence: 0.85, weeklyGap: 4, measurementGap: 8, photoGap: 15, weight: 66.7, weeklyChange: -0.2, goal: 'Tone up', coachId: OTHER_COACH_IDS[0] },
  { name: 'Dev Kulkarni', pkg: 'beginner', months: 3, startedDaysAgo: 33, lastCheckInGap: 7, adherence: 0.5, weeklyGap: 12, measurementGap: 21, photoGap: 33, weight: 90.2, weeklyChange: -0.1, goal: 'Lose fat', coachId: OTHER_COACH_IDS[0] },
  { name: 'Meghna Sethi', pkg: 'standard', months: 3, startedDaysAgo: 70, lastCheckInGap: 0, adherence: 0.9, weeklyGap: 1, measurementGap: 4, photoGap: 4, weight: 61.0, weeklyChange: -0.4, goal: 'Lose fat', coachId: OTHER_COACH_IDS[1] },
  { name: 'Yash Rathore', pkg: 'elite', months: 6, startedDaysAgo: 140, lastCheckInGap: 4, adherence: 0.7, weeklyGap: 9, measurementGap: 12, photoGap: 18, weight: 85.5, weeklyChange: -0.2, goal: 'Build muscle', coachId: OTHER_COACH_IDS[1] },
  { name: 'Zoya Ansari', pkg: 'beginner', months: 3, startedDaysAgo: 20, lastCheckInGap: 0, adherence: 0.9, weeklyGap: 6, measurementGap: 6, photoGap: 6, weight: 57.8, weeklyChange: -0.5, goal: 'Tone up', coachId: OTHER_COACH_IDS[1] },
];

const ALL_CLIENTS = [...RIYA_CLIENTS, ...OTHER_CLIENTS];
const specOf = (i: number) => ALL_CLIENTS[i - 1];
const emailOf = (name: string) => `${name.toLowerCase().replace(/[^a-z]+/g, '.')}@example.invalid`;
export const isoDate = (n: number) => daysAgo(n);
const addMonths = (date: string, months: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
};

const ASHA = RIYA_CLIENTS.findIndex((c) => c.name === 'Asha Rao') + 1;
export const ASHA_ID = clientId(ASHA);

/** Priya's plan is saved as items: the plan on the design canvas (1,626 kcal, targets 1,750 kcal and 110 g protein). Asha keeps her text-only plan. */
export const PRIYA_ID = clientId(RIYA_CLIENTS.findIndex((c) => c.name === 'Priya Nair') + 1);
export const ITEM_PLAN: MealPlanDraft = { dietType: 'Eggetarian', targets: { calories: 1750, protein: 110, carbs: null, fats: null }, meals: ashaMeals() };

/** Sana has targets but no plan of her own, so the phone shows her the shared template with those calories and that diet. */
export const SANA_ID = clientId(RIYA_CLIENTS.findIndex((c) => c.name === 'Sana Qureshi') + 1);

const coachRow = (id: string, name: string, extra: Row = {}): Row => ({
  id, email: emailOf(name), full_name: name, role: 'coach', coach_id: null, phone_number: '+919800000000', avatar_url: null,
  created_at: stamp(400), package_type: null, package_duration: null, package_start_date: null, profile_data: {},
  active_meal_plan: null, active_workout_plan: null, onboarding_step: 3, can_edit_global_templates: false, ...extra,
});

const MEAL_PLAN_ASHA = JSON.stringify({ calories: 1600, dietType: 'Eggetarian' });
const ACTIVE_MEAL_PLANS: Record<string, string> = {
  [ASHA_ID]: MEAL_PLAN_ASHA, [PRIYA_ID]: toPointer(ITEM_PLAN), [SANA_ID]: JSON.stringify({ calories: 1600, dietType: 'Vegetarian' }),
};
const WORKOUT_PLAN_ASHA = JSON.stringify({ level: 'Beginner', workoutType: 'GYM_WORKOUT', subCategory: '0_EXPERIENCE', daysPerWeek: 3 });

const clientRows: Row[] = ALL_CLIENTS.map((spec, index) => {
  const id = clientId(index + 1);
  const startDate = isoDate(spec.startedDaysAgo);
  return {
    id, email: emailOf(spec.name), full_name: spec.name, role: 'client', coach_id: spec.coachId ?? COACH_ID,
    phone_number: `+9198${String(10000000 + index * 137).slice(0, 8)}`, avatar_url: null, created_at: stamp(spec.startedDaysAgo + 3),
    package_type: spec.pkg, package_duration: spec.months, package_start_date: startDate,
    profile_data: { goal: spec.goal, injuries: spec.injuries ?? null, medicalCondition: spec.medical ?? null, allergies: spec.allergies ?? null },
    active_meal_plan: ACTIVE_MEAL_PLANS[id] ?? null, active_workout_plan: id === ASHA_ID ? WORKOUT_PLAN_ASHA : null,
    training_note: id === ASHA_ID ? 'Start with machines for the first two weeks. Add 2.5 kg only when every set is clean.' : null,
    nutrition_note: id === ASHA_ID ? 'Two litres of water before 4 pm. Keep dinner light and finish by 8:30 pm.' : null,
    supplements_data: id === ASHA_ID ? JSON.stringify([{ id: 's1', name: 'Whey protein', serving: '1 scoop', timing: 'After training' }, { id: 's2', name: 'Vitamin D3', serving: '1 tablet', timing: 'With breakfast' }]) : null,
    onboarding_step: 3, can_edit_global_templates: false,
  };
});

export const USERS: Row[] = [
  coachRow(COACH_ID, 'Riya Menon', { can_edit_global_templates: true }),
  coachRow(ADMIN_ID, 'Dawnage Admin', { role: 'admin', can_edit_global_templates: true }),
  coachRow(OTHER_COACH_IDS[0], 'Dev Patel'),
  coachRow(OTHER_COACH_IDS[1], 'Meera Joshi'),
  ...clientRows,
];

/**
 * People who were in the program and have no coach now, for a test to add to the users: one finished in September, one stopped
 * early, and one finished a week ago and has a long name, no number and no goal.
 */
export const FINISHED: Row[] = [
  { id: 'done-1', role: 'client', coach_id: null, full_name: 'Imran Sheikh', email: 'imran.sheikh@example.invalid', phone_number: '+91 98000 00101', avatar_url: null, created_at: '2026-06-01T09:00:00Z', package_type: 'elite', package_start_date: '2026-06-02', package_duration: 3, profile_data: { goal: 'Lose 8 kg before the wedding' }, active_workout_plan: null, active_meal_plan: null },
  { id: 'done-2', role: 'client', coach_id: null, full_name: 'Kavya Nambiar', email: 'kavya.nambiar@example.invalid', phone_number: '+91 98000 00102', avatar_url: null, created_at: '2026-11-28T09:00:00Z', package_type: 'standard', package_start_date: '2026-12-01', package_duration: 3, profile_data: { goal: 'Run 5 km' }, active_workout_plan: null, active_meal_plan: null },
  { id: 'done-3', role: 'client', coach_id: null, full_name: 'Meenakshisundaram Venkataraghavan', email: 'meenakshisundaram.venkataraghavan@example.invalid', phone_number: null, avatar_url: null, created_at: '2026-06-10T09:00:00Z', package_type: 'beginner', package_start_date: '2026-06-12', package_duration: 6, profile_data: {}, active_workout_plan: null, active_meal_plan: null },
];

/** Still on Riya's list and not coached now, for a test to add to the users: one finished in September, and one joined 100 days ago and never began. */
export const NOT_CURRENT: Row[] = [
  { ...FINISHED[0], coach_id: COACH_ID },
  { id: 'never-began', role: 'client', coach_id: COACH_ID, full_name: 'Leela Varma', email: 'leela.varma@example.invalid', phone_number: null, avatar_url: null, created_at: stamp(100), package_type: 'beginner', package_start_date: null, package_duration: null, profile_data: {}, active_workout_plan: null, active_meal_plan: null },
];

/** On Riya's list with a package that ended 60 days ago, for a test to add: no check-ins and no workouts, only a run 3 days ago. */
export const RUNNER: Row = { ...FINISHED[0], id: 'runner', coach_id: COACH_ID, full_name: 'Nitin Sawant', email: 'nitin.sawant@example.invalid', package_start_date: '2026-07-20' };
export const RUNNER_LOG: Row = {
  id: 'runner-log', user_id: 'runner', plan_id: 'runner-plan', run_id: 'runner-run', week_number: 1, planned: { id: 'runner-run', day: 3, type: 'Easy', minutes: 30, km: null, intensity: null, effort: 4, note: null },
  date: daysAgo(3), distance_km: 4.5, duration_seconds: 1830, average_heart_rate: null, effort: 4, pain: 'none', pain_where: null, notes: null, created_at: stamp(3), updated_at: stamp(3),
};
/** The same client, when all they did was log what they ate. */
export const RUNNER_MEAL: Row = {
  id: 'runner-meal', user_id: 'runner', date: daysAgo(1), meal_type: 'Lunch', status: 'other', planned: null, items: [{ typed: true, name: 'Rajma chawal', calories: 520, protein: 18, carbs: 84, fats: 11 }],
  calories: 520, protein: 18, carbs: 84, fats: 11, photo: null, photo_removed_at: null, note: null, created_at: stamp(1), updated_at: stamp(1),
};

// ---------------------------------------------------------------------------------------------------------
// Per-client history
// ---------------------------------------------------------------------------------------------------------

const WORKOUT_CYCLE = ['done', 'done', 'rest_day', 'done', 'cardio_day', 'done', 'rest_day'];
const DIGESTION = ['none', 'none', 'none', 'bloated', 'none'];

const dailyCheckIns: Row[] = [];
const weeklyCheckIns: Row[] = [];
const bodyMeasurements: Row[] = [];
const progressPhotos: Row[] = [];
const coachNotes: Row[] = [];
const coachClientHistory: Row[] = [];
const clientPayments: Row[] = [];
const paymentTransactions: Row[] = [];

ALL_CLIENTS.forEach((spec, index) => {
  const i = index + 1;
  const id = clientId(i);

  for (let d = spec.lastCheckInGap; d < Math.min(spec.startedDaysAgo, 75); d++) {
    if (d !== spec.lastCheckInGap && noise(i, d) > spec.adherence) continue;
    const date = isoDate(d);
    const status = WORKOUT_CYCLE[(d + i) % 7];
    dailyCheckIns.push({
      id: uuid(3, i * 1000 + d), user_id: id, date, morning_weight: Number((spec.weight + spec.weeklyChange * (d / 7) * -1 + (noise(d, i) - 0.5) * 0.4).toFixed(1)),
      sleep_hours: Number((6 + noise(i, d + 1) * 2.2).toFixed(1)), workout_status: status, workout_performance: status === 'done' ? 6 + Math.round(noise(d, i + 2) * 3) : null,
      nutrition_score: 5 + Math.round(noise(i + 3, d) * 4), calorie_intake: 1450 + Math.round(noise(d, i + 4) * 350), water_liters: Number((2 + noise(d, i + 5) * 1.6).toFixed(1)),
      daily_steps: 5500 + Math.round(noise(d, i + 6) * 6000), protein: 95 + Math.round(noise(d, i + 7) * 45), carbs: 140 + Math.round(noise(d, i + 8) * 70), fats: 40 + Math.round(noise(d, i + 9) * 25),
      energy_level: 5 + Math.round(noise(i + 5, d) * 4), hunger_level: 3 + Math.round(noise(i + 6, d) * 4), stress_level: 2 + Math.round(noise(i + 7, d) * 5),
      digestion: DIGESTION[(d + i) % DIGESTION.length], notes: null, created_at: stamp(d, '21:10:00'), updated_at: stamp(d, '21:10:00'),
    });
  }

  if (spec.weeklyGap !== null) {
    for (let w = 0; w < 5; w++) {
      const gap = spec.weeklyGap + w * 7;
      if (gap >= spec.startedDaysAgo) break;
      const latest = w === 0;
      weeklyCheckIns.push({
        id: uuid(4, i * 100 + w), user_id: id, created_at: stamp(gap, '19:40:00'), week_start_date: isoDate(gap + 4),
        overall_feeling: latest ? 'Good, steady week' : 'Good', weekly_wins: latest ? 'Hit every session and the water target' : 'Stayed consistent',
        nutrition_adherence: latest && spec.adherence < 0.6 ? 'No' : 'Yes', digestion: 'Good', enjoying_meals: 'Yes', hunger_levels: 'Manageable', nutrition_questions: null,
        training_progress: latest && spec.adherence < 0.6 ? 'No' : 'Yes', enjoying_training: 'Yes',
        missed_sessions: latest ? spec.weekly?.missed_sessions ?? 'No' : 'No', joint_pain: latest ? spec.weekly?.joint_pain ?? 'No' : 'No',
        step_count: String(6500 + w * 300), training_questions: null, recovery_issues: latest ? spec.weekly?.recovery_issues ?? 'No' : 'No',
        water_intake: '3', stress_level: String(3 + (w % 3)), overall_experience: 'Very good', feedback: latest ? spec.weekly?.feedback ?? null : null,
      });
    }
  }

  if (spec.measurementGap !== null) {
    for (let m = 0; m < 4; m++) {
      const gap = spec.measurementGap + m * 14;
      if (gap >= spec.startedDaysAgo) break;
      bodyMeasurements.push({
        id: uuid(5, i * 100 + m), user_id: id, date: isoDate(gap), weight: Number((spec.weight + m * 0.9).toFixed(1)), body_fat_percentage: Number((27 + m * 0.6 - (i % 3) * 2).toFixed(1)),
        muscle_mass: Number((28 - m * 0.2).toFixed(1)), chest: 92 - m * 0.4, waist: Number((80 + m * 1.1).toFixed(1)), hips: 99 - m * 0.3, thighs: 56, arms: 30, neck: 34, calves: 36, notes: null, created_at: stamp(gap),
      });
    }
  }

  if (spec.photoGap !== null) {
    for (let p = 0; p < 3; p++) {
      const gap = spec.photoGap + p * 14;
      if (gap >= spec.startedDaysAgo) break;
      // Only Asha's sets have pictures (the fake signs them and draws a plain figure); her oldest lacks two angles.
      const shot = (angle: string, missing = false) => (i === ASHA && !missing ? `${id}/${isoDate(gap)}/${angle}_1.jpg` : null);
      progressPhotos.push({ id: uuid(6, i * 100 + p), user_id: id, date: isoDate(gap), front_url: shot('front'), back_url: shot('back', p === 2), side_left_url: shot('side_left', p === 2), side_right_url: shot('side_right'), created_at: stamp(gap) });
    }
  }

  if (spec.note) coachNotes.push({ client_id: id, note: spec.note, updated_at: stamp(5) });

  coachClientHistory.push({ id: uuid(7, i), coach_id: spec.coachId ?? COACH_ID, client_id: id, event_type: 'assigned', package_type: spec.pkg, package_duration: spec.months, reason: null, created_at: stamp(spec.startedDaysAgo) });

  const total = ({ elite: 36000, standard: 24000, beginner: 12000 } as const)[spec.pkg] * (spec.months >= 6 ? 1.7 : 1);
  const paid = i % 4 === 0 ? total / 2 : i % 5 === 0 ? 0 : total;
  clientPayments.push({ id: uuid(8, i), client_id: id, total_amount: total, payment_status: paid === total ? 'paid' : paid === 0 ? 'pending' : 'partial', notes: null, created_at: stamp(spec.startedDaysAgo), updated_at: stamp(spec.startedDaysAgo) });
  if (paid > 0) paymentTransactions.push({ id: uuid(9, i), client_payment_id: uuid(8, i), amount: paid, payment_date: isoDate(spec.startedDaysAgo), payment_method: i % 2 ? 'upi' : 'bank_transfer', notes: null, created_at: stamp(spec.startedDaysAgo) });
});

// ---------------------------------------------------------------------------------------------------------
// Asha's plans and training
// ---------------------------------------------------------------------------------------------------------

/** Text-only meal plan, as the app saves it today: five meals, 1,564 kcal in total. */
const MEAL_ROWS = [
  ['Breakfast', 'Wheat Bread (2 pcs), Egg Whites (6 pcs), Whole Eggs (1 pcs), Vegetables (100g)', 340, 36, 33, 8],
  ['Mid Morning Snack', 'Apple (1 pcs), Whey Protein (1 scoop)', 180, 23.4, 24.1, 2.1],
  ['Lunch', 'Rice (60g), Dal (30g), Low Fat Paneer (100g), Vegetables (100g)', 420, 38, 46, 9.4],
  ['Evening Snack', 'Low Fat Curd (200g), Almond (10 pcs)', 210, 10, 12.4, 13.2],
  ['Dinner', 'Wheat Flour (50g), Egg Whites (6 pcs), Whole Eggs (1 pcs), Vegetables (150g)', 414, 33.5, 41.2, 12.6],
] as const;
const mealPlans: Row[] = MEAL_ROWS.map(([meal, description, calories, protein, carbs, fats], n) => ({
  id: uuid(10, n + 1), user_id: ASHA_ID, day_of_week: 'Daily', meal_type: meal, description, calories, protein, carbs, fats,
  diet_type: 'Eggetarian', calories_target: 1600, created_at: stamp(30), updated_at: stamp(9),
}));
/** Priya's five meals as save_meal_plan stores them, published on 12 December. */
mealPlans.push(...toSaveMeals(ITEM_PLAN).map((meal, n): Row => ({
  id: uuid(10, 100 + n), user_id: PRIYA_ID, day_of_week: 'Daily', ...meal,
  diet_type: ITEM_PLAN.dietType, calories_target: ITEM_PLAN.targets.calories, created_at: stamp(7), updated_at: stamp(7),
})));

const exercise = (name: string, sets: string, reps: string, notes = '') => ({ name, sets, reps, videoLink: '', notes });
const workoutPlanDays = [
  ['Full body A', [exercise('Leg press', '3', '10-12'), exercise('Chest press machine', '3', '10-12'), exercise('Seated cable row', '3', '10-12'), exercise('Plank', '3', '30 sec')]],
  ['Full body B', [exercise('Goblet squat', '3', '10-12'), exercise('Lat pulldown', '3', '10-12'), exercise('Dumbbell shoulder press', '3', '10'), exercise('Glute bridge', '3', '12-15')]],
  ['Full body C', [exercise('Romanian deadlift', '3', '8-10'), exercise('Incline dumbbell press', '3', '10'), exercise('Chest supported row', '3', '10-12'), exercise('Cable crunch', '3', '12-15')]],
] as const;
const workoutPlans: Row[] = workoutPlanDays.map(([focus, exercises], n) => ({
  id: uuid(11, n + 1), user_id: ASHA_ID, level: 'Beginner', workout_type: 'GYM_WORKOUT', sub_category: '0_EXPERIENCE', days_per_week: 3,
  day_number: n + 1, focus, exercises: JSON.stringify(exercises.map((e, k) => ({ id: `ex-${n + 1}-${k + 1}`, ...e }))), created_at: stamp(30),
}));

const workoutLogs: Row[] = [1, 3, 5, 8, 10, 12, 15, 17, 19, 22].map((gap, n) => {
  const day = workoutPlanDays[n % 3];
  return {
    id: uuid(12, n + 1), user_id: ASHA_ID, date: isoDate(gap), title: `${day[0]}`, created_at: stamp(gap, '19:00:00'),
    content: JSON.stringify({
      version: 2, planDayNumber: (n % 3) + 1,
      exercises: day[1].map((e) => ({
        name: e.name, tracking: e.name === 'Plank' ? 'duration' : 'weight-reps',
        sets: [1, 2, 3].map((setNumber) => ({ setNumber, reps: e.name === 'Plank' ? '' : String(10 + (setNumber % 2)), weight: e.name === 'Plank' ? '' : String(20 + n + setNumber * 2.5), rpe: '7', duration: e.name === 'Plank' ? '30' : '', kind: 'work', completed: true })),
      })),
    }),
  };
});

/**
 * Asha's running plan: 8 weeks from Monday 7 December, a run on Tuesdays and Sundays. Today is the Saturday of week 2. Of the first
 * three runs one was done a day late and has a reply, one was missed, and one was done with pain and waits for a reply.
 */
const plannedRun = (n: number, day: number, type: string, over: Row): Row => ({ id: uuid(21, n), day, type, minutes: null, km: null, intensity: null, effort: null, note: null, ...over });
const EASY = { minutes: 25, intensity: 'Easy enough to talk', effort: 4, note: 'Flat route. Walk when you need to.' };
const runningWeeks: Row[] = [25, 25, 30, 30, 35, 25, 40, 40].map((minutes, i) => ({
  note: i === 1 ? 'Same as last week. Slow down before you skip a run.' : null,
  runs: [plannedRun(i * 2 + 1, 2, 'Zone 2', { ...EASY, minutes }), plannedRun(i * 2 + 2, 7, 'Long', { km: 5 + Math.floor(i / 2), effort: 5 })],
}));
export const RUN_ID = (week: number, n: 1 | 2) => uuid(21, (week - 1) * 2 + n);
export const RUNNING_PLAN: Row = {
  id: uuid(20, 1), user_id: ASHA_ID, created_by: COACH_ID, first_monday: '2026-12-07', weeks: runningWeeks, status: 'active', ended_on: null,
  revision: 1, created_at: stamp(14), updated_at: stamp(14),
};
const runLog = (n: number, week: number, over: Row): Row => ({
  id: uuid(22, n), user_id: ASHA_ID, plan_id: RUNNING_PLAN.id, run_id: RUN_ID(week, 1), week_number: week, planned: (runningWeeks[week - 1].runs as Row[])[0],
  average_heart_rate: null, pain: 'none', pain_where: null, notes: null, ...over,
});
/** The first without pain and with a reply, the second with pain and without one. */
export const RUN_LOGS: Row[] = [
  runLog(1, 1, { date: isoDate(10), distance_km: 3.5, duration_seconds: 1510, effort: 4, created_at: stamp(10, '07:10:00'), updated_at: stamp(10, '07:10:00') }),
  runLog(2, 2, { date: isoDate(4), distance_km: 4, duration_seconds: 1620, effort: 5, average_heart_rate: 148, pain: 'moderate', pain_where: 'Left shin', notes: 'Fine until the last kilometre, then the shin got sore.', created_at: stamp(4, '07:05:00'), updated_at: stamp(4, '07:05:00') }),
];
/** The coach's alert about a logged run, exactly as notify_coach_run (migration 22) writes it: its address has the planned run's id. */
export const runAlert = (log: Row): Row => ({
  id: `alert-${log.id}`, user_id: COACH_ID, kind: 'run_logged', title: 'Asha Rao logged a run', body: '', created_at: stamp(0), read_at: null,
  data: { client_id: log.user_id, run_log_id: log.id, url: `/clients/${log.user_id}/training?view=running&run=${log.run_id}` },
});
export const RUN_REPLIES: Row[] = [
  { run_log_id: RUN_LOGS[0].id, client_id: ASHA_ID, coach_id: COACH_ID, body: 'Good start. Keep this pace next week too.', created_at: stamp(9), updated_at: stamp(9) },
];

const onboardingQuestionnaire: Row[] = clientRows.map((row, n) => ({
  id: uuid(13, n + 1), user_id: row.id, answers: JSON.stringify({}), completed_sections: JSON.stringify([]), status: 'completed', created_at: row.created_at,
}));
// Asha's assessment answers: the client page header reads age, height, allergies and activity from these.
Object.assign(onboardingQuestionnaire[ASHA - 1], {
  answers: JSON.stringify({ q2: '29', q3: '162', q64: 'Allergic to peanuts and prawns', q69: 'Light Activity- Exercise moderately 1–3 times a week' }),
});

Object.assign(onboardingQuestionnaire.find((row) => row.user_id === PRIYA_ID)!, {
  answers: JSON.stringify({
    q2: '31', q3: '158', v2_usual_meals: 'Poha or eggs for breakfast, dal and rice at the office, roti and sabzi for dinner.',
    v2_eating_challenges: 'Office lunches and weekend dinners out.', v2_digestion: 'No',
  }),
});

// ---------------------------------------------------------------------------------------------------------
// Food list and meal templates
// ---------------------------------------------------------------------------------------------------------

/** [name, serving_size, serving_unit, protein, carbs, fats]; calories are always 4P + 4C + 9F. */
const FOODS: [string, number, string, number, number, number][] = [
  // The 26 foods the meal templates are written from.
  ['Chicken Breast (Raw)', 100, 'g', 31, 0, 1], ['Rice (Raw)', 100, 'g', 9, 78, 0], ['Low Fat Paneer', 100, 'g', 21, 4.5, 8], ['Full Fat Paneer', 100, 'g', 14, 3, 23],
  ['Soy Chunks', 100, 'g', 52, 33, 0.5], ['Egg Whites', 1, 'pcs', 3.6, 0.2, 0.1], ['Whole Eggs', 1, 'pcs', 6.3, 0.4, 4.8], ['Whey Protein', 1, 'scoop', 23, 2.6, 1.8],
  ['Oats', 100, 'g', 12.6, 67.6, 7.6], ['Banana', 100, 'g', 1.1, 22.8, 0.3], ['Almond', 1, 'pcs', 0.25, 0.26, 0.6], ['Cashew Nuts', 1, 'pcs', 0.36, 0.6, 0.9],
  ['Peanut Butter', 100, 'g', 26, 19, 51], ['Wheat Bread', 1, 'pcs', 2.25, 11.75, 0.55], ['Wheat Flour', 100, 'g', 9, 77, 0.8], ['Low Fat Milk', 100, 'ml', 3.3, 4.8, 3.1],
  ['Curd', 100, 'g', 3.8, 4.3, 3], ['Cheese', 1, 'slice', 4, 0.3, 5], ['Apple', 1, 'pcs', 0.4, 21.5, 0.3], ['Vegetables (Mixed)', 100, 'g', 1.5, 5, 0.2],
  ['Large Whole Egg', 1, 'pcs', 6, 0, 5], ['Prawns', 100, 'g', 17.6, 0, 0.7], ['White Fish', 110, 'g', 18.4, 0, 7.2], ['Soya Paneer (Tofu)', 100, 'g', 16.6, 7.2, 6.4],
  ['Dal', 100, 'g', 24, 56, 2], ['Brown Rice', 100, 'g', 6, 70, 2],
  // Twenty common Indian foods.
  ['Roti (Phulka)', 1, 'pcs', 3, 18, 1], ['Idli', 1, 'pcs', 2, 8, 0.4], ['Plain Dosa', 1, 'pcs', 3, 22, 4], ['Poha (Cooked)', 100, 'g', 2.6, 25, 3.8],
  ['Upma (Cooked)', 100, 'g', 3, 20, 4], ['Moong Dal (Cooked)', 100, 'g', 7, 20, 0.4], ['Toor Dal (Cooked)', 100, 'g', 6.8, 18, 0.7], ['Chana (Boiled)', 100, 'g', 9, 27, 3],
  ['Rajma (Cooked)', 100, 'g', 8.7, 22.8, 0.5], ['Paneer Bhurji', 100, 'g', 14, 4, 17], ['Egg Bhurji', 100, 'g', 11, 2, 12], ['Chicken Curry (Home Style)', 100, 'g', 14, 4, 8],
  ['Fish Curry', 100, 'g', 13, 3, 7], ['Sambar', 100, 'ml', 2.5, 7, 1.8], ['Khichdi', 100, 'g', 4, 18, 2.5], ['Sprouts (Moong)', 100, 'g', 7, 17, 0.7],
  ['Makhana (Roasted)', 100, 'g', 9.7, 77, 0.1], ['Buttermilk', 100, 'ml', 0.9, 1.5, 0.9], ['Coconut Water', 100, 'ml', 0.7, 3.7, 0.2], ['Papaya', 100, 'g', 0.5, 11, 0.3],
];

type Portion = { label: string; plural?: string; base_amount: number; grams?: number; step?: number };
const PORTIONS: Record<string, Portion[]> = {
  'Egg Whites': [{ label: 'egg white', plural: 'egg whites', base_amount: 1, step: 1 }],
  'Whole Eggs': [{ label: 'egg', plural: 'eggs', base_amount: 1, step: 1 }],
  'Wheat Bread': [{ label: 'slice', plural: 'slices', base_amount: 1, step: 1 }],
  'Almond': [{ label: 'almond', plural: 'almonds', base_amount: 1, step: 1 }],
  'Whey Protein': [{ label: 'scoop', base_amount: 1 }],
  'Apple': [{ label: 'medium', base_amount: 1 }],
  'Banana': [{ label: 'medium', base_amount: 118, grams: 118 }],
  'Low Fat Milk': [{ label: 'glass', base_amount: 200, grams: 200 }],
  'Curd': [{ label: 'katori', base_amount: 100, grams: 100 }],
  'Vegetables (Mixed)': [{ label: 'katori', base_amount: 100, grams: 100 }],
  'Roti (Phulka)': [{ label: 'roti', plural: 'rotis', base_amount: 1, step: 1 }],
  'Idli': [{ label: 'idli', plural: 'idlis', base_amount: 1, step: 1 }],
  'Plain Dosa': [{ label: 'dosa', plural: 'dosas', base_amount: 1, step: 1 }],
  'Dal': [{ label: 'katori', base_amount: 150, grams: 150 }],
  'Moong Dal (Cooked)': [{ label: 'katori', base_amount: 150, grams: 150 }],
  'Toor Dal (Cooked)': [{ label: 'katori', base_amount: 150, grams: 150 }],
};
const DIET_TAG_OF = (name: string): 'veg' | 'egg' | 'non_veg' | 'vegan' =>
  /egg/i.test(name) ? 'egg' : /chicken|prawn|fish/i.test(name) ? 'non_veg' : /soy|tofu/i.test(name) ? 'vegan' : 'veg';

/**
 * The foods of the design canvas plan (scripts/fixtures/meal-plan-asha.ts), as reviewed rows of the food list, each with the
 * name the old templates use for it. That name goes in as an alias, and the old row is left out, as the food review does.
 */
const REVIEWED: [Food, string | null][] = [
  [CANVAS.egg, 'Whole Eggs'], [CANVAS.bread, 'Wheat Bread'], [CANVAS.milk, 'Low Fat Milk'], [CANVAS.banana, 'Banana'], [CANVAS.almonds, 'Almond'],
  [CANVAS.rice, 'Rice (Raw)'], [CANVAS.dal, null], [CANVAS.curd, 'Curd'], [CANVAS.vegetables, 'Vegetables (Mixed)'], [CANVAS.whey, 'Whey Protein'],
  [CANVAS.apple, 'Apple'], [CANVAS.roti, 'Roti (Phulka)'], [CANVAS.eggWhite, 'Egg Whites'], [CANVAS.lowFatPaneer, 'Low Fat Paneer'],
  [CANVAS.fullFatPaneer, 'Full Fat Paneer'], [CANVAS.tofu, 'Soya Paneer (Tofu)'], [CANVAS.chicken, 'Chicken Breast (Raw)'], [CANVAS.peanutButter, 'Peanut Butter'],
];
/** Some of them come from the food import. */
const SOURCE_OF: Record<string, string> = {
  [CANVAS.rice.id]: 'usda-fdc:168877', [CANVAS.bread.id]: 'usda-fdc:2707598', [CANVAS.chicken.id]: 'usda-fdc:2646170', [CANVAS.dal.id]: 'indb:ASC122', [CANVAS.vegetables.id]: 'dawnage-recipe:mixed-vegetables',
};
const replaced = new Set(REVIEWED.map(([, old]) => old));
const reviewedRows: Row[] = REVIEWED.map(([food, old]) => ({
  ...food, aliases: old && old.toLowerCase() !== food.name.toLowerCase() ? [...food.aliases, old] : food.aliases, created_at: stamp(300), category: null, source: SOURCE_OF[food.id] ?? 'seed', hidden: false,
}));

export const FOOD_ITEMS: Row[] = [...reviewedRows, ...FOODS.map(([name, size, unit, protein, carbs, fats], n) => ({
  id: uuid(14, n + 1), name, serving_size: size, serving_unit: unit, calories: Math.round(4 * protein + 4 * carbs + 9 * fats), protein, carbs, fats, created_at: stamp(300),
  // Migration 18 columns: the template foods are verified and shared.
  verified: true, diet_tag: DIET_TAG_OF(name), aliases: [], category: null, portions: PORTIONS[name] ?? [], coach_id: null, source: 'seed', hidden: false,
})).filter((row) => !replaced.has(row.name))];

const CALORIE_LEVELS = [1200, 1400, 1600, 1800, 2000, 2200];
const DIET_TYPES = ['Vegetarian', 'Eggetarian', 'Non-Vegetarian'] as const;
const PROTEIN_SOURCE = { Vegetarian: 'Low Fat Paneer (100g)', Eggetarian: 'Egg Whites (6 pcs)', 'Non-Vegetarian': 'Chicken Breast (100g)' } as const;
const MEAL_SHARE = { breakfast: 0.24, mid_morning_snack: 0.12, lunch: 0.3, evening_snack: 0.12, dinner: 0.22 } as const;
const MEAL_TEXT = {
  breakfast: (diet: keyof typeof PROTEIN_SOURCE) => `Wheat Bread (2 pcs), ${PROTEIN_SOURCE[diet]}, Vegetables`,
  mid_morning_snack: () => 'Apple (1 pcs), Almond (10 pcs)',
  lunch: (diet: keyof typeof PROTEIN_SOURCE) => `Rice (60g), ${PROTEIN_SOURCE[diet]}, Vegetables`,
  evening_snack: () => 'Whey Protein (1 scoop), Banana (100g)',
  dinner: (diet: keyof typeof PROTEIN_SOURCE) => `Wheat Flour (50g), ${PROTEIN_SOURCE[diet]}, Vegetables`,
} as const;

export const MEAL_TEMPLATES: Row[] = CALORIE_LEVELS.flatMap((target, level) => DIET_TYPES.map((diet, d) => {
  const content = Object.fromEntries((Object.keys(MEAL_SHARE) as (keyof typeof MEAL_SHARE)[]).map((meal) => {
    const calories = Math.round(target * MEAL_SHARE[meal]);
    return [meal, { name: MEAL_TEXT[meal](diet), calories, protein: Number((calories * 0.3 / 4).toFixed(1)), carbs: Number((calories * 0.4 / 4).toFixed(1)), fats: Number((calories * 0.3 / 9).toFixed(1)) }];
  }));
  return { id: uuid(15, level * 10 + d + 1), name: `Option ${level + 1}: ~${target} Kcals`, calories_target: target, diet_type: diet, content: JSON.stringify(content), coach_id: null, created_at: stamp(300), updated_at: stamp(300) };
}));

/** Riya's own templates, so the coach "My templates" list is not empty. */
const COACH_MEAL_TEMPLATES: Row[] = ([['Riya lean 1400', 1400, 'Vegetarian'], ['Riya lean 1600', 1600, 'Eggetarian'], ['Riya high protein 1800', 1800, 'Non-Vegetarian']] as const).map(([name, target, diet], n) => ({
  ...(MEAL_TEMPLATES.find((t) => t.calories_target === target && t.diet_type === diet) as Row), id: uuid(15, 900 + n), name, coach_id: COACH_ID,
}));
MEAL_TEMPLATES.push(...COACH_MEAL_TEMPLATES);

const COACH_WORKOUT_TEMPLATES: Row[] = [['Riya full body', 'Beginner', 'GYM_WORKOUT', '0_EXPERIENCE', 3], ['Riya upper lower', 'Intermediate', 'GYM_WORKOUT', null, 4]].flatMap(([name, level, type, sub, days], t) =>
  Array.from({ length: days as number }, (_, d) => ({
    id: uuid(19, t * 10 + d + 1), coach_id: COACH_ID, template_name: name, level, workout_type: type, sub_category: sub, days_per_week: days, day_number: d + 1,
    focus: workoutPlanDays[d % 3][0], exercises: JSON.stringify(workoutPlanDays[d % 3][1].map((e, k) => ({ id: `t-${t}-${d}-${k}`, ...e }))), created_at: stamp(60),
  })));

// ---------------------------------------------------------------------------------------------------------
// Admin: money, alerts
// ---------------------------------------------------------------------------------------------------------

const coachCommissions: Row[] = [COACH_ID, ...OTHER_COACH_IDS].map((id, n) => ({ id: uuid(16, n + 1), coach_id: id, commission_percentage: [30, 25, 25][n], created_at: stamp(300), updated_at: stamp(300) }));
const coachPayouts: Row[] = [COACH_ID, ...OTHER_COACH_IDS].flatMap((id, n) => [[11, 2026, 'pending'], [10, 2026, 'paid']].map(([month, year, status], k) => ({
  id: uuid(17, n * 10 + k + 1), coach_id: id, payout_month: month, payout_year: year, gross_amount: 62000 - n * 9000, commission_percentage: [30, 25, 25][n],
  commission_amount: Math.round((62000 - n * 9000) * [30, 25, 25][n] / 100), status, payment_method: status === 'paid' ? 'bank_transfer' : null,
  payment_date: status === 'paid' ? isoDate(50) : null, notes: null, created_at: stamp(20), updated_at: stamp(20),
})));

/** As the database's triggers and daily job write them (sqlmigrationfiles/2026-11-29_16_notifications_and_jobs.sql). */
const alert = (n: number, kind: string, title: string, data: Row, created_at: string): Row =>
  ({ id: uuid(18, n), user_id: COACH_ID, kind, title, body: '', data: { ...data, url: '/coach/clients' }, created_at, read_at: null });
const idOf = (name: string) => clientId(RIYA_CLIENTS.findIndex((c) => c.name === name) + 1);
const notifications: Row[] = [
  alert(1, 'clients_silent', '3 clients haven\'t checked in for 3+ days', { client_ids: ['Vikram Shah', 'Karan Malhotra', 'Arjun Mehta'].map(idOf) }, stamp(0, '06:00:00')),
  alert(2, 'packages_ending', '1 client package ends within 7 days', { client_ids: [PRIYA_ID] }, stamp(0, '06:00:00')),
  alert(3, 'weekly_check_in', 'Asha Rao sent their weekly check-in', { client_id: ASHA_ID }, stamp(2, '19:40:00')),
];

/** What the dashboard reported about itself (sqlmigrationfiles/2026-12-27_23_app_problems.sql): two open ones and a fixed one. */
export const PROBLEMS: Row[] = [
  { id: uuid(19, 1), fingerprint: 'one', kind: 'page', page: '/clients/:id/nutrition', path: `/clients/${PRIYA_ID}/nutrition`, message: "TypeError: Cannot read properties of undefined (reading 'map')",
    detail: "TypeError: Cannot read properties of undefined (reading 'map')\n    at Meals (/assets/NutritionTab-Dk3sQ.js:4:12093)", version: '0a1b2c3', times: 4, people: [COACH_ID, OTHER_COACH_IDS[0]],
    first_at: '2026-12-17T05:10:00+00:00', last_at: '2026-12-19T04:30:00+00:00', fixed_at: null },
  { id: uuid(19, 2), fingerprint: 'two', kind: 'refused', page: '/coach/clients', path: '/coach/clients', message: '42501 new row violates row-level security policy for table "coach_notes"',
    detail: 'POST /rest/v1/coach_notes (403)', version: '0a1b2c3', times: 1, people: [OTHER_COACH_IDS[0]], first_at: '2026-12-18T18:20:00+00:00', last_at: '2026-12-18T18:20:00+00:00', fixed_at: null },
  { id: uuid(19, 3), fingerprint: 'three', kind: 'script', page: '/admin/payouts', path: '/admin/payouts', message: 'RangeError: Invalid time value',
    detail: 'RangeError: Invalid time value\n    at dueWords (/assets/admin-money-Q7x.js:1:2210)', version: '9f8e7d6', times: 12, people: [ADMIN_ID],
    first_at: '2026-12-05T06:00:00+00:00', last_at: '2026-12-07T04:45:00+00:00', fixed_at: '2026-12-08T09:00:00+00:00' },
];

// ---------------------------------------------------------------------------------------------------------
// Coach profiles (migration 25). Riya's says everything, Dev's about half, and Meera has none.
// ---------------------------------------------------------------------------------------------------------

export const coachPicture = (coachId: string, kind: 'photo' | 'small' | 'certificate', n: number) => `${coachId}/${kind}-${uuid(25, n)}.jpg`;
const profileRow = (coachId: string, extra: Row = {}): Row => ({
  coach_id: coachId, title: null, photo: null, photo_small: null, face_x: null, face_y: null, coaching_since: null, clients_coached: null, reply_hours: null,
  specialties: [], about: null, approach: [], achievements: [], languages: [], availability: null, whatsapp: null, with_dawnage_since: null,
  revision: 1, updated_by: coachId, created_at: stamp(30), updated_at: stamp(30), ...extra,
});
const certificateRow = (n: number, coachId: string, extra: Row): Row => ({
  id: uuid(26, n), coach_id: coachId, name: '', issuer: null, year: null, credential_id: null, picture: null, checked_at: null, checked_by: null,
  revision: 1, created_at: stamp(30), updated_at: stamp(30), ...extra,
});
export const RIYA_PROFILE: Row = profileRow(COACH_ID, {
  title: 'Strength & nutrition coach', photo: coachPicture(COACH_ID, 'photo', 1), photo_small: coachPicture(COACH_ID, 'small', 1), face_x: 0.5, face_y: 0.36,
  coaching_since: 2020, clients_coached: 140, reply_hours: 4, specialties: ['Fat loss', 'Strength', 'Women\u2019s training', 'Running base'],
  about: 'I help busy people get strong without living in the gym. We start with what you already eat and how much time you really have, and change one thing at a time.\n\nMost of my clients train three days a week. Nobody has to give up rice, and nobody has to train before six in the morning.',
  approach: ['One small change every week', 'Food you already cook at home', 'Every set counted, so you see yourself get stronger'],
  achievements: [{ year: 2025, text: 'Dawnage coach of the year' }, { year: 2023, text: 'State powerlifting meet, first in the 63 kg class' }, { year: null, text: 'Ran twelve half marathons' }],
  languages: ['English', 'Hindi', 'Malayalam'], availability: 'Mon\u2013Sat, 7 am \u2013 8 pm', whatsapp: '+919800000000', with_dawnage_since: '2025-03-01', revision: 3,
});
export const DEV_PROFILE: Row = profileRow(OTHER_COACH_IDS[0], { title: 'Running coach', about: 'From your first 5 km to your first marathon.', specialties: ['Running', 'Mobility'], coaching_since: 2023 });
export const RIYA_CERTIFICATES: Row[] = [
  certificateRow(1, COACH_ID, { name: 'Certified Personal Trainer', issuer: 'Example Council on Exercise', year: 2019, credential_id: 'T-000001', picture: coachPicture(COACH_ID, 'certificate', 1), checked_at: '2026-11-12T06:30:00+00:00', checked_by: ADMIN_ID }),
  certificateRow(2, COACH_ID, { name: 'Sports nutrition, level 1', issuer: 'Example Nutrition School', year: 2021, checked_at: '2026-11-12T06:40:00+00:00', checked_by: ADMIN_ID }),
  certificateRow(3, COACH_ID, { name: 'First aid and CPR', year: 2024, picture: coachPicture(COACH_ID, 'certificate', 3) }),
];
export const DEV_CERTIFICATES: Row[] = [certificateRow(4, OTHER_COACH_IDS[0], { name: 'Running coach, level 2' })];

export const TABLES: Record<string, Row[]> = {
  users: USERS,
  daily_check_ins: dailyCheckIns,
  weekly_check_ins: weeklyCheckIns,
  weekly_check_in_reviews: [],
  body_measurements: bodyMeasurements,
  weekly_progress_photos: progressPhotos,
  coach_notes: coachNotes,
  coach_client_history: coachClientHistory,
  meal_plans: mealPlans,
  meal_templates: MEAL_TEMPLATES,
  food_items: FOOD_ITEMS,
  workout_plans: workoutPlans,
  workout_logs: workoutLogs,
  running_plans: [RUNNING_PLAN],
  run_logs: RUN_LOGS,
  run_replies: RUN_REPLIES,
  meal_logs: [],
  meal_replies: [],
  workout_templates: COACH_WORKOUT_TEMPLATES,
  onboarding_questionnaire: onboardingQuestionnaire,
  client_payments: clientPayments,
  payment_transactions: paymentTransactions,
  coach_commissions: coachCommissions,
  coach_payouts: coachPayouts,
  notifications,
  app_problems: PROBLEMS,
  coach_profiles: [RIYA_PROFILE, DEV_PROFILE],
  coach_certificates: [...RIYA_CERTIFICATES, ...DEV_CERTIFICATES],
};

// ---------------------------------------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------------------------------------

const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

export function authUser(role: 'coach' | 'admin' | 'client') {
  const id = role === 'coach' ? COACH_ID : role === 'client' ? ASHA_ID : ADMIN_ID;
  const name = role === 'coach' ? 'Riya Menon' : role === 'client' ? 'Asha Rao' : 'Dawnage Admin';
  return {
    id, aud: 'authenticated', role: 'authenticated', email: emailOf(name), email_confirmed_at: '2026-01-01T00:00:00Z',
    app_metadata: { provider: 'email', providers: ['email'], role }, user_metadata: { role, full_name: name },
    created_at: '2026-01-01T00:00:00Z', identities: [],
  };
}

export function authSession(role: 'coach' | 'admin' | 'client') {
  const user = authUser(role);
  return {
    access_token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: user.id, exp: 2208988800, role: 'authenticated' })}.fictional`,
    token_type: 'bearer', expires_in: 3600, expires_at: 2208988800, refresh_token: 'fictional-refresh-token', user,
  };
}

/** Where a password reset email's link leads: the session in the address, as Supabase sends it. */
export function recoveryPath(role: 'coach' | 'admin' | 'client') {
  const { access_token, refresh_token, expires_at } = authSession(role);
  return `/reset-password#access_token=${access_token}&refresh_token=${refresh_token}&expires_in=3600&expires_at=${expires_at}&token_type=bearer&type=recovery`;
}

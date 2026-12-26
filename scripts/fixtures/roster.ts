/**
 * The eight clients of the "Coach · Clients" design, plus one with no records, as rows in the database's shape.
 * "Today" is Saturday 19 December 2026 (10:15 in Asia/Kolkata); the week runs Monday 14 to Sunday 20.
 */
import type { CheckInRow, ClientRow, DatedRow, RosterInput, WeeklyRow } from '../../client/src/lib/coach-roster';
import { COACH_ID } from '../dash-shots/fixtures';

/** As the users table has it: when their coach took them on is read from another one. */
type UserRow = Omit<ClientRow, 'taken_on'> & { role: 'client'; coach_id: string };
type NoteRow = { client_id: string; note: string; updated_at: string };
type ReviewRow = { weekly_check_in_id: string; client_id: string; reviewed_by: string; reviewed_at: string };

const uuid = (group: number, n: number) => `00000000-0000-4000-${String(group).padStart(4, '0')}-${String(n).padStart(12, '0')}`;
const stamp = (date: string, time = '15:00:00') => `${date}T${time}+05:30`;
/** "12-14" is 14 December 2026; a full date is left as it is. */
const day = (d: string) => (d.length === 5 ? `2026-${d}` : d);

type Spec = {
  name: string; pkg: 'elite' | 'standard' | 'beginner'; months: number; start: string; joined: string;
  goal?: string; days: number | null; assessment?: boolean; meal?: boolean; note?: string;
  /** Daily check-ins before this week; then this week's, each with its workout status. */
  older: string[]; week: [date: string, workout: string][]; weight: [from: number, to: number] | null;
  measured: string[]; photographed: string[];
  /** Weekly check-ins, newest first. */
  weekly: { date: string; time?: string; reviewed: boolean; joint?: string; missed?: string }[];
};

/** 20 November to 13 December, every day. */
const EVERY_DAY = Array.from({ length: 24 }, (_, i) => new Date(Date.UTC(2026, 10, 20 + i)).toISOString().slice(0, 10));
const D = 'done';
const R = 'rest_day';

const SPECS: Spec[] = [
  {
    name: 'Vikram Shah', pkg: 'standard', months: 6, start: '2026-08-21', joined: '2026-08-19', goal: 'Strength', days: 4,
    note: 'Travelling for work most weeks.', older: EVERY_DAY, week: [], weight: [84.5, 84.1],
    measured: ['12-10'], photographed: ['12-05'],
    weekly: [{ date: '12-07', reviewed: true, joint: 'Left knee, sharp on squats' }, { date: '11-30', reviewed: true }],
  },
  {
    name: 'Karan Malhotra', pkg: 'beginner', months: 6, start: '2026-09-18', joined: '2026-09-16', goal: 'Fat loss', days: 3,
    older: ['11-20', '11-24', '11-28', '12-02', '12-06', '12-10', '12-12'], week: [['12-14', D], ['12-15', R]], weight: [93.9, 92.3],
    measured: ['11-29'], photographed: [],
    weekly: [{ date: '12-11', reviewed: false, missed: '2' }, { date: '12-04', reviewed: true }],
  },
  {
    name: 'Rahul Iyer', pkg: 'standard', months: 3, start: '2026-11-08', joined: '2026-11-07', goal: 'Muscle gain', days: 4,
    note: 'Keep the plan simple for the first month.', older: EVERY_DAY,
    week: [['12-14', D], ['12-15', R], ['12-16', D], ['12-17', R]], weight: [67.6, 68.3],
    measured: ['12-01'], photographed: ['12-05'],
    weekly: [{ date: '12-14', reviewed: false, missed: '2 (travel)' }, { date: '12-07', reviewed: true }],
  },
  {
    name: 'Sana Qureshi', pkg: 'standard', months: 9, start: '2026-09-09', joined: '2026-09-07', goal: 'Muscle gain', days: 4,
    older: EVERY_DAY, week: [['12-14', D], ['12-15', D], ['12-16', 'cardio_day']], weight: [65.4, 66.0],
    measured: ['12-13'], photographed: ['12-06'],
    weekly: [{ date: '12-16', reviewed: false }, { date: '12-09', reviewed: true }],
  },
  {
    name: 'Asha Rao', pkg: 'elite', months: 9, start: '2026-09-20', joined: '2026-09-18', goal: 'Fat loss', days: 4, meal: true,
    note: 'Eggetarian. Prefers a light dinner.', older: EVERY_DAY,
    week: [['12-14', D], ['12-15', R], ['12-16', D], ['12-17', R], ['12-18', D], ['12-19', R]], weight: [64.2, 62.4],
    measured: ['12-13'], photographed: ['12-14'],
    weekly: [{ date: '12-17', time: '18:10:00', reviewed: false }, { date: '12-10', reviewed: true }],
  },
  {
    name: 'Neha Kapoor', pkg: 'beginner', months: 3, start: '2026-09-24', joined: '2026-09-22', goal: 'Fat loss', days: 3,
    older: EVERY_DAY, week: [['12-14', D], ['12-15', R], ['12-16', D], ['12-17', R], ['12-18', D]], weight: [72.6, 71.0],
    measured: ['12-05'], photographed: ['12-01'],
    weekly: [{ date: '12-13', reviewed: true }, { date: '12-06', reviewed: true }],
  },
  {
    name: 'Priya Nair', pkg: 'elite', months: 12, start: '2026-07-18', joined: '2026-07-16', goal: 'Recomposition', days: 4, meal: true,
    older: EVERY_DAY, week: [['12-14', D], ['12-15', D], ['12-16', R], ['12-17', D], ['12-18', R], ['12-19', D]], weight: [58.5, 58.2],
    measured: ['12-12'], photographed: ['12-12'],
    weekly: [{ date: '12-14', reviewed: true }, { date: '12-07', reviewed: true }],
  },
  {
    // Claimed on Wednesday: the assessment plan every claimed client gets, and no plan of their own yet.
    name: 'Arjun Mehta', pkg: 'standard', months: 3, start: '2026-12-16', joined: '2026-12-16', days: 5, assessment: true,
    older: [], week: [['12-17', R], ['12-18', R]], weight: [101.5, 101.5],
    measured: [], photographed: [], weekly: [],
  },
];

export const USERS: UserRow[] = [];
export const DAILY_CHECK_INS: (CheckInRow & { id: string; created_at: string })[] = [];
export const WEEKLY_CHECK_INS: (WeeklyRow & { week_start_date: string; overall_feeling: string })[] = [];
export const BODY_MEASUREMENTS: (DatedRow & { id: string; weight: number })[] = [];
export const PROGRESS_PHOTOS: (DatedRow & { id: string })[] = [];
export const COACH_NOTES: NoteRow[] = [];
export const WEEKLY_REVIEWS: ReviewRow[] = [];

const emailOf = (name: string) => `${name.toLowerCase().replace(/[^a-z]+/g, '.')}@example.invalid`;

SPECS.forEach((spec, index) => {
  const id = uuid(2, 101 + index);
  USERS.push({
    id, role: 'client', coach_id: COACH_ID, full_name: spec.name, email: emailOf(spec.name), avatar_url: null,
    phone_number: `+91980000${String(101 + index).padStart(4, '0')}`, created_at: stamp(spec.joined),
    package_type: spec.pkg, package_duration: spec.months, package_start_date: spec.start,
    profile_data: spec.goal ? { goal: spec.goal } : {},
    active_meal_plan: spec.meal ? JSON.stringify({ calories: 1600, dietType: 'Eggetarian' }) : null,
    active_workout_plan: JSON.stringify({
      level: 'Beginner', workoutType: spec.assessment ? 'ASSESSMENT' : 'GYM_WORKOUT',
      subCategory: spec.assessment ? '5_DAY_PLAN' : '0_EXPERIENCE', daysPerWeek: spec.days,
    }),
  });

  const daily: [string, string][] = [...spec.older.map((d, i): [string, string] => [d, i % 2 ? R : D]), ...spec.week];
  daily.forEach(([d, workout_status], i) => {
    const date = day(d);
    const [from, to] = spec.weight ?? [0, 0];
    // The newest client has been weighed once: one point is not a trend.
    const weighed = spec.weight && (!spec.assessment || i === 0);
    DAILY_CHECK_INS.push({
      id: uuid(3, (101 + index) * 1000 + i), user_id: id, date, workout_status, nutrition_score: i % 2 ? 8 : 7,
      morning_weight: weighed ? Number((from + ((to - from) * i) / Math.max(1, daily.length - 1)).toFixed(1)) : null,
      created_at: stamp(date),
    });
  });

  spec.weekly.forEach((w, i) => {
    const weeklyId = uuid(4, (101 + index) * 100 + i);
    const date = day(w.date);
    WEEKLY_CHECK_INS.push({
      id: weeklyId, user_id: id, created_at: stamp(date, w.time ?? '15:00:00'), week_start_date: date,
      overall_feeling: 'Good', training_progress: 'Yes',
      joint_pain: w.joint ?? 'No', missed_sessions: w.missed ?? 'No', recovery_issues: 'No',
    });
    if (w.reviewed) WEEKLY_REVIEWS.push({ weekly_check_in_id: weeklyId, client_id: id, reviewed_by: COACH_ID, reviewed_at: stamp(date, '16:00:00') });
  });

  spec.measured.forEach((d, i) => BODY_MEASUREMENTS.push({ id: uuid(5, (101 + index) * 100 + i), user_id: id, date: day(d), weight: spec.weight![1] }));
  spec.photographed.forEach((d, i) => PROGRESS_PHOTOS.push({ id: uuid(6, (101 + index) * 100 + i), user_id: id, date: day(d) }));
  if (spec.note) COACH_NOTES.push({ client_id: id, note: spec.note, updated_at: stamp('2026-12-14') });
});

/** No records at all, no package dates, no goal. Not one of the eight, so their counts stay the design's. */
export const EMPTY_CLIENT: UserRow = {
  id: uuid(2, 109), role: 'client', coach_id: COACH_ID, full_name: 'Zoya Ansari', email: emailOf('Zoya Ansari'),
  phone_number: null, avatar_url: null, created_at: stamp('2026-11-09'), package_type: null, package_duration: null,
  package_start_date: null, profile_data: {}, active_meal_plan: null, active_workout_plan: null,
};

/** The tables grouped by client, the way buildRosterEntry takes them. */
export function rosterInputs(today: Date, users: UserRow[] = USERS): RosterInput[] {
  const of = <T extends { user_id: string }>(rows: T[], id: string) => rows.filter((r) => r.user_id === id);
  return users.map((client) => ({
    client: { ...client, taken_on: null },
    checkIns: of(DAILY_CHECK_INS, client.id),
    weekly: of(WEEKLY_CHECK_INS, client.id),
    measurements: of(BODY_MEASUREMENTS, client.id),
    photos: of(PROGRESS_PHOTOS, client.id),
    workouts: [],
    reviewedIds: new Set(WEEKLY_REVIEWS.filter((r) => r.client_id === client.id).map((r) => r.weekly_check_in_id)),
    note: COACH_NOTES.find((n) => n.client_id === client.id)?.note ?? null,
    today,
  }));
}

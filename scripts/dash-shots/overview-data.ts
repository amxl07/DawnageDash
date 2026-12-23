/** Rows for the client Overview and Weekly feedback: what the design shows for Asha, and a client with nothing. */
import { ASHA_ID, isoDate, stamp, type Row } from './fixtures';

const change = (tables: Record<string, Row[]>, table: string, of: (row: Row) => boolean, with_: (row: Row, n: number) => Row) => {
  let n = 0;
  tables[table] = (tables[table] ?? []).map((row) => (of(row) ? { ...row, ...with_(row, n++) } : row));
};

export const latestWeekly = (tables: Record<string, Row[]>, id = ASHA_ID) =>
  tables.weekly_check_ins.filter((r) => r.user_id === id).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));

export function overviewDesign(tables: Record<string, Row[]>) {
  const latest = latestWeekly(tables)[0].id;
  change(tables, 'weekly_check_ins', (r) => r.id === latest, () => ({
    overall_feeling: 'Good', weekly_wins: 'Bench up 2.5 kg, squats felt strong.', nutrition_adherence: 'Mostly. One dinner out with friends.',
    stress_level: '4', joint_pain: 'None', missed_sessions: 'None',
  }));
  change(tables, 'users', (r) => r.id === ASHA_ID, () => ({
    active_meal_plan: JSON.stringify({ calories: 1600, dietType: 'Eggetarian', protein: 150 }),
    supplements_data: JSON.stringify([{ id: 's1', name: 'Creatine', serving: '5 g', timing: 'Morning' }]),
  }));
  change(tables, 'workout_plans', (r) => r.user_id === ASHA_ID, () => ({ created_at: stamp(3) }));
  change(tables, 'weekly_progress_photos', (r) => r.user_id === ASHA_ID, (r, n) => ({ front_url: `${ASHA_ID}/${r.date}/front_${n + 1}.jpg` }));
}

/** Asha as a client who has only just been added: no rows of any kind. */
export function nothingYet(tables: Record<string, Row[]>) {
  for (const table of ['daily_check_ins', 'weekly_check_ins', 'body_measurements', 'weekly_progress_photos', 'workout_plans', 'workout_logs', 'meal_plans', 'onboarding_questionnaire']) {
    tables[table] = (tables[table] ?? []).filter((r) => r.user_id !== ASHA_ID);
  }
  tables.coach_notes = tables.coach_notes.filter((r) => r.client_id !== ASHA_ID);
  change(tables, 'users', (r) => r.id === ASHA_ID, () => ({
    active_meal_plan: null, active_workout_plan: null, supplements_data: null, profile_data: {}, phone_number: null,
    package_start_date: isoDate(0), created_at: stamp(0, '08:00:00'),
  }));
}

/** Every check-in of hers marked, as if the coach had been through them. */
export function allReviewed(tables: Record<string, Row[]>) {
  tables.weekly_check_in_reviews = latestWeekly(tables).map((r) => ({ weekly_check_in_id: r.id, client_id: ASHA_ID, reviewed_at: stamp(0) }));
}

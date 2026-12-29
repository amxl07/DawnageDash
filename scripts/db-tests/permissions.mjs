// Permission regression suite: who can read and write what, checked as real Postgres roles with
// Supabase JWT claims. Builds throwaway fixture users and rows inside ONE transaction and ALWAYS
// rolls back, so it is safe against production. Needs DATABASE_URL (repo-root .env).
//   npm install --prefix scripts/db-tests
//   node scripts/db-tests/permissions.mjs                       # test the live rules
//   node scripts/db-tests/permissions.mjs --migration <file>    # dry-run a migration first (rolled back too)
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

try { process.loadEnvFile(path.resolve(import.meta.dirname, '../../.env')); } catch {}
const migrationArg = process.argv.indexOf('--migration');
const migration = migrationArg > 0 ? fs.readFileSync(process.argv[migrationArg + 1], 'utf8') : null;

const id = { A: randomUUID(), B: randomUUID(), U: randomUUID(), C1: randomUUID(), C2: randomUUID(), ADM: randomUUID() };
const roleOf = { A: 'client', B: 'client', U: 'client', C1: 'coach', C2: 'coach', ADM: 'admin' };
const row = Object.fromEntries(['dA', 'dB', 'wA', 'wB', 'lA', 'mA', 'pA', 'qA', 'wpA', 'mpA', 'gT', 'pT', 'gMT', 'hA', 'payA', 'nA', 'rpA', 'rlA', 'rlFree', 'ccC1', 'mlA', 'mlFree'].map((k) => [k, randomUUID()]));
const objA = `${id.A}/2001-01-01/front_1.jpg`;

async function fixtures(db) {
  for (const [key, uid] of Object.entries(id)) {
    await db.query(`insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
      values ($1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', $2, '{}', '{"provider":"email"}', now(), now())`,
    [uid, `perm-test-${key.toLowerCase()}-${uid.slice(0, 8)}@example.invalid`]);
  }
  await db.query(`update public.users set role = 'coach' where id = any($1)`, [[id.C1, id.C2]]);
  await db.query(`update public.users set role = 'admin' where id = $1`, [id.ADM]);
  await db.query(`update public.users set coach_id = $2, package_duration = 3 where id = $1`, [id.A, id.C1]);
  await db.query(`update public.users set coach_id = $2, package_start_date = '2001-01-01' where id = $1`, [id.B, id.C2]);
  const q = (sql, params) => db.query(sql, params);
  await q(`insert into public.daily_check_ins (id, user_id, date) values ($1, $2, '2001-01-01'), ($3, $4, '2001-01-01')`, [row.dA, id.A, row.dB, id.B]);
  await q(`insert into public.weekly_check_ins (id, user_id, week_start_date) values ($1, $2, '2001-01-01'), ($3, $4, '2001-01-01')`, [row.wA, id.A, row.wB, id.B]);
  await q(`insert into public.workout_logs (id, user_id, date, title) values ($1, $2, '2001-01-01', 'Fixture')`, [row.lA, id.A]);
  await q(`insert into public.body_measurements (id, user_id, date) values ($1, $2, '2001-01-01')`, [row.mA, id.A]);
  await q(`insert into public.weekly_progress_photos (id, user_id, date) values ($1, $2, '2001-01-01')`, [row.pA, id.A]);
  await q(`insert into public.onboarding_questionnaire (id, user_id) values ($1, $2)`, [row.qA, id.A]);
  await q(`insert into public.workout_plans (id, user_id, day_number) values ($1, $2, 1)`, [row.wpA, id.A]);
  await q(`insert into public.meal_plans (id, user_id, day_of_week, meal_type) values ($1, $2, 'Monday', 'Breakfast')`, [row.mpA, id.A]);
  await q(`insert into public.workout_templates (id, workout_type, days_per_week, day_number, coach_id) values ($1, 'FIXTURE', 1, 1, null), ($2, 'FIXTURE', 1, 1, $3)`, [row.gT, row.pT, id.C1]);
  await q(`insert into public.meal_templates (id, name, calories_target, diet_type, content) values ($1, 'Fixture', 1, 'FIXTURE', '[]')`, [row.gMT]);
  await q(`insert into public.coach_client_history (id, coach_id, client_id, event_type) values ($1, $2, $3, 'assigned')`, [row.hA, id.C1, id.A]);
  await q(`insert into public.client_payments (id, client_id, total_amount) values ($1, $2, 100)`, [row.payA, id.A]);
  await q(`insert into storage.objects (bucket_id, name, owner, owner_id) values ('progress_photos', $1, $2, $3)`, [objA, id.A, id.A]);
}

const tests = [];
// expect: true = allowed (rows visible/affected, statement succeeds), false = refused (0 rows or 42501).
const T = (who, name, sql, params, expect, tag = '') => tests.push({ who, name, sql, params, expect, tag });
const see = (who, table, key, expect, tag) => T(who, `${who} sees ${table}.${key}`, `select 1 from public.${table} where id = $1`, [row[key] ?? id[key]], expect, tag);
const upd = (who, table, key, set, expect, tag, params = []) =>
  T(who, `${who} updates ${table}.${key} (${set})`, `update public.${table} set ${set} where id = $1`, [row[key] ?? id[key], ...params], expect, tag);
const del = (who, table, key, expect, tag) => T(who, `${who} deletes ${table}.${key}`, `delete from public.${table} where id = $1`, [row[key] ?? id[key]], expect, tag);

// Migration 17: the per-set table is read-only to everyone (only its trigger writes it).
function workoutSetChecks() {
  see('A', 'workout_log_sets', 'sA', true); see('C1', 'workout_log_sets', 'sA', true); see('ADM', 'workout_log_sets', 'sA', true);
  see('B', 'workout_log_sets', 'sA', false); see('C2', 'workout_log_sets', 'sA', false); see('anon', 'workout_log_sets', 'sA', false);
  for (const who of ['A', 'C1', 'ADM']) {
    upd(who, 'workout_log_sets', 'sA', 'is_best_yet = true', false); del(who, 'workout_log_sets', 'sA', false);
  }
  T('A', 'A inserts a set row directly', `insert into public.workout_log_sets (log_id, user_id, log_date, exercise_name, exercise_key, exercise_order, set_number, set_kind, tracking, completed)
    values ($1, $2, '2001-01-01', 'X', 'x', 9, 1, 'work', 'weight-reps', true)`, [row.lA, id.A], false);
  T('A', 'A reads own session summary', `select 1 from public.workout_session_summary where id = $1`, [row.lA], true);
  T('B', 'B reads A session summary', `select 1 from public.workout_session_summary where id = $1`, [row.lA], false);
}

// Migration 22: a client's running plan (their coach and admins write it), their logged runs (they do) and the replies (their coach does).
const plannedRuns = [1, 3, 5].map((day) => ({ id: randomUUID(), day, type: 'Fixture', minutes: 25, km: null, intensity: null, effort: 4, note: null }));
const RUN_WEEKS = JSON.stringify([{ note: null, runs: plannedRuns }]);
const RUN_LOG = `insert into public.run_logs (id, user_id, plan_id, run_id, week_number, planned, date, distance_km, duration_seconds, effort)
  values ($1, $2, $3, $4, 1, $5, '2001-01-02', 4, 1620, 5)`;
async function runningFixtures(db) {
  await db.query(`insert into public.running_plans (id, user_id, created_by, first_monday, weeks) values ($1, $2, $3, '2001-01-01', $4)`, [row.rpA, id.A, id.C1, RUN_WEEKS]);
  for (const [n, key] of ['rlA', 'rlFree'].entries()) await db.query(RUN_LOG, [row[key], id.A, row.rpA, plannedRuns[n].id, JSON.stringify(plannedRuns[n])]);
  await db.query(`insert into public.run_replies (run_log_id, client_id, coach_id, body) values ($1, $2, $3, 'Fixture')`, [row.rlA, id.A, id.C1]);
}
function runningChecks() {
  const readers = { A: true, B: false, C1: true, C2: false, ADM: true, anon: false };
  for (const [who, reads] of Object.entries(readers)) {
    see(who, 'running_plans', 'rpA', reads); see(who, 'run_logs', 'rlA', reads);
    T(who, `${who} reads A's run reply`, 'select 1 from public.run_replies where run_log_id = $1', [row.rlA], reads);
    // A plan: their coach and admins. Nobody deletes one, and nobody deletes a logged run.
    const plans = who === 'C1' || who === 'ADM';
    upd(who, 'running_plans', 'rpA', `status = 'ended'`, plans); del(who, 'running_plans', 'rpA', false);
    T(who, `${who} inserts a running plan for A`, `insert into public.running_plans (user_id, first_monday, weeks, status) values ($1, '2001-01-01', $2, 'ended')`, [id.A, RUN_WEEKS], plans);
    T(who, `${who} publishes a running plan for A`, `select * from public.start_running_plan($1, '2001-01-01', $2, $3)`, [id.A, RUN_WEEKS, row.rpA], plans);
    // A logged run: the client.
    upd(who, 'run_logs', 'rlA', `notes = 'x'`, who === 'A'); del(who, 'run_logs', 'rlA', false);
    T(who, `${who} logs a run for A`, RUN_LOG, [randomUUID(), id.A, row.rpA, plannedRuns[2].id, JSON.stringify(plannedRuns[2])], who === 'A');
    // A reply: their coach, as themselves.
    T(who, `${who} replies to A's run`, `insert into public.run_replies (run_log_id, client_id, coach_id, body) values ($1, $2, $3, 'x')`, [row.rlFree, id.A, id[who] ?? id.C1], who === 'C1');
    T(who, `${who} edits the reply`, `update public.run_replies set body = 'x' where run_log_id = $1`, [row.rlA], who === 'C1');
    T(who, `${who} deletes the reply`, 'delete from public.run_replies where run_log_id = $1', [row.rlA], who === 'C1');
  }
  T('B', "B logs a run of their own for A's plan", RUN_LOG, [randomUUID(), id.B, row.rpA, plannedRuns[2].id, JSON.stringify(plannedRuns[2])], false);
  T('C1', 'C1 replies as C2', `insert into public.run_replies (run_log_id, client_id, coach_id, body) values ($1, $2, $3, 'x')`, [row.rlFree, id.A, id.C2], false);
  upd('A', 'run_logs', 'rlA', `planned = '{}'`, false, 'what was planned stays');
}

// Migration 25: a coach's profile and certificates (the coach and admins write them, the coach's own clients read them) and their pictures.
const media = Object.fromEntries(['photo', 'small', 'certificate', 'unnamed', 'next'].map((k) => [k, `${id.C1}/${k === 'unnamed' || k === 'next' ? 'certificate' : k}-${randomUUID()}.jpg`]));
async function profileFixtures(db) {
  await db.query(`insert into public.coach_profiles (coach_id, title, photo, photo_small, face_x, face_y) values ($1, 'Fixture', $2, $3, 0.5, 0.5)`, [id.C1, media.photo, media.small]);
  await db.query(`insert into public.coach_certificates (id, coach_id, name, picture) values ($1, $2, 'Fixture', $3)`, [row.ccC1, id.C1, media.certificate]);
  for (const name of [media.photo, media.small, media.certificate, media.unnamed]) await db.query(`insert into storage.objects (bucket_id, name, owner, owner_id) values ('coach_media', $1, $2, $3)`, [name, id.C1, id.C1]);
}
function profileChecks() {
  const readers = { A: true, B: false, U: false, C1: true, C2: false, ADM: true, anon: false };
  for (const [who, reads] of Object.entries(readers)) {
    const writes = who === 'C1' || who === 'ADM';
    T(who, `${who} reads C1's profile`, 'select 1 from public.coach_profiles where coach_id = $1', [id.C1], reads);
    see(who, 'coach_certificates', 'ccC1', reads);
    T(who, `${who} changes C1's profile`, `update public.coach_profiles set title = 'x' where coach_id = $1`, [id.C1], writes);
    T(who, `${who} deletes C1's profile`, 'delete from public.coach_profiles where coach_id = $1', [id.C1], false);
    upd(who, 'coach_certificates', 'ccC1', `name = 'x'`, writes); del(who, 'coach_certificates', 'ccC1', writes);
    T(who, `${who} adds a certificate for C1`, `insert into public.coach_certificates (coach_id, name) values ($1, 'x')`, [id.C1], writes);
    // The seal: admins, through the function only.
    upd(who, 'coach_certificates', 'ccC1', 'checked_at = now()', false);
    T(who, `${who} checks C1's certificate`, 'select * from public.check_certificate($1, true, 1)', [row.ccC1], who === 'ADM');
    // Pictures: a client's coach's, while the profile names them. Nobody deletes or renames one that is shown.
    T(who, `${who} sees C1's photo`, `select 1 from storage.objects where bucket_id = 'coach_media' and name = $1`, [media.photo], reads);
    T(who, `${who} sees a picture that nothing names`, `select 1 from storage.objects where bucket_id = 'coach_media' and name = $1`, [media.unnamed], writes);
    T(who, `${who} uploads a picture for C1`, `insert into storage.objects (bucket_id, name) values ('coach_media', $1)`, [media.next], writes);
    T(who, `${who} deletes the picture of the certificate`, `delete from storage.objects where bucket_id = 'coach_media' and name = $1`, [media.certificate], false);
    T(who, `${who} renames the picture of the certificate`, `update storage.objects set name = $2 where bucket_id = 'coach_media' and name = $1`, [media.certificate, media.next], false);
  }
  T('A', 'A makes a profile of their own', 'insert into public.coach_profiles (coach_id) values ($1)', [id.A], false);
  T('C2', 'C2 makes their own profile', 'insert into public.coach_profiles (coach_id) values ($1)', [id.C2], true);
  T('C1', 'C1 makes a profile for C2', 'insert into public.coach_profiles (coach_id) values ($1)', [id.C2], false);
}

// Migration 24: a client's logged meals (they write them), the replies (their coach does) and the photos (in the client's own folder).
const mealPhoto = Object.fromEntries(['A', 'next'].map((k, i) => [k, `${id.A}/2001-01-01/lunch_${i}.webp`]));
const MEAL_LOG = `insert into public.meal_logs (id, user_id, date, meal_type, status, planned, calories, photo)
  values ($1, $2, '2001-01-01', $3, 'as_planned', '{"description": "Fixture", "calories": 500, "protein": null, "carbs": null, "fats": null, "items": null, "day": {"meals": 5, "calories": null, "protein": null}}', 500, $4)`;
const MEAL_REPLY = 'insert into public.meal_replies (meal_log_id, client_id, coach_id, liked) values ($1, $2, $3, true)';
async function mealFixtures(db) {
  await db.query(MEAL_LOG, [row.mlA, id.A, 'Lunch', mealPhoto.A]);
  await db.query(MEAL_LOG, [row.mlFree, id.A, 'Dinner', null]);
  await db.query(MEAL_REPLY, [row.mlA, id.A, id.C1]);
  await db.query(`insert into storage.objects (bucket_id, name, owner, owner_id) values ('meal_photos', $1, $2, $3)`, [mealPhoto.A, id.A, id.A]);
}
function mealChecks() {
  const readers = { A: true, B: false, U: false, C1: true, C2: false, ADM: true, anon: false };
  const file = (sql) => `${sql} where bucket_id = 'meal_photos' and name = $1`;
  for (const [who, reads] of Object.entries(readers)) {
    // A meal: the client, and they can't take back one that is answered.
    see(who, 'meal_logs', 'mlA', reads); upd(who, 'meal_logs', 'mlA', `note = 'x'`, who === 'A');
    del(who, 'meal_logs', 'mlFree', who === 'A'); del(who, 'meal_logs', 'mlA', false);
    T(who, `${who} logs a meal for A`, `insert into public.meal_logs (id, user_id, date, meal_type, status) values ($1, $2, '2001-01-02', 'Lunch', 'skipped')`, [randomUUID(), id.A], who === 'A');
    T(who, `${who} asks for A's last meal`, `select 1 from public.recent_meals(array[$1]::uuid[], '2001-01-01')`, [id.A], reads);
    // A reply: their coach, as themselves.
    T(who, `${who} reads A's meal reply`, 'select 1 from public.meal_replies where meal_log_id = $1', [row.mlA], reads);
    T(who, `${who} likes A's meal`, MEAL_REPLY, [row.mlFree, id.A, id[who] ?? id.C1], who === 'C1');
    T(who, `${who} edits the meal reply`, `update public.meal_replies set body = 'x' where meal_log_id = $1`, [row.mlA], who === 'C1');
    T(who, `${who} deletes the meal reply`, 'delete from public.meal_replies where meal_log_id = $1', [row.mlA], who === 'C1');
    // A photo: nobody replaces one. What is due to be deleted is only for the server.
    T(who, `${who} sees A's meal photo`, file('select 1 from storage.objects'), [mealPhoto.A], reads);
    T(who, `${who} uploads a meal photo for A`, `insert into storage.objects (bucket_id, name) values ('meal_photos', $1)`, [mealPhoto.next], who === 'A');
    T(who, `${who} changes A's meal photo`, file('update storage.objects set updated_at = now()'), [mealPhoto.A], false);
    T(who, `${who} asks which meal photos are due`, 'select 1 from public.meal_photos_to_remove(1)', [], false);
  }
  T('C1', 'C1 likes a meal as C2', MEAL_REPLY, [row.mlFree, id.A, id.C2], false);
  upd('A', 'meal_logs', 'mlA', 'photo_removed_at = now()', false); upd('A', 'meal_logs', 'mlA', `date = '2001-01-03'`, false);
}

function matrix() {
  // users
  see('A', 'users', 'A', true); see('A', 'users', 'B', false); see('A', 'users', 'C1', false);
  see('C1', 'users', 'A', true); see('C1', 'users', 'B', false); see('C1', 'users', 'U', true);
  see('C2', 'users', 'A', false); see('ADM', 'users', 'B', true); see('anon', 'users', 'A', false);
  upd('A', 'users', 'A', `full_name = 'Renamed'`, true);
  upd('A', 'users', 'A', `profile_data = profile_data || '{"k":1}'`, true);
  upd('U', 'users', 'U', `package_start_date = '2001-02-01'`, true, 'app sets the start once, from empty');
  upd('A', 'users', 'A', `package_start_date = '2001-02-01'`, false, 'M2'); // already set by A's first check-in trigger
  upd('A', 'users', 'A', `role = 'admin'`, false);
  upd('A', 'users', 'A', `coach_id = $2`, false, 'M2', [id.C2]);
  upd('A', 'users', 'A', `package_duration = 12`, false, 'M2');
  upd('A', 'users', 'A', `training_note = 'self'`, false, 'M2');
  upd('A', 'users', 'A', `active_workout_plan = '{}'`, false, 'M2');
  upd('B', 'users', 'B', `package_start_date = '2001-06-01'`, false, 'M2');
  upd('A', 'users', 'B', `full_name = 'x'`, false);
  upd('C1', 'users', 'A', `training_note = 'from coach'`, true);
  upd('C1', 'users', 'A', `package_duration = 6`, true);
  upd('C1', 'users', 'B', `training_note = 'x'`, false);
  upd('C1', 'users', 'U', `coach_id = $2`, true, 'claim', [id.C1]);
  upd('C2', 'users', 'A', `coach_id = $2`, false, '', [id.C2]);
  upd('ADM', 'users', 'B', `training_note = 'admin'`, true);
  // Client-owned records: owner, their coach and admins read; nobody else.
  for (const [table, key, other] of [['daily_check_ins', 'dA', 'dB'], ['weekly_check_ins', 'wA', 'wB'], ['workout_logs', 'lA'], ['body_measurements', 'mA'], ['weekly_progress_photos', 'pA'], ['onboarding_questionnaire', 'qA']]) {
    see('A', table, key, true); see('B', table, key, false); see('C1', table, key, true); see('C2', table, key, false);
    see('ADM', table, key, true); see('anon', table, key, false);
    if (other) see('A', table, other, false);
    upd('B', table, key, 'id = id', false); del('B', table, key, false); upd('C2', table, key, 'id = id', false);
  }
  upd('A', 'daily_check_ins', 'dA', 'sleep_hours = 8', true); del('A', 'daily_check_ins', 'dA', true);
  upd('A', 'weekly_check_ins', 'wA', `feedback = 'x'`, true);
  upd('A', 'workout_logs', 'lA', `title = 'x'`, true); upd('C1', 'workout_logs', 'lA', `title = 'coach edit'`, true);
  upd('A', 'body_measurements', 'mA', 'waist = 80', true);
  upd('A', 'weekly_progress_photos', 'pA', 'front_url = null', true);
  upd('A', 'onboarding_questionnaire', 'qA', `status = 'completed'`, true);
  const ins = (who, name, sql, params, expect, tag) => T(who, `${who} inserts ${name}`, sql, params, expect, tag);
  ins('A', 'own check-in (runs the package-start trigger)', `insert into public.daily_check_ins (user_id, date) values ($1, '2001-01-02')`, [id.A], true);
  ins('A', 'check-in for B', `insert into public.daily_check_ins (user_id, date) values ($1, '2001-01-02')`, [id.B], false);
  ins('anon', 'check-in for A', `insert into public.daily_check_ins (user_id, date) values ($1, '2001-01-03')`, [id.A], false);
  ins('A', 'own weekly check-in', `insert into public.weekly_check_ins (user_id, week_start_date) values ($1, '2001-01-08')`, [id.A], true);
  ins('A', 'own workout log', `insert into public.workout_logs (user_id, date, title) values ($1, '2001-01-02', 'x')`, [id.A], true);
  ins('C1', 'workout log for A', `insert into public.workout_logs (user_id, date, title) values ($1, '2001-01-03', 'x')`, [id.A], true);
  ins('C2', 'workout log for A', `insert into public.workout_logs (user_id, date, title) values ($1, '2001-01-04', 'x')`, [id.A], false);
  ins('A', 'own measurement', `insert into public.body_measurements (user_id, date) values ($1, '2001-01-02')`, [id.A], true);
  ins('B', 'measurement for A', `insert into public.body_measurements (user_id, date) values ($1, '2001-01-03')`, [id.A], false);
  ins('A', 'own photo set', `insert into public.weekly_progress_photos (user_id, date) values ($1, '2001-01-02')`, [id.A], true);
  ins('B', 'photo set for A', `insert into public.weekly_progress_photos (user_id, date) values ($1, '2001-01-03')`, [id.A], false);
  // Plans: clients read their own; only their coach (or an admin) writes them.
  for (const [table, key, insertSql] of [
    ['workout_plans', 'wpA', `insert into public.workout_plans (user_id, day_number) values ($1, 2)`],
    ['meal_plans', 'mpA', `insert into public.meal_plans (user_id, day_of_week, meal_type) values ($1, 'Tuesday', 'Lunch')`],
  ]) {
    see('A', table, key, true); see('B', table, key, false); see('C1', table, key, true); see('C2', table, key, false);
    see('ADM', table, key, true); see('anon', table, key, false);
    ins('A', `own ${table} row`, insertSql, [id.A], false, 'M1');
    upd('A', table, key, 'id = id', false, 'M1'); del('A', table, key, false, 'M1');
    ins('C1', `${table} row for A`, insertSql, [id.A], true);
    upd('C1', table, key, 'id = id', true); upd('C2', table, key, 'id = id', false);
    upd('ADM', table, key, 'id = id', true); del('C1', table, key, true);
  }
  // Templates
  see('A', 'workout_templates', 'gT', true); see('anon', 'workout_templates', 'gT', false, 'ANON');
  see('C1', 'workout_templates', 'pT', true); see('C2', 'workout_templates', 'pT', false); see('A', 'workout_templates', 'pT', false);
  see('ADM', 'workout_templates', 'pT', true);
  upd('A', 'workout_templates', 'gT', 'id = id', false); upd('C1', 'workout_templates', 'gT', 'id = id', false);
  upd('ADM', 'workout_templates', 'gT', 'id = id', true); upd('C1', 'workout_templates', 'pT', 'id = id', true);
  upd('C2', 'workout_templates', 'pT', 'id = id', false);
  see('A', 'meal_templates', 'gMT', true); see('anon', 'meal_templates', 'gMT', false, 'ANON');
  upd('A', 'meal_templates', 'gMT', 'id = id', false);
  // Coaching history and money
  see('C1', 'coach_client_history', 'hA', true); see('C2', 'coach_client_history', 'hA', false);
  see('A', 'coach_client_history', 'hA', false); see('ADM', 'coach_client_history', 'hA', true);
  T('C2', 'C2 forges history as C1', `insert into public.coach_client_history (coach_id, client_id, event_type) values ($1, $2, 'assigned')`, [id.C1, id.A], false);
  T('ADM', 'ADM writes down a claim for C1', `insert into public.coach_client_history (coach_id, client_id, event_type) values ($1, $2, 'assigned')`, [id.C1, id.A], true, 'M21');
  see('ADM', 'client_payments', 'payA', true); see('C1', 'client_payments', 'payA', false);
  see('A', 'client_payments', 'payA', false); see('anon', 'client_payments', 'payA', false);
  // Coach's private note (migration 13): the client's coach and admins only, never the client.
  for (const [who, expect] of [['A', false], ['B', false], ['C1', true], ['C2', false], ['ADM', true], ['anon', false]]) {
    T(who, `${who} reads A's coach note`, `select 1 from public.coach_notes where client_id = $1`, [id.A], expect, 'NOTE');
  }
  const writeNote = `insert into public.coach_notes (client_id, note) values ($1, 'x') on conflict (client_id) do update set note = excluded.note`;
  T('C1', "C1 writes A's note", writeNote, [id.A], true, 'NOTE');
  T('ADM', "ADM writes A's note", writeNote, [id.A], true, 'NOTE');
  T('A', 'A writes own coach note', writeNote, [id.A], false, 'NOTE');
  T('C2', "C2 writes A's note", writeNote, [id.A], false, 'NOTE');
  T('C1', "C1 writes B's note", writeNote, [id.B], false, 'NOTE');
  // Notifications (migration 16): recipients read and mark read; nobody writes them through the API.
  for (const [who, expect] of [['A', true], ['B', false], ['C1', false], ['ADM', false], ['anon', false]]) {
    T(who, `${who} reads A's notification`, `select 1 from public.notifications where id = $1`, [row.nA], expect, 'NOTIFY');
  }
  T('A', 'A marks own notification read', `update public.notifications set read_at = now() where id = $1`, [row.nA], true, 'NOTIFY');
  T('B', "B marks A's notification read", `update public.notifications set read_at = now() where id = $1`, [row.nA], false, 'NOTIFY');
  T('A', 'A rewrites own notification title', `update public.notifications set title = 'x' where id = $1`, [row.nA], false, 'NOTIFY');
  T('A', 'A creates a notification', `insert into public.notifications (user_id, kind, title) values ($1, 'x', 'x')`, [id.A], false, 'NOTIFY');
  T('A', 'A registers a push token', `select public.register_push_token('ExponentPushToken[perm-test]', 'ios', 'Asia/Kolkata')`, [], true, 'NOTIFY');
  T('anon', 'anon registers a push token', `select public.register_push_token('ExponentPushToken[perm-test]', 'ios', null)`, [], false, 'NOTIFY');
  T('A', 'A reads push tokens directly', `select 1 from public.push_tokens`, [], false, 'NOTIFY');
  T('A', 'A runs the push dispatcher', 'select public.dispatch_push()', [], false, 'NOTIFY');
  // Release policy: public read, no API writes
  T('anon', 'anon reads release policy', `select 1 from public.app_release_policy where platform = 'ios'`, [], true);
  T('A', 'A changes release policy', `update public.app_release_policy set min_build = 9 where platform = 'ios'`, [], false);
  // Private photo objects (migration 07)
  for (const [who, expect] of [['A', true], ['C1', true], ['ADM', true], ['B', false], ['C2', false], ['anon', false]]) {
    T(who, `${who} sees A's photo object`, `select 1 from storage.objects where bucket_id = 'progress_photos' and name = $1`, [objA], expect);
  }
  // Helper functions: signed-in only
  T('A', 'A calls get_my_coach', `select 1 from public.get_my_coach() where id = $1`, [id.C1], true);
  T('anon', 'anon calls is_admin()', 'select public.is_admin()', [], false, 'ANON');
  T('anon', 'anon calls is_coach_of()', 'select public.is_coach_of($1)', [id.A], false, 'ANON');
  T('anon', 'anon calls get_my_coach()', 'select * from public.get_my_coach()', [], false, 'ANON');
}

// Inline a parameter as a SQL literal. Only fixture UUIDs and fixed strings reach here.
const literal = (v) => `'${String(v).replaceAll("'", "''")}'`;
const inline = (sql, params) => sql.replace(/\$(\d+)/g, (_, i) => literal(params[Number(i) - 1]));

// All checks run server-side in ONE round trip, each in its own subtransaction that is always
// rolled back (the forced exception), so the migration's locks are held for seconds, not minutes.
function suiteSql() {
  const blocks = tests.map((test, i) => {
    const claims = test.who === 'anon'
      ? { role: 'anon' }
      : { sub: id[test.who], role: 'authenticated', aal: 'aal1', app_metadata: { role: roleOf[test.who] } };
    return `  begin
    perform set_config('role', ${literal(test.who === 'anon' ? 'anon' : 'authenticated')}, true);
    perform set_config('request.jwt.claims', ${literal(JSON.stringify(claims))}, true);
    execute ${literal(inline(test.sql, test.params))};
    get diagnostics n = row_count;
    raise exception using errcode = 'P0001', message = 'rows:' || n;
  exception when others then
    insert into pg_temp.perm_results values (${i}, sqlstate, sqlerrm);
  end;`;
  });
  // Fixture rows for tables a --migration may create; inserted as the owner after it runs.
  const prelude = `do $p$ begin
  if to_regclass('public.coach_notes') is not null then
    insert into public.coach_notes (client_id, note) values (${literal(id.A)}, 'fixture') on conflict (client_id) do nothing;
  end if;
  if to_regclass('public.notifications') is not null then
    insert into public.notifications (id, user_id, kind, title) values (${literal(row.nA)}, ${literal(id.A)}, 'fixture', 'Fixture');
  end if; end $p$;`;
  return `${prelude}
create temp table perm_results (i int, state text, msg text) on commit drop;
do $suite$
declare n bigint;
begin
${blocks.join('\n')}
end $suite$;
select i, state, msg from pg_temp.perm_results order by i;`;
}

function outcome(test, r) {
  if (!r) return { error: 'no result' };
  if (r.state === 'P0001' && r.msg.startsWith('rows:')) {
    // A function call always returns one row; executing at all means allowed.
    if (/^select (public\.(is_|register_|dispatch_)|\* from public\.get_my)/.test(test.sql)) return { allowed: true };
    return { allowed: Number(r.msg.slice(5)) > 0 };
  }
  if (r.state === '42501') return { allowed: false };
  return { error: `${r.state} ${r.msg.slice(0, 120)}` };
}

const db = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 15000 });
await db.connect();
let failed = 0;
try {
  // Never queue behind live traffic, and let the server abort us if this client stalls.
  await db.query(`set lock_timeout = '5s'; set statement_timeout = '60s'; set idle_in_transaction_session_timeout = '30s'`);
  await db.query('begin');
  await fixtures(db);
  const started = Date.now();
  if (migration) await db.query(migration);
  // Once migration 17 is live (or being dry-run), give A's log one set and check the per-set table too.
  const hasSets = (await db.query(`select to_regclass('public.workout_log_sets') is not null as ok`)).rows[0].ok;
  if (hasSets) {
    await db.query(`update public.workout_logs set content = $2 where id = $1`, [row.lA, '[{"exercise":"Row","sets":[{"setNumber":1,"reps":"8","weight":"40","rpe":""}]}]']);
    row.sA = (await db.query(`select id::text from public.workout_log_sets where log_id = $1 limit 1`, [row.lA])).rows[0].id;
  }
  // The same for migration 22: the running plans, the logged runs and the replies.
  const hasRuns = (await db.query(`select to_regclass('public.running_plans') is not null as ok`)).rows[0].ok;
  if (hasRuns) await runningFixtures(db);
  // And for migration 25: the coach's profile, certificates and pictures.
  const hasProfiles = (await db.query(`select to_regclass('public.coach_profiles') is not null as ok`)).rows[0].ok;
  if (hasProfiles) await profileFixtures(db);
  // And for migration 24: the logged meals, the replies and the photos.
  const hasMeals = (await db.query(`select to_regclass('public.meal_logs') is not null as ok`)).rows[0].ok;
  if (hasMeals) await mealFixtures(db);
  matrix();
  if (hasSets) workoutSetChecks();
  if (hasRuns) runningChecks();
  if (hasProfiles) profileChecks();
  if (hasMeals) mealChecks();
  const sql = suiteSql();
  const results = await db.query(sql);
  const rows = new Map(results.at(-1).rows.map((r) => [r.i, r]));
  console.log(`${migration ? 'migration + ' : ''}${tests.length} checks ran in ${Date.now() - started} ms inside one transaction`);
  tests.forEach((test, i) => {
    const result = outcome(test, rows.get(i));
    if (result.error || result.allowed !== test.expect) {
      failed++;
      console.log(`FAIL ${test.tag ? `[${test.tag}] ` : ''}${test.name}: expected ${test.expect ? 'allowed' : 'refused'}, got ${result.error ?? (result.allowed ? 'allowed' : 'refused')}`);
    }
  });
} finally {
  await db.query('rollback').catch(() => {});
  await db.end();
}
console.log(`\n${tests.length - failed}/${tests.length} permission checks passed; everything rolled back`);
process.exitCode = failed ? 1 : 0;

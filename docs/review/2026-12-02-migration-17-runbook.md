# Migration 17 (workout details): how to apply it

**Status:** written and tested on a throwaway local database (13 tests pass). **It is not applied to the live database.** Apply it only after you approve the pull request and confirm last night's backup ran.

## What it adds

- **Seven columns on `workout_logs`:** the plan day, start and finish time, session length (excluding pauses), session effort 1–10, completed sets and total volume in kg. They're filled from each workout's saved content, never typed in by hand.
- **A new table, `workout_log_sets`:** one row per logged set. It holds the exercise, warm-up or work, reps, weight, duration, the old RPE, the new effort chip (easy, good, hard, max), whether it was completed, and whether it was a **best yet**.
- **Two views for analysis:** `workout_session_summary` and `exercise_best_over_time`. Example queries are at the end of the migration file.

The workout content stays the single source of truth. The app, offline replays and the coach dashboard all keep writing it exactly as today. The database rebuilds the sets and the summary every time a workout is saved, edited or deleted. A workout saved twice never creates duplicate sets. Coaches can still edit app-logged workouts on the web.

**Who can see the sets:** clients see their own, coaches see their clients', admins see everything. Nobody can write the set table directly.

## Size and side effects

- On 2 December 2026: 953 workouts from 61 clients, which becomes about 16,100 set rows.
- The backfill rewrites each workout's content to itself once. Any open coach dashboard receives **one realtime update per workout** (953) and refreshes. Run it at a quiet time.
- Nothing existing is removed or renamed.

## Steps

1. **Confirm the backup.** Check that last night's backup finished, in the Supabase dashboard or the GitHub "backup" workflow.
2. **Dry run.** This applies the migration and checks every permission inside one transaction, then rolls everything back. It briefly locks `workout_logs`, so run it at a quiet time:
   ```
   node scripts/db-tests/permissions.mjs --migration sqlmigrationfiles/2026-12-02_17_workout_details.sql
   ```
   Expect every check to pass, including the new `workout_log_sets` checks.
3. **Apply.** Paste `sqlmigrationfiles/2026-12-02_17_workout_details.sql` into the Supabase SQL editor and run it, or ask me to apply it after you approve.
4. **Check the live rules:** `node scripts/db-tests/permissions.mjs`. Expect all checks to pass.
5. **Spot-check the data.** Run the example queries at the end of the migration file, then pick one client and compare a workout in the app with its `workout_log_sets` rows.

## Rolling back

Run `sqlmigrationfiles/rollback/2026-12-02_17_workout_details.rollback.sql`. It removes exactly what migration 17 added. No workout content is touched, so applying migration 17 again later rebuilds everything.

## How it was tested

`sh scripts/db-tests/with-local-pg.sh scripts/db-tests/workout-details.mjs` starts a throwaway local Postgres. It loads the live permission functions and `workout_logs` rules, applies the migration over a pre-existing log, and runs 13 checks:
- legacy and app formats;
- the app's completion rule;
- volume matching the app;
- no invented values;
- replays;
- junk values;
- best yet, including after edits, deletes and moves;
- read and write permissions through the table and the views;
- the backfill and the rollback.

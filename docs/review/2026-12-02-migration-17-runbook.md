# Migration 17 (workout details): how to apply it

**Status:** applied to the live database on 3 December 2026 (version `20261202224509`, 6.6 s). Before applying: a read-only logical backup of every `public` table and the schema definitions (kept locally, outside the repository, because the nightly backup workflow has no secrets yet and has been skipping), then the dry run (203/203). After: the live permission checks passed (203/203), and the backfill produced 16,115 set rows for 954 workouts, with matching completed-set totals and no `updated_at` changes.

## What it adds

- **Seven columns on `workout_logs`:** the plan day, start and finish time, session length (excluding pauses), session effort 1–10, completed sets and total volume in kg. They're filled from each workout's saved content, never typed in by hand.
- **A new table, `workout_log_sets`:** one row per logged set. It holds the exercise, warm-up or work, reps, weight, duration, the old RPE, the new effort chip (easy, good, hard, max), whether it was completed, and whether it was a **best yet**.
- **Two views for analysis:** `workout_session_summary` and `exercise_best_over_time`. Example queries are at the end of the migration file.

The workout content stays the single source of truth. The app, offline replays and the coach dashboard all keep writing it exactly as today. The database rebuilds the sets and the summary every time a workout is saved, edited or deleted. A workout saved twice never creates duplicate sets. Coaches can still edit app-logged workouts on the web.

**Who can see the sets:** clients see their own, coaches see their clients', admins see everything. Nobody can write the set table directly.

## Size and side effects

- On 2 December 2026: 953 workouts from 61 clients, which becomes about 16,100 set rows. The longest exercise name is 60 characters (names are kept to 200).
- **Workouts pause while it runs.** The migration locks `workout_logs` until it finishes, so app and web workout reads and saves wait for the backfill: about 6 seconds for 953 logs on a slow local machine. Run it at a quiet time. Nothing subscribes to realtime changes on `workout_logs`, so no screen refreshes 953 times.
- **Numbers follow one rule**, shared by the app and the database: up to 6 digits and 2 decimals, optionally negative. 15 live sets have weights outside it. Negative ones (for example `-32`, assisted pull-ups) are read as assistance: they compare for best yet (less assistance is better) but add nothing to volume. Typos such as `I0` stay in the workout as typed but don't count for best yet or volume.
- Saves for one client run one at a time inside these triggers, so best yet is never computed from a stale view and two saves can't deadlock.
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

`sh scripts/db-tests/with-local-pg.sh scripts/db-tests/workout-details.mjs` starts a throwaway local Postgres. It loads the live permission functions and `workout_logs` rules, applies the migration over a pre-existing log, and runs 16 checks:
- legacy and app formats;
- the app's completion rule;
- volume matching the app;
- no invented values;
- replays;
- junk values, very long names and unreadable or negative weights;
- two saves for one client at the same moment;
- best yet, including after edits, deletes and moves;
- read and write permissions through the table and the views;
- the backfill and the rollback.

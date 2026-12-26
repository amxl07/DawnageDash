-- Rollback for migration 20 (sqlmigrationfiles/2026-12-26_20_first_workout_starts_program.sql).
-- From then on only the first daily check-in sets a start date again. It changes no dates: those that a workout set stay, and are right.
-- Run in the Supabase SQL editor (one run = one transaction) or with `psql -1 -f`. No begin/commit on purpose (a dry run can roll it
-- back). Safe to run more than once.

set local lock_timeout = '5s';

drop trigger if exists workout_logs_start_program on public.workout_logs;
drop function if exists public.start_program_on_first_workout();

-- Migration 20: a client's program starts with their first daily check-in or their first saved workout, whichever is saved first
-- (the owner's decision of 26 December 2026).
--
-- Why. Only the first daily check-in set users.package_start_date. Someone who trained and never checked in had no start date, so
-- they were listed as if they had never started. Workouts come from the phone app (old versions too), its offline queue, the web app
-- and the coach dashboard, so the rule is here and not in the apps.
--
-- What it does. It adds one trigger on public.workout_logs. A new workout sets the start date of a client who has none, has a coach
-- and has a package:
--   * normally to the workout's own date, not the day it was saved: an offline workout can arrive days later;
--   * for a workout from before the current coach took them on, to the day before that coach's latest "assigned" row in
--     coach_client_history, so a package never loses weeks they didn't have with this coach. Without such a row the workout's own
--     date counts. That is so for clients whom an admin claimed for a coach: today the dashboard can't save the row for them;
--   * at most to tomorrow. Days are counted in UTC, and the extra day is for clients whose own day is ahead of it or behind it.
-- A start date that is there is never changed, and a workout is never refused because of this. Editing or deleting a workout changes
-- nothing. The trigger on daily_check_ins stays as it is.
-- It changes no rows itself. docs/review/start-dates.sql gives a date to those who trained before it, and has to run first.
--
-- The apps work without it and with it.
--
-- HOW TO APPLY: docs/review/2026-12-26-migration-20-runbook.md. One run = one transaction, in the Supabase SQL editor or with
-- `psql -1 -f`. Running it a second time is harmless. The file has no begin/commit on purpose, so a dry run can roll it back. It blocks
-- the saving of workouts for a moment (a second run also blocks reading them), and gives up after waiting 5 s for a lock.
-- Tested on a throwaway local Postgres only: scripts/db-tests/first-workout-start.mjs.
-- Rollback: sqlmigrationfiles/rollback/2026-12-26_20_first_workout_starts_program.rollback.sql.

set local lock_timeout = '5s';

create or replace function public.start_program_on_first_workout()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- greatest() leaves out a coach without an "assigned" row, so the workout's date counts as it is.
  update public.users u
  set package_start_date = least(
    greatest(new.date, (
      select (max(h.created_at) at time zone 'UTC')::date - 1
      from public.coach_client_history h
      where h.client_id = u.id and h.coach_id = u.coach_id and h.event_type = 'assigned')),
    (now() at time zone 'UTC')::date + 1)
  where u.id = new.user_id
    and u.package_start_date is null
    and u.role = 'client' and u.coach_id is not null and u.package_duration > 0;
  return null;
end;
$$;
comment on function public.start_program_on_first_workout() is
  'Sets package_start_date with a client''s first saved workout, when they have a coach and a package and no start date yet.';
-- A trigger function is not an API endpoint.
revoke execute on function public.start_program_on_first_workout() from public, anon, authenticated;

drop trigger if exists workout_logs_start_program on public.workout_logs;
create trigger workout_logs_start_program after insert on public.workout_logs
  for each row execute function public.start_program_on_first_workout();

-- Removes exactly what migration 17 added. workout_logs.content is untouched, so nothing is lost:
-- applying migration 17 again rebuilds every derived value from it.
drop view if exists public.exercise_best_over_time;
drop view if exists public.workout_session_summary;
drop trigger if exists workout_logs_sets_remove on public.workout_logs;
drop trigger if exists workout_logs_sets_sync on public.workout_logs;
drop trigger if exists workout_logs_derive on public.workout_logs;
drop function if exists public.workout_logs_sets_remove();
drop function if exists public.workout_logs_sets_sync();
drop function if exists public.recompute_best_yet(uuid, text[]);
drop function if exists public.workout_logs_derive();
drop function if exists public.workout_session_from_content(text);
drop function if exists public.workout_sets_from_content(text);
drop function if exists public.workout_timestamptz(text);
drop function if exists public.workout_blank(text);
drop function if exists public.workout_number(text);
drop table if exists public.workout_log_sets;
alter table public.workout_logs
  drop column if exists started_at,
  drop column if exists finished_at,
  drop column if exists duration_seconds,
  drop column if exists session_effort,
  drop column if exists completed_sets,
  drop column if exists total_volume_kg,
  drop column if exists plan_day_number;

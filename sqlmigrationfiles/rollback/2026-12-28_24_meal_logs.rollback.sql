-- Rollback for migration 24 (sqlmigrationfiles/2026-12-28_24_meal_logs.sql).
-- Roll back the dashboard that asks recent_meals first: its coach and admin pages show nothing without it. Run in the Supabase SQL editor
-- (one run = one transaction) or with `psql -1 -f`, with the default postgres role. No begin/commit on purpose (a dry run can roll it back).
-- Safe to run more than once.
--
-- It removes the two tables, their rules and their functions, the rules for the photos, and the nightly cleaning. The alerts that were
-- sent stay.
--
-- The bucket meal_photos and its files stay too: Supabase doesn't let SQL delete files. It is private and has no rule any more, so nobody
-- can open them. NOTHING DELETES THEM AFTER 60 DAYS FROM THEN ON, so if migration 24 isn't applied again soon, empty and delete the bucket
-- under Storage in the Supabase dashboard.
--
-- Nothing that people wrote is lost: when there is a logged meal, all of them and the replies are first copied into a private schema,
-- rollback_24, that the app and the API can't reach. Running it again keeps the latest copy of each row.
--
-- RESTORE (right after applying migration 24 again, before anybody logs a meal; run these lines as one query in the SQL editor):
--   alter table public.meal_logs disable trigger user;
--   alter table public.meal_replies disable trigger user;
--   insert into public.meal_logs (id, user_id, date, meal_type, status, planned, items, calories, protein, carbs, fats, photo, photo_removed_at, note, created_at, updated_at)
--     select id, user_id, date, meal_type, status, planned, items, calories, protein, carbs, fats, photo, photo_removed_at, note, created_at, updated_at
--     from rollback_24.meal_logs s where exists (select 1 from public.users u where u.id = s.user_id)
--     on conflict do nothing;
--   insert into public.meal_replies (meal_log_id, client_id, coach_id, liked, body, created_at, updated_at)
--     select meal_log_id, client_id, (select u.id from public.users u where u.id = s.coach_id), liked, body, created_at, updated_at
--     from rollback_24.meal_replies s where exists (select 1 from public.meal_logs l where l.id = s.meal_log_id)
--     on conflict (meal_log_id) do nothing;
--   alter table public.meal_logs enable trigger user;
--   alter table public.meal_replies enable trigger user;
-- (end of restore)
-- Then schedule the nightly cleaning again (step 6 of the runbook).
-- Once you are sure you won't need the copy: drop schema rollback_24 cascade; It also holds what a client logged who deletes their account
-- later, so don't keep it longer than you need it.

set local lock_timeout = '5s';

-- 1. Copy what was written.
do $stash$
begin
  if to_regclass('public.meal_logs') is null then return; end if;
  if not exists (select 1 from public.meal_logs) then return; end if;   -- a reply needs a meal
  create schema if not exists rollback_24;
  revoke all on schema rollback_24 from public, anon, authenticated;
  create table if not exists rollback_24.meal_logs as table public.meal_logs with no data;
  create table if not exists rollback_24.meal_replies as table public.meal_replies with no data;
  delete from rollback_24.meal_logs s using public.meal_logs l where l.id = s.id;
  delete from rollback_24.meal_replies s using public.meal_replies r where r.meal_log_id = s.meal_log_id;
  insert into rollback_24.meal_logs select * from public.meal_logs;
  insert into rollback_24.meal_replies select * from public.meal_replies;
  revoke all on all tables in schema rollback_24 from public, anon, authenticated;
end $stash$;

-- 2. Stop the nightly cleaning, if it was scheduled.
do $cleaning$
begin
  if to_regclass('cron.job') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'clean-meal-photos';
  end if;
end $cleaning$;

-- 3. Remove what migration 24 added. A table takes its rules and triggers with it.
drop policy if exists "Meal photos: owner, coach, admin read" on storage.objects;
drop policy if exists "Meal photos: owner uploads to own folder" on storage.objects;
drop policy if exists "Meal photos: owner deletes own files" on storage.objects;
drop function if exists public.meal_photos_to_remove(integer);
drop function if exists public.recent_meals(uuid[], date);
drop table if exists public.meal_replies, public.meal_logs;   -- together: a rule of each looks at the other
drop function if exists public.notify_client_meal_reply();
drop function if exists public.notify_coach_meal();
drop function if exists public.meal_replies_touch();
drop function if exists public.meal_logs_guard();
drop function if exists public.meal_planned_ok(jsonb);
drop function if exists public.meal_items_ok(jsonb);

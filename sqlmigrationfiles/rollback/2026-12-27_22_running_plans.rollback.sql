-- Rollback for migration 22 (sqlmigrationfiles/2026-12-27_22_running_plans.sql).
-- Roll back the dashboard that reads run_logs first: its coach and admin pages show nothing without that table. Run in the Supabase SQL
-- editor (one run = one transaction) or with `psql -1 -f`, with the default postgres role. No begin/commit on purpose (a dry run can roll
-- it back). Safe to run more than once.
--
-- It removes the three tables, their rules and their functions. The functions of migrations 16 and 20 stay, and so do the alerts that
-- were sent and the start dates that a first run set.
--
-- Nothing that people wrote is lost: when there is a plan, all plans, logged runs and replies are first copied into a private schema,
-- rollback_22, that the app and the API can't reach. Running it again keeps the latest copy of each row.
--
-- RESTORE (right after applying migration 22 again, before anybody makes a plan; run these lines as one query in the SQL editor):
--   alter table public.run_logs disable trigger user;
--   alter table public.run_replies disable trigger user;
--   insert into public.running_plans (id, user_id, created_by, first_monday, weeks, status, ended_on, revision, created_at, updated_at)
--     select id, user_id, (select u.id from public.users u where u.id = s.created_by), first_monday, weeks, status, ended_on, revision, created_at, updated_at
--     from rollback_22.running_plans s where exists (select 1 from public.users u where u.id = s.user_id)
--     on conflict (id) do nothing;
--   insert into public.run_logs (id, user_id, plan_id, run_id, week_number, planned, date, distance_km, duration_seconds, average_heart_rate,
--       effort, pain, pain_where, notes, created_at, updated_at)
--     select id, user_id, plan_id, run_id, week_number, planned, date, distance_km, duration_seconds, average_heart_rate,
--       effort, pain, pain_where, notes, created_at, updated_at
--     from rollback_22.run_logs s where exists (select 1 from public.running_plans p where p.id = s.plan_id)
--     on conflict (id) do nothing;
--   insert into public.run_replies (run_log_id, client_id, coach_id, body, created_at, updated_at)
--     select run_log_id, client_id, (select u.id from public.users u where u.id = s.coach_id), body, created_at, updated_at
--     from rollback_22.run_replies s where exists (select 1 from public.run_logs l where l.id = s.run_log_id)
--     on conflict (run_log_id) do nothing;
--   alter table public.run_logs enable trigger user;
--   alter table public.run_replies enable trigger user;
-- (end of restore)
-- Once you are sure you won't need the copy: drop schema rollback_22 cascade; It also holds what a client wrote who deletes their account
-- later, so don't keep it longer than you need it.

set local lock_timeout = '5s';

-- 1. Copy what was written.
do $stash$
begin
  if to_regclass('public.running_plans') is null then return; end if;
  if not exists (select 1 from public.running_plans) then return; end if;   -- a log needs a plan, and a reply needs a log
  create schema if not exists rollback_22;
  revoke all on schema rollback_22 from public, anon, authenticated;
  create table if not exists rollback_22.running_plans as table public.running_plans with no data;
  create table if not exists rollback_22.run_logs as table public.run_logs with no data;
  create table if not exists rollback_22.run_replies as table public.run_replies with no data;
  delete from rollback_22.running_plans s using public.running_plans p where p.id = s.id;
  delete from rollback_22.run_logs s using public.run_logs l where l.id = s.id;
  delete from rollback_22.run_replies s using public.run_replies r where r.run_log_id = s.run_log_id;
  insert into rollback_22.running_plans select * from public.running_plans;
  insert into rollback_22.run_logs select * from public.run_logs;
  insert into rollback_22.run_replies select * from public.run_replies;
  revoke all on all tables in schema rollback_22 from public, anon, authenticated;
end $stash$;

-- 2. Remove what migration 22 added. A table takes its rules, triggers and place in the realtime publication with it.
drop function if exists public.start_running_plan(uuid, date, jsonb, uuid);
drop table if exists public.run_replies;
drop table if exists public.run_logs;
drop table if exists public.running_plans;
drop function if exists public.notify_client_run_reply();
drop function if exists public.notify_coach_run();
drop function if exists public.run_touch();
drop function if exists public.running_plans_guard();
drop function if exists public.running_weeks_ok(jsonb);
drop function if exists public.running_run_ok(jsonb);

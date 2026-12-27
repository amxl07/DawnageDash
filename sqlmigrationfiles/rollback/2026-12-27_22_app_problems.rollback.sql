-- Rollback for migration 22 (sqlmigrationfiles/2026-12-27_22_app_problems.sql).
-- It deletes the reports and their alerts in the bell. The dashboard goes on working, without reports.
-- Run in the Supabase SQL editor (one run = one transaction) or with `psql -1 -f`. No begin/commit on purpose (a dry run can roll it
-- back). Safe to run more than once.

set local lock_timeout = '5s';

select cron.unschedule(jobid) from cron.job where jobname = 'app-problems-housekeeping';
drop function if exists public.report_problem(text, text, text, text, text, text);
drop table if exists public.app_problems;
delete from public.notifications where kind = 'problem';

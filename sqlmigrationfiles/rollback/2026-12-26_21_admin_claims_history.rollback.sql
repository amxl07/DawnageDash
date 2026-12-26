-- Rollback for migration 21 (sqlmigrationfiles/2026-12-26_21_admin_claims_history.sql).
-- From then on only the coach's own claims can be written down again. Rows that are there stay.
-- Run in the Supabase SQL editor (one run = one transaction) or with `psql -1 -f`. No begin/commit on purpose (a dry run can roll it
-- back). Safe to run more than once.

set local lock_timeout = '5s';

drop policy if exists "insert: as yourself, admin" on public.coach_client_history;
drop policy if exists "insert: as yourself" on public.coach_client_history;
create policy "insert: as yourself" on public.coach_client_history for insert to authenticated
  with check (coach_id = (select auth.uid()));

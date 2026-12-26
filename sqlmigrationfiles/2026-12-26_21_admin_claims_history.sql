-- Migration 21: an admin who claims a client for a coach, or takes one off a coach's list, can write that down
-- (the owner's OK of 26 December 2026).
--
-- Why. An admin can open the dashboard as a coach and claim clients there. The claim itself was saved, but its row in
-- coach_client_history was refused: the rule for new rows only let people write their own id as the coach. The dashboard didn't notice.
-- So the day of the claim is missing for those clients. Payouts and the coaches' retention read these rows, and migration 20 needs the
-- day so that an old workout can't start a package before the coach took the client on.
--
-- What it does. It replaces that one rule: a coach still writes only rows of their own, and an admin may write them for any coach.
-- Who reads the rows doesn't change, and still nobody can edit or delete them through the apps. It changes no rows. Older claims stay
-- without their day, because nobody saved it.
--
-- HOW TO APPLY: docs/review/2026-12-26-migration-21-runbook.md. It doesn't depend on migration 20, and the order of the two doesn't
-- matter. One run = one transaction, in the Supabase SQL editor or with `psql -1 -f`. Running it a second time is harmless. The file has
-- no begin/commit on purpose, so a dry run can roll it back.
-- Tested on a throwaway local Postgres only: scripts/db-tests/admin-claims.mjs.
-- Rollback: sqlmigrationfiles/rollback/2026-12-26_21_admin_claims_history.rollback.sql.

set local lock_timeout = '5s';

drop policy if exists "insert: as yourself" on public.coach_client_history;
drop policy if exists "insert: as yourself, admin" on public.coach_client_history;
create policy "insert: as yourself, admin" on public.coach_client_history for insert to authenticated
  with check (coach_id = (select auth.uid()) or (select public.is_admin()));

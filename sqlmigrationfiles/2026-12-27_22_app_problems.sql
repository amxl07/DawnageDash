-- Migration 22: the dashboard reports its own problems (the owner's OK of 27 December 2026).
--
-- Why. When a page broke for a coach, or the database refused something, nobody else found out.
--
-- What it does.
--   * A table app_problems, with one row for each different problem: where, what, how often, for whom, and when. Only admins read it, and
--     all they can change is "fixed".
--   * A function report_problem, the only way in. It works for coaches and admins; from anybody else it writes nothing. The same problem is
--     counted, so a page that fails in a loop can't fill the table. Different numbers in a message don't make it a different problem. It keeps
--     at most 500: after that a new one takes the place of the one that was fixed first.
--   * One alert for each admin in the bell when a problem is new, and one when it comes back after "Mark as fixed". They aren't sent to
--     phones (push_status 'skipped').
--   * A nightly job that deletes what last happened more than 90 days ago.
-- It changes nothing that is there: no other table, rule, row or job.
--
-- HOW TO APPLY: docs/review/2026-12-27-migration-22-runbook.md. It needs migrations 03 (is_coach) and 16 (notifications). One run = one
-- transaction, in the Supabase SQL editor or with `psql -1 -f`. Running it a second time is harmless. The file has no begin/commit on
-- purpose, so a dry run can roll it back.
-- Tested on a throwaway local Postgres only: scripts/db-tests/app-problems.mjs.
-- Rollback: sqlmigrationfiles/rollback/2026-12-27_22_app_problems.rollback.sql.

set local lock_timeout = '5s';

create table if not exists public.app_problems (
  id uuid primary key default gen_random_uuid(),
  fingerprint text not null unique,                 -- the same for the same problem; the function makes it
  kind text not null check (kind in ('page', 'script', 'refused')),
  page text not null,                               -- without anybody's id: /clients/:id/nutrition
  path text not null,                               -- as it was the last time
  message text not null,
  detail text,
  version text,
  times integer not null default 1,
  people uuid[] not null default '{}',              -- whom it happened to, the latest first
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  fixed_at timestamptz
);
alter table public.app_problems enable row level security;
revoke all on public.app_problems from public, anon, authenticated;
grant select, update (fixed_at) on public.app_problems to authenticated;
drop policy if exists "read: admin" on public.app_problems;
create policy "read: admin" on public.app_problems for select to authenticated using ((select public.is_admin()));
drop policy if exists "mark as fixed: admin" on public.app_problems;
create policy "mark as fixed: admin" on public.app_problems for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create or replace function public.report_problem(p_kind text, p_page text, p_path text, p_message text, p_detail text default null, p_version text default null)
 returns void language plpgsql security definer set search_path to ''
as $function$
declare
  v_page text := left(coalesce(p_page, ''), 200);
  v_message text := left(coalesce(nullif(btrim(p_message), ''), 'No message'), 500);
  v_key text;
  v_known boolean;
  v_was_fixed timestamptz;
  v_id uuid;
  v_new boolean;
  v_name text;
begin
  if not public.is_coach() then return; end if;     -- a coach or an admin
  if p_kind is null or p_kind not in ('page', 'script', 'refused') then
    raise exception 'Unknown kind of problem' using errcode = '22023';
  end if;
  v_key := md5(concat_ws(e'\n', p_kind, v_page, regexp_replace(v_message, '[0-9]+', '0', 'g')));

  -- Locked, so that of two reports at the same moment only one finds it marked as fixed.
  select true, p.fixed_at into v_known, v_was_fixed from public.app_problems p where p.fingerprint = v_key for update;
  if v_known is null and (select count(*) from public.app_problems) >= 500 then
    -- Full: what was fixed first makes room. If nothing is fixed, the new one is left out.
    delete from public.app_problems p where p.id = (select f.id from public.app_problems f where f.fixed_at is not null order by f.fixed_at limit 1);
    if not found then return; end if;
  end if;

  insert into public.app_problems as p (fingerprint, kind, page, path, message, detail, version, people)
  values (v_key, p_kind, v_page, left(coalesce(p_path, ''), 300), v_message, left(p_detail, 4000), left(p_version, 40), array[auth.uid()])
  on conflict (fingerprint) do update set
    path = excluded.path, message = excluded.message, detail = excluded.detail, version = excluded.version,
    times = p.times + 1, last_at = now(), fixed_at = null,
    people = (excluded.people || array_remove(p.people, auth.uid()))[1:50]
  returning p.id, p.xmax = 0 into v_id, v_new;      -- xmax is 0 for a row that was just added
  if not v_new and v_was_fixed is null then return; end if;

  select coalesce(nullif(u.full_name, ''), 'a coach') into v_name from public.users u where u.id = auth.uid();
  insert into public.notifications (user_id, kind, title, body, data, push_status)
  select u.id, 'problem', case when v_new then 'Something went wrong for ' else 'A fixed problem is back, for ' end || v_name,
         'Open Problems to see where.', jsonb_build_object('url', '/admin/problems', 'problem_id', v_id), 'skipped'
  from public.users u where u.role = 'admin';
end;
$function$;
revoke execute on function public.report_problem(text, text, text, text, text, text) from public, anon;
grant execute on function public.report_problem(text, text, text, text, text, text) to authenticated;

-- UTC, after the other nightly clean-up. A job with this name is replaced, not added again.
select cron.schedule('app-problems-housekeeping', '20 3 * * *',
  $job$delete from public.app_problems where last_at < now() - interval '90 days'$job$);

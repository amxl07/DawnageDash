-- Start dates for clients who train but never sent a daily check-in.
--
-- Until migration 20 only a daily check-in set a client's start date. Someone who logged workouts and never checked in has none, so
-- they are listed on "Claim clients" as if they never started. This gives them the day of their first workout.
--
-- From migration 20 on, a first workout sets the date itself, for a client with a coach and a package. So this file is only for those
-- who trained before it. Run it right before the migration: it is step 3 of docs/review/2026-12-26-migration-20-runbook.md. After the
-- migration, the next workout of someone without a date would start them on that day, and this file would find nothing to give them.
--
-- For a client with a coach it counts as the migration does: only workouts from the day before that coach took them on, so that a
-- package never loses weeks they didn't have with this coach. Who trained only before that isn't in it: they start with their next
-- workout or check-in. A workout dated ahead starts them tomorrow at the latest. Days are counted in UTC.
--
-- Run it in Supabase, SQL editor, one part at a time, after a backup. Running the whole file only looks: parts 2 and 3 are
-- comments until you copy them out.
--
-- What it changes for a client: their weeks are counted from that day, and their package may turn out to be over. Then
-- someone without a coach moves to "Completed clients", and a client with a coach stays on that coach's list.

-- ===== Part 1: look first (reads only; no names and no ids) =====
-- over_with_a_coach: current clients whose package part 2 would show as ended at once, for example because it was extended without a
-- new start date. over_without_a_coach: those who would move to "Completed clients". If the first is not 0, think before part 2.
select count(*) as clients,
       count(u.coach_id) as with_a_coach,
       count(*) filter (where package.is_over and u.coach_id is not null) as over_with_a_coach,
       count(*) filter (where package.is_over and u.coach_id is null) as over_without_a_coach,
       min(first_log.day) as oldest_day,
       max(first_log.day) as newest_day
from public.users u
cross join lateral (
  select min(least(l.date, (now() at time zone 'UTC')::date + 1)) as day
  from public.workout_logs l
  where l.user_id = u.id and l.date >= coalesce((
    select (max(h.created_at) at time zone 'UTC')::date - 1 from public.coach_client_history h
    where h.client_id = u.id and h.coach_id = u.coach_id and h.event_type = 'assigned'), l.date)
) first_log
cross join lateral (select (first_log.day + make_interval(months => u.package_duration))::date < current_date as is_over) package
where u.role = 'client' and u.package_duration > 0 and u.package_start_date is null and first_log.day is not null;

-- ===== Part 2: the fix. Copy the lines between the marks and run them. It ends with the number of clients changed. =====
/*
begin;
set local lock_timeout = '5s';

-- Who gets a date here, for part 3. The API can't reach this schema.
create schema if not exists rollback_start_dates;
revoke all on schema rollback_start_dates from public, anon, authenticated;
create table if not exists rollback_start_dates.filled (user_id uuid primary key, start_date date not null, filled_at timestamptz not null default now());

with first_logs as (
  select c.id, first_log.day
  from public.users c
  cross join lateral (
    select min(least(l.date, (now() at time zone 'UTC')::date + 1)) as day
    from public.workout_logs l
    where l.user_id = c.id and l.date >= coalesce((
      select (max(h.created_at) at time zone 'UTC')::date - 1 from public.coach_client_history h
      where h.client_id = c.id and h.coach_id = c.coach_id and h.event_type = 'assigned'), l.date)
  ) first_log
), changed as (
  update public.users u set package_start_date = first_logs.day
  from first_logs
  where first_logs.id = u.id and first_logs.day is not null and u.role = 'client' and u.package_duration > 0 and u.package_start_date is null
  returning u.id, u.package_start_date
), kept as (
  insert into rollback_start_dates.filled (user_id, start_date) select id, package_start_date from changed
  on conflict (user_id) do update set start_date = excluded.start_date, filled_at = now()
  returning 1
)
select set_config('start_dates.rows_changed', count(*)::text, false) from kept;
commit;
select current_setting('start_dates.rows_changed')::int as rows_changed;
*/

-- ===== Part 3: the way back. Copy the lines between the marks and run them. It ends with the number of clients put back. =====
-- A client whose start date has changed since part 2, for example because they started again, is left as they are.
/*
begin;
set local lock_timeout = '5s';
with put_back as (
  update public.users u set package_start_date = null
  from rollback_start_dates.filled f
  where f.user_id = u.id and u.package_start_date = f.start_date
  returning u.id
)
select set_config('start_dates.rows_put_back', count(*)::text, false) from put_back;
delete from rollback_start_dates.filled;
commit;
select current_setting('start_dates.rows_put_back')::int as rows_put_back;
*/
-- Once you are sure you won't need the way back: drop schema rollback_start_dates cascade;

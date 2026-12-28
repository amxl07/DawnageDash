-- Migration 22: running plans, logged runs and the coach's replies
-- (design: docs/superpowers/specs/2026-12-27-running-plan-design.md §6, approved by the owner on 27 December 2026).
--
-- Why. Some clients run as well as lift, and their coach keeps the runs in a spreadsheet. After this the plan, the client's log of each
-- run and the coach's reply are in Dawnage.
--
-- What it does. It only adds: no table, column or row that is there now changes.
--   1. running_run_ok(run) and running_weeks_ok(weeks): whether a planned run and a list of weeks have the shape both apps rely on. The
--      tables refuse anything else.
--   2. running_plans: one row per plan, its weeks as one JSON list, so that a lost connection can't leave half a plan. A client has at
--      most one active plan. Their coach and admins write it, and nobody deletes one.
--   3. run_logs: one row per logged run, written by the client. Its id is made on the phone, so sending it twice can't make two. It
--      keeps a copy of what was planned, which nobody can change afterwards, and a run can also be logged after it left the plan.
--   4. run_replies: the coach's words under a run, apart from the log, so that a client can't change a reply and a coach can't change a log.
--   5. start_running_plan(client, first Monday, weeks, the plan it replaces): ends the active plan and adds the new one, both or neither,
--      as the caller, and only if the active plan is the one the caller saw.
--   6. Rules for changing a plan: a run that has a log can't be changed, moved or removed (error 55000), and neither can an ended plan.
--      `revision` goes up with every change, so the dashboard can refuse to overwrite somebody else's.
--   7. Alerts: the coach hears of each logged run and of pain, the client of a new plan and of a reply. A first run starts the program,
--      as a first workout does (the function of migration 20).
--   8. run_logs is published for realtime, as workout_logs is: a run keeps someone a current client.
--
-- HOW TO APPLY: docs/review/2026-12-27-migration-22-running-plans-runbook.md, BEFORE the pull request with the dashboard is merged: its coach and
-- admin pages read run_logs from then on, and show nothing when one of their reads fails. One run = one transaction, in the Supabase SQL
-- editor or with `psql -1 -f`. Running it a second time is harmless. The file has no begin/commit on purpose, so a dry run can roll it
-- back. It gives up after waiting 5 s for a lock. It needs migrations 16 and 20.
-- Tested on a throwaway local Postgres only: scripts/db-tests/running-plans.mjs.
-- Rollback: sqlmigrationfiles/rollback/2026-12-27_22_running_plans.rollback.sql (it keeps a private copy of what was written).

set local lock_timeout = '5s';

-- 1. The shape of a run and of the weeks. False, never an error, for anything else: a step that casts comes after the one that says it
--    can. Every field is there, also when it is null; of minutes and km one has a value. Ids are written as Postgres writes them, in
--    small letters, so both apps can compare them as text.
create or replace function public.running_run_ok(run jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $function$
declare
  n numeric;
begin
  if run is null or jsonb_typeof(run) <> 'object' then return false; end if;
  -- The longest run there can be is shorter. This is about fields nobody knows.
  if char_length(run::text) > 5000 then return false; end if;
  if jsonb_typeof(run->'id') is distinct from 'string' or run->>'id' !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then return false; end if;
  -- day: 1 is Monday
  if jsonb_typeof(run->'day') is distinct from 'number' then return false; end if;
  n := (run->>'day')::numeric;
  if n not between 1 and 7 or n <> trunc(n) then return false; end if;
  if jsonb_typeof(run->'type') is distinct from 'string' or run->>'type' !~ '\S' or char_length(run->>'type') > 40 then return false; end if;
  -- how much: minutes or km, not both
  if coalesce(jsonb_typeof(run->'minutes'), 'null') not in ('null', 'number') or coalesce(jsonb_typeof(run->'km'), 'null') not in ('null', 'number') then return false; end if;
  if (run->>'minutes' is null) = (run->>'km' is null) then return false; end if;
  n := (run->>'minutes')::numeric;
  if n not between 1 and 600 or n <> trunc(n) then return false; end if;
  if (run->>'km')::numeric not between 0.1 and 100 then return false; end if;
  if coalesce(jsonb_typeof(run->'effort'), 'missing') not in ('null', 'number') then return false; end if;
  n := (run->>'effort')::numeric;
  if n not between 1 and 10 or n <> trunc(n) then return false; end if;
  if coalesce(jsonb_typeof(run->'intensity'), 'missing') not in ('null', 'string') or char_length(run->>'intensity') > 100 then return false; end if;
  if coalesce(jsonb_typeof(run->'note'), 'missing') not in ('null', 'string') or char_length(run->>'note') > 500 then return false; end if;
  return true;
end;
$function$;
comment on function public.running_run_ok(jsonb) is 'Whether a planned run has the shape both apps rely on, in a plan and in the copy that a logged run keeps.';

create or replace function public.running_weeks_ok(weeks jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $function$
declare
  week jsonb;
  run jsonb;
  ids text[] := '{}';
  days numeric[];
begin
  if weeks is null or jsonb_typeof(weeks) <> 'array' then return false; end if;
  if jsonb_array_length(weeks) not between 1 and 24 then return false; end if;
  for week in select value from jsonb_array_elements(weeks) loop
    if jsonb_typeof(week) <> 'object' then return false; end if;
    if coalesce(jsonb_typeof(week->'note'), 'missing') not in ('null', 'string') or char_length(week->>'note') > 500 then return false; end if;
    if jsonb_typeof(week->'runs') is distinct from 'array' then return false; end if;
    if jsonb_array_length(week->'runs') > 7 then return false; end if;
    days := '{}';
    for run in select value from jsonb_array_elements(week->'runs') loop
      if not public.running_run_ok(run) then return false; end if;
      -- an id once in the whole plan, a day once in its week
      if run->>'id' = any (ids) or (run->>'day')::numeric = any (days) then return false; end if;
      ids := ids || (run->>'id');
      days := days || (run->>'day')::numeric;
    end loop;
  end loop;
  return cardinality(ids) > 0;
end;
$function$;
comment on function public.running_weeks_ok(jsonb) is
  'Whether a running plan''s weeks have the shape both apps rely on. The same rules in words: planProblems in shared/running-plan.ts.';
-- Those who write a plan or log a run need them: the checks on the tables run as them.
revoke execute on function public.running_run_ok(jsonb), public.running_weeks_ok(jsonb) from public, anon;
grant execute on function public.running_run_ok(jsonb), public.running_weeks_ok(jsonb) to authenticated;

-- 2. The plans.
create table if not exists public.running_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  created_by uuid default auth.uid() references public.users (id) on delete set null,
  first_monday date not null check (isfinite(first_monday) and extract(isodow from first_monday) = 1),
  weeks jsonb not null check (public.running_weeks_ok(weeks)),
  status text not null default 'active' check (status in ('active', 'ended')),
  ended_on date,
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists running_plans_one_active on public.running_plans (user_id) where status = 'active';
create index if not exists running_plans_user_idx on public.running_plans (user_id);
comment on table public.running_plans is 'A client''s running plan, made by their coach. At most one is active.';
comment on column public.running_plans.weeks is
  'A list of weeks, {"note", "runs": [{"id", "day" (1 Monday to 7), "type", "minutes" or "km", "intensity", "effort", "note"}]}.';
comment on column public.running_plans.revision is 'Goes up with every change. An update that names the revision it read can''t overwrite a newer one.';

-- 3. The logged runs.
create table if not exists public.run_logs (
  id uuid primary key,                       -- made on the phone, so sending it twice can't make two
  user_id uuid not null references public.users (id) on delete cascade,
  plan_id uuid not null references public.running_plans (id) on delete cascade,
  run_id uuid not null,                      -- the planned run's id inside weeks
  week_number smallint not null check (week_number between 1 and 24),
  -- the run as the client saw it: whole, because nobody can mend it afterwards
  planned jsonb not null check (public.running_run_ok(planned) and planned->>'id' = run_id::text),
  date date not null check (isfinite(date)),
  distance_km numeric(5,2) not null check (distance_km between 0.1 and 100),
  duration_seconds integer not null check (duration_seconds between 60 and 36000),
  average_heart_rate smallint check (average_heart_rate between 40 and 230),
  effort smallint not null check (effort between 1 and 10),
  pain text not null default 'none' check (pain in ('none', 'mild', 'moderate', 'severe')),
  pain_where text check (char_length(pain_where) <= 200),
  notes text check (char_length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (plan_id, run_id)
);
create index if not exists run_logs_user_date_idx on public.run_logs (user_id, date);
comment on table public.run_logs is 'A run the client logged, one for each planned run. Only the client writes it.';
comment on column public.run_logs.planned is 'A copy of the planned run as the client saw it. It can''t be changed, so a later change to the plan can''t rewrite it.';

-- 4. The replies.
create table if not exists public.run_replies (
  run_log_id uuid primary key references public.run_logs (id) on delete cascade,
  client_id uuid not null references public.users (id) on delete cascade,
  coach_id uuid default auth.uid() references public.users (id) on delete set null,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists run_replies_client_idx on public.run_replies (client_id);
comment on table public.run_replies is 'The coach''s reply to a logged run. The client reads it, and only their coach writes it.';

-- 5. Who may do what.
alter table public.running_plans enable row level security;
alter table public.run_logs enable row level security;
alter table public.run_replies enable row level security;
revoke all on public.running_plans, public.run_logs, public.run_replies from anon, authenticated;
grant select, insert, update on public.running_plans to authenticated;
grant select, insert on public.run_logs to authenticated;
-- A correction changes what the client says about the run, never which run it was or what was planned.
grant update (date, distance_km, duration_seconds, average_heart_rate, effort, pain, pain_where, notes) on public.run_logs to authenticated;
grant select, insert, update, delete on public.run_replies to authenticated;

drop policy if exists "read: owner, coach, admin" on public.running_plans;
drop policy if exists "insert: coach, admin, as themselves" on public.running_plans;
drop policy if exists "update: coach, admin" on public.running_plans;
create policy "read: owner, coach, admin" on public.running_plans for select to authenticated
  using (user_id = (select auth.uid()) or public.is_coach_of(user_id) or (select public.is_admin()));
create policy "insert: coach, admin, as themselves" on public.running_plans for insert to authenticated
  with check ((public.is_coach_of(user_id) or (select public.is_admin())) and created_by = (select auth.uid()));
create policy "update: coach, admin" on public.running_plans for update to authenticated
  using (public.is_coach_of(user_id) or (select public.is_admin()))
  with check (public.is_coach_of(user_id) or (select public.is_admin()));

drop policy if exists "read: owner, coach, admin" on public.run_logs;
drop policy if exists "insert: owner, for their own plan" on public.run_logs;
drop policy if exists "update: owner" on public.run_logs;
create policy "read: owner, coach, admin" on public.run_logs for select to authenticated
  using (user_id = (select auth.uid()) or public.is_coach_of(user_id) or (select public.is_admin()));
create policy "insert: owner, for their own plan" on public.run_logs for insert to authenticated
  with check (user_id = (select auth.uid())
    and exists (select 1 from public.running_plans p where p.id = run_logs.plan_id and p.user_id = run_logs.user_id));
create policy "update: owner" on public.run_logs for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid())
    and exists (select 1 from public.running_plans p where p.id = run_logs.plan_id and p.user_id = run_logs.user_id));

drop policy if exists "read: owner, coach, admin" on public.run_replies;
drop policy if exists "insert: coach, as themselves" on public.run_replies;
drop policy if exists "update: coach, as themselves" on public.run_replies;
drop policy if exists "delete: coach" on public.run_replies;
create policy "read: owner, coach, admin" on public.run_replies for select to authenticated
  using (client_id = (select auth.uid()) or public.is_coach_of(client_id) or (select public.is_admin()));
create policy "insert: coach, as themselves" on public.run_replies for insert to authenticated
  with check (public.is_coach_of(client_id) and coach_id = (select auth.uid())
    and exists (select 1 from public.run_logs l where l.id = run_replies.run_log_id and l.user_id = run_replies.client_id));
-- A new coach may edit the reply of the one before them; it is theirs from then on.
create policy "update: coach, as themselves" on public.run_replies for update to authenticated
  using (public.is_coach_of(client_id))
  with check (public.is_coach_of(client_id) and coach_id = (select auth.uid())
    and exists (select 1 from public.run_logs l where l.id = run_replies.run_log_id and l.user_id = run_replies.client_id));
create policy "delete: coach" on public.run_replies for delete to authenticated
  using (public.is_coach_of(client_id));

-- 6. A new plan in place of the active one, both or neither. Runs as the caller: the policies above still decide. p_replaces is the
--    active plan the caller saw, null for none: a plan somebody else made meanwhile isn't ended unseen (error 55000), and neither is
--    the new one when it is sent again after its answer got lost.
create or replace function public.start_running_plan(p_client uuid, p_first_monday date, p_weeks jsonb, p_replaces uuid)
returns public.running_plans
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  made public.running_plans;
  replaced uuid;
begin
  -- coalesce: is_admin() is null for a caller with no role or no users row, and null must mean "refused".
  if p_client is null or not coalesce(public.is_coach_of(p_client) or public.is_admin(), false) then
    raise exception 'Only this client''s coach or an admin can make their running plan' using errcode = '42501';
  end if;
  update public.running_plans set status = 'ended' where user_id = p_client and status = 'active' returning id into replaced;
  if replaced is not null and replaced is distinct from p_replaces then
    raise exception 'Another running plan is active than the one this was to replace' using errcode = '55000';
  end if;
  insert into public.running_plans (user_id, first_monday, weeks) values (p_client, p_first_monday, p_weeks) returning * into made;
  return made;
exception
  -- Somebody else published at the same moment: running_plans_one_active.
  when unique_violation then
    raise exception 'Another running plan was just made' using errcode = '55000';
end;
$function$;
revoke execute on function public.start_running_plan(uuid, date, jsonb, uuid) from public, anon;
grant execute on function public.start_running_plan(uuid, date, jsonb, uuid) to authenticated;

-- 7. Rules for changing a plan.
create or replace function public.running_plans_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  new.revision := old.revision + 1;
  new.updated_at := now();
  new.user_id := old.user_id;
  new.created_at := old.created_at;
  -- It may always become null: deleting a coach's account does that to every plan they made, ended ones too.
  if new.created_by is not null then new.created_by := old.created_by; end if;

  if old.status = 'ended' then
    if (new.first_monday, new.weeks, new.status, new.ended_on) is distinct from (old.first_monday, old.weeks, old.status, old.ended_on) then
      raise exception 'This running plan has ended, so it can''t be changed' using errcode = '55000';
    end if;
    return new;
  end if;

  new.ended_on := case when new.status = 'ended' then (now() at time zone 'UTC')::date end;
  if new.first_monday is distinct from old.first_monday and exists (select 1 from public.run_logs l where l.plan_id = old.id) then
    raise exception 'A run of this plan is logged, so its first Monday can''t change' using errcode = '55000';
  end if;
  -- The table's own check refuses weeks of another shape, after this.
  if new.weeks is distinct from old.weeks and public.running_weeks_ok(new.weeks) then
    -- Each run of the plan as it was that has a log is there as it was, in the same week.
    if exists (
      select 1
      from jsonb_array_elements(old.weeks) with ordinality as was(week, number)
      cross join lateral jsonb_array_elements(was.week->'runs') as r(run)
      join public.run_logs l on l.plan_id = old.id and l.run_id = (r.run->>'id')::uuid
      where not exists (
        select 1 from jsonb_array_elements(new.weeks->(was.number - 1)::integer->'runs') as still(run) where still.run = r.run)
    ) then
      raise exception 'A logged run can''t be changed, moved or removed' using errcode = '55000';
    end if;
  end if;
  return new;
end;
$function$;
create or replace trigger running_plans_guard before update on public.running_plans
  for each row execute function public.running_plans_guard();

create or replace function public.run_touch()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  new.updated_at := now();
  return new;
end;
$function$;
create or replace trigger run_logs_touch before update on public.run_logs
  for each row execute function public.run_touch();
create or replace trigger run_replies_touch before update on public.run_replies
  for each row execute function public.run_touch();

-- 8. What follows from a run, a plan and a reply. An alert is only sent once: its key says what it is about.
create or replace function public.notify_coach_run()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if tg_op = 'UPDATE' and not (old.pain = 'none' and new.pain <> 'none') then return null; end if;
  insert into public.notifications (user_id, kind, title, data, dedupe_key)
  select u.coach_id, 'run_logged',
         coalesce(nullif(u.full_name, ''), 'A client') || case when new.pain = 'none' then ' logged a run' else ' reported pain on a run (' || new.pain || ')' end,
         jsonb_build_object('client_id', u.id, 'run_log_id', new.id, 'url', '/clients/' || u.id || '/training?view=running&run=' || new.run_id),
         case when tg_op = 'UPDATE' then 'run-pain:' else 'run:' end || new.id
  from public.users u where u.id = new.user_id and u.coach_id is not null
  on conflict (dedupe_key) do nothing;
  return null;
end;
$function$;
create or replace trigger notify_coach_run after insert or update on public.run_logs
  for each row execute function public.notify_coach_run();

create or replace function public.notify_client_run_reply()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  insert into public.notifications (user_id, kind, title, data, dedupe_key)
  values (new.client_id, 'run_reply', 'Your coach replied about your run',
          jsonb_build_object('url', '/plans', 'view', 'running', 'run_log_id', new.run_log_id), 'run-reply:' || new.run_log_id)
  on conflict (dedupe_key) do nothing;
  return null;
end;
$function$;
create or replace trigger notify_client_run_reply after insert on public.run_replies
  for each row execute function public.notify_client_run_reply();

create or replace trigger notify_client_plan_updated after insert or update on public.running_plans
  for each row when (new.status = 'active') execute function public.notify_client_plan_updated();
create or replace trigger run_logs_start_program after insert on public.run_logs
  for each row execute function public.start_program_on_first_workout();

-- A trigger function is not an API endpoint.
revoke execute on function public.running_plans_guard(), public.run_touch(), public.notify_coach_run(), public.notify_client_run_reply()
  from public, anon, authenticated;

-- 9. Realtime, once.
do $realtime$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'run_logs') then
    alter publication supabase_realtime add table public.run_logs;
  end if;
end $realtime$;

-- Checks after applying: docs/review/2026-12-27-migration-22-running-plans-runbook.md, step 4.

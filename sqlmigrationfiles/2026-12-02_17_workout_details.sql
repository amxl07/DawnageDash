-- Migration 17: workout details for analysis (owner decision 7, Figma redesign Phase 4a).
--
-- workout_logs.content stays the one source of truth, whoever writes it: the app, its offline replays and
-- the coach dashboard. Triggers derive everything else from it:
--   * summary columns on workout_logs (plan day, session timing and effort, completed sets, volume);
--   * one workout_log_sets row per logged set, rebuilt on every save (so a replayed save never duplicates);
--   * "best yet": a completed work set that beats every earlier completed work set of the same exercise by
--     that client (heavier, or the same weight for more reps; timed sets by duration), recomputed in date
--     order for the exercises a save, edit or delete touches. Needs at least one earlier session.
-- Nothing is pre-filled: session effort, per-set effort and timestamps stay null unless the app recorded them.
-- Nobody writes workout_log_sets directly. Clients read their own rows, coaches their clients', admins all.
--
-- APPLY ONLY after the owner approves the PR and the nightly backup has run
-- (docs/review/2026-12-02-migration-17-runbook.md). Run it at a quiet time: the ALTER TABLE holds an exclusive
-- lock on workout_logs until the migration commits, so app and web workout reads and saves wait for the backfill
-- (about 6 s for 953 logs on a slow local machine).
-- Rollback: sqlmigrationfiles/rollback/2026-12-02_17_workout_details.rollback.sql

-- 1. Summary columns, derived from content by the trigger below.
alter table public.workout_logs
  add column if not exists started_at timestamptz,
  add column if not exists finished_at timestamptz,
  add column if not exists duration_seconds integer check (duration_seconds between 0 and 86400),
  add column if not exists session_effort smallint check (session_effort between 1 and 10),
  add column if not exists completed_sets integer not null default 0,
  add column if not exists total_volume_kg numeric(12,2) not null default 0,
  add column if not exists plan_day_number integer;
comment on column public.workout_logs.duration_seconds is 'Running time of the session, excluding paused time. From content; null when not recorded.';
comment on column public.workout_logs.session_effort is 'How hard the session was, 1 to 10. From content; null when skipped.';
comment on column public.workout_logs.total_volume_kg is 'Sum of weight x reps over completed sets whose weight is zero or more (the shared number rule, as the app computes it).';

-- 2. One row per logged set.
create table if not exists public.workout_log_sets (
  id bigint generated always as identity primary key,
  log_id uuid not null references public.workout_logs (id) on delete cascade,
  user_id uuid not null,
  log_date date not null,
  exercise_name text not null,
  exercise_key text not null,
  exercise_order integer not null,
  set_number integer not null,
  set_kind text not null check (set_kind in ('warmup', 'work')),
  tracking text not null check (tracking in ('weight-reps', 'duration')),
  reps integer,
  weight_kg numeric(8,2),
  duration_seconds integer,
  rpe numeric(4,1),
  effort text check (effort in ('easy', 'good', 'hard', 'max')),
  completed boolean not null,
  completed_at timestamptz,
  best_score numeric,
  is_best_yet boolean not null default false,
  unique (log_id, exercise_order, set_number)
);
comment on table public.workout_log_sets is 'One row per set in workout_logs.content, rebuilt by trigger on every save. Read-only to everyone; analysis only.';
comment on column public.workout_log_sets.exercise_key is 'The exercise name with whitespace collapsed and trimmed, lowercased: the stable key (plan exercise ids are not always present). Names are kept to 200 characters.';
comment on column public.workout_log_sets.weight_kg is 'Negative for assisted exercises (the assistance), as clients log it. Null when blank or unreadable.';
comment on column public.workout_log_sets.best_score is 'What best yet compares: weight x 10^7 + reps (a blank weight counts as 0), or seconds for timed sets. Null when the set cannot take part: not completed, a warm-up, or a number that cannot be read.';
comment on column public.workout_log_sets.rpe is 'The old numeric RPE, kept for older logs.';
create index if not exists workout_log_sets_user_exercise on public.workout_log_sets (user_id, exercise_key, log_date);

-- 3. Pure helpers. Junk never fails a save: anything that isn't a clean value is null.
--    The number rule is shared with workoutNumber in mobile/src/lib/workout-content.ts: up to 6 digits and
--    2 decimals, optionally negative (assisted exercises log their assistance as a negative weight).
--    [0-9], not \d: \d can match other scripts' digits under an ICU locale, and the cast would then fail.
create or replace function public.workout_number(value text)
 returns numeric language sql immutable set search_path to ''
as $function$
  select case when value ~ '^[[:space:]]*-?[0-9]{1,6}(\.[0-9]{1,2})?[[:space:]]*$'
    then regexp_replace(value, '^[[:space:]]+|[[:space:]]+$', '', 'g')::numeric end;
$function$;

create or replace function public.workout_blank(value text)
 returns boolean language sql immutable set search_path to ''
as $function$
  select coalesce(value, '') ~ '^[[:space:]]*$';
$function$;

create or replace function public.workout_timestamptz(value text)
 returns timestamptz language plpgsql stable set search_path to ''
as $function$
begin
  if value is null or value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' then return null; end if;
  return value::timestamptz;
exception when others then
  return null;
end;
$function$;

-- 4. The sets in a content document, with the app's completion rule (mobile/src/lib/workout-content.ts):
--    version 2 counts only completed: true; legacy arrays also count a set with both reps and weight filled.
create or replace function public.workout_sets_from_content(content text)
 returns table (
   exercise_order integer, exercise_name text, exercise_key text, tracking text, set_number integer, set_kind text,
   reps integer, weight_kg numeric, duration_seconds integer, rpe numeric, effort text, completed boolean, completed_at timestamptz,
   best_score numeric
 )
 language plpgsql stable set search_path to ''
as $function$
declare
  doc jsonb;
  entries jsonb;
  is_v2 boolean := false;
  entry jsonb;
  item jsonb;
  sets jsonb;
  entry_index integer := 0;
  set_index integer;
  name text;
  mode text;
  n numeric;
begin
  if public.workout_blank(content) then return; end if;
  begin
    doc := content::jsonb;
  exception when others then
    return;
  end;
  if jsonb_typeof(doc) = 'array' then
    entries := doc;
  elsif jsonb_typeof(doc) = 'object' and doc->>'version' = '2' and jsonb_typeof(doc->'exercises') = 'array' then
    entries := doc->'exercises';
    is_v2 := true;
  else
    return;
  end if;

  for entry in select value from jsonb_array_elements(entries) loop
    entry_index := entry_index + 1;
    continue when jsonb_typeof(entry) is distinct from 'object' or jsonb_typeof(entry->'sets') is distinct from 'array';
    -- Collapse and trim whitespace, then keep 200 characters: an unbounded name would overflow the index.
    name := left(btrim(regexp_replace(coalesce(entry->>'name', entry->>'exercise', entry->>'Exercise', ''), '[[:space:]]+', ' ', 'g')), 200);
    if name = '' then name := 'Exercise ' || entry_index; end if;
    sets := entry->'sets';
    mode := case
      when entry->>'tracking' in ('duration', 'weight-reps') then entry->>'tracking'
      when exists (select 1 from jsonb_array_elements(sets) x where jsonb_typeof(x) = 'object' and x ? 'duration' and x->'duration' <> 'null'::jsonb)
        and not exists (select 1 from jsonb_array_elements(sets) x where jsonb_typeof(x) = 'object'
          and (not public.workout_blank(x->>'reps') or not public.workout_blank(x->>'weight')))
        then 'duration'
      else 'weight-reps' end;
    set_index := 0;
    for item in select value from jsonb_array_elements(sets) loop
      set_index := set_index + 1;
      if jsonb_typeof(item) is distinct from 'object' then item := '{}'::jsonb; end if;
      exercise_order := entry_index;
      exercise_name := name;
      exercise_key := lower(name);
      tracking := mode;
      set_number := set_index;
      set_kind := case when item->>'kind' = 'warmup' then 'warmup' else 'work' end;
      n := public.workout_number(item->>'reps');
      reps := case when n >= 0 and n = trunc(n) and n <= 10000 then n::integer end;
      weight_kg := public.workout_number(item->>'weight');
      n := public.workout_number(item->>'duration');
      duration_seconds := case when n >= 0 and n <= 86400 then round(n)::integer end;
      n := public.workout_number(item->>'rpe');
      rpe := case when n >= 0 and n <= 10 then round(n, 1) end;
      effort := case when item->>'effort' in ('easy', 'good', 'hard', 'max') then item->>'effort' end;
      -- coalesce: a set without a "completed" key compares as null, and null must mean "not completed".
      completed := coalesce(item->'completed' = 'true'::jsonb, false)
        or (not is_v2 and not public.workout_blank(item->>'reps') and not public.workout_blank(item->>'weight'));
      completed_at := public.workout_timestamptz(item->>'completedAt');
      -- Same rule as isBestYet (mobile/src/features/workout/bestYet.ts). Reps are at most 10000 and weights move in
      -- steps of 0.01, so weight x 10^7 + reps orders by weight first, then reps.
      best_score := case when completed and set_kind = 'work' then
        case when mode = 'duration' then duration_seconds::numeric
             when reps is not null and public.workout_blank(item->>'weight') then reps::numeric
             when reps is not null and weight_kg is not null then weight_kg * 10000000 + reps end
      end;
      return next;
    end loop;
  end loop;
end;
$function$;

-- 5. Session details in a content document (version 2 only; anything invalid is null).
create or replace function public.workout_session_from_content(content text)
 returns table (plan_day_number integer, started_at timestamptz, finished_at timestamptz, duration_seconds integer, session_effort smallint)
 language plpgsql stable set search_path to ''
as $function$
declare
  doc jsonb;
begin
  begin
    doc := content::jsonb;
  exception when others then
    doc := null;
  end;
  if doc is null or jsonb_typeof(doc) is distinct from 'object' or doc->>'version' is distinct from '2' then
    return query select null::integer, null::timestamptz, null::timestamptz, null::integer, null::smallint;
    return;
  end if;
  return query select
    case when jsonb_typeof(doc->'planDayNumber') = 'number' and doc->>'planDayNumber' ~ '^[1-9][0-9]{0,3}$' then (doc->>'planDayNumber')::integer end,
    public.workout_timestamptz(doc->>'startedAt'),
    public.workout_timestamptz(doc->>'finishedAt'),
    case when jsonb_typeof(doc->'durationSeconds') = 'number' and doc->>'durationSeconds' ~ '^[0-9]{1,5}$'
      and (doc->>'durationSeconds')::integer <= 86400 then (doc->>'durationSeconds')::integer end,
    case when jsonb_typeof(doc->'sessionEffort') = 'number' and doc->>'sessionEffort' ~ '^([1-9]|10)$' then (doc->>'sessionEffort')::smallint end;
end;
$function$;

-- 6. Summary columns always come from content, so a client can't write them directly.
create or replace function public.workout_logs_derive()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare
  session record;
begin
  select * into session from public.workout_session_from_content(new.content);
  new.plan_day_number := session.plan_day_number;
  new.started_at := session.started_at;
  new.finished_at := session.finished_at;
  new.duration_seconds := session.duration_seconds;
  new.session_effort := session.session_effort;
  select count(*) filter (where s.completed)::integer,
         least(coalesce(sum(s.weight_kg * s.reps) filter (where s.completed and s.weight_kg >= 0 and s.reps is not null), 0), 9999999999.99)
    into new.completed_sets, new.total_volume_kg
    from public.workout_sets_from_content(new.content) s;
  return new;
end;
$function$;

-- 7. Best yet for one client's exercises, in date order, from each set's best_score. A set is best yet when
--    it beats every earlier scored set (none earlier also counts) and an earlier session of the exercise exists.
create or replace function public.recompute_best_yet(p_user uuid, p_keys text[])
 returns void language sql security definer set search_path to ''
as $function$
  with ordered as (
    select s.id, s.exercise_key, s.tracking,
      s.best_score as score,
      row_number() over (partition by s.exercise_key, s.tracking order by l.date, l.created_at, l.id, s.exercise_order, s.set_number) as position,
      dense_rank() over (partition by s.exercise_key, s.tracking order by l.date, l.created_at, l.id) as session
    from public.workout_log_sets s
    join public.workout_logs l on l.id = s.log_id
    where s.user_id = p_user and s.exercise_key = any (p_keys)
  ), judged as (
    select o.id,
      o.score is not null and o.session > 1 and coalesce(o.score > max(o.score) over (
        partition by o.exercise_key, o.tracking order by o.position rows between unbounded preceding and 1 preceding), true) as best
    from ordered o
  )
  update public.workout_log_sets t set is_best_yet = j.best
  from judged j
  where t.id = j.id and t.is_best_yet is distinct from j.best;
$function$;

-- 8. Rebuild a log's sets after it is saved, then recompute best yet for every exercise it touched.
create or replace function public.workout_logs_sets_sync()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare
  old_keys text[] := '{}';
  new_keys text[];
begin
  -- One save per client at a time: each later statement then sees the other save's committed sets, so best yet
  -- never rests on a stale view, and two saves can't deadlock. Both owners, in order, when a log changes hands.
  perform pg_advisory_xact_lock(hashtextextended(owner::text, 17))
    from (select distinct x as owner from unnest(array[new.user_id, case when tg_op = 'UPDATE' then old.user_id end]) x
          where x is not null order by 1) owners;
  if tg_op = 'UPDATE' then
    select coalesce(array_agg(distinct s.exercise_key), '{}') into old_keys from public.workout_log_sets s where s.log_id = old.id;
    delete from public.workout_log_sets where log_id = old.id;
  end if;
  insert into public.workout_log_sets (log_id, user_id, log_date, exercise_name, exercise_key, exercise_order, set_number,
    set_kind, tracking, reps, weight_kg, duration_seconds, rpe, effort, completed, completed_at, best_score)
  select new.id, new.user_id, new.date, p.exercise_name, p.exercise_key, p.exercise_order, p.set_number,
    p.set_kind, p.tracking, p.reps, p.weight_kg, p.duration_seconds, p.rpe, p.effort, p.completed, p.completed_at, p.best_score
  from public.workout_sets_from_content(new.content) p;
  select coalesce(array_agg(distinct s.exercise_key), '{}') into new_keys from public.workout_log_sets s where s.log_id = new.id;
  if tg_op = 'UPDATE' and old.user_id is distinct from new.user_id then
    perform public.recompute_best_yet(old.user_id, old_keys);
  end if;
  perform public.recompute_best_yet(new.user_id, old_keys || new_keys);
  return null;
end;
$function$;

-- 9. Before a log is deleted: drop its sets and recompute best yet without them.
create or replace function public.workout_logs_sets_remove()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare
  keys text[];
begin
  perform pg_advisory_xact_lock(hashtextextended(old.user_id::text, 17));
  select coalesce(array_agg(distinct s.exercise_key), '{}') into keys from public.workout_log_sets s where s.log_id = old.id;
  delete from public.workout_log_sets where log_id = old.id;
  perform public.recompute_best_yet(old.user_id, keys);
  return old;
end;
$function$;

revoke execute on function public.workout_number(text) from public, anon, authenticated;
revoke execute on function public.workout_timestamptz(text) from public, anon, authenticated;
revoke execute on function public.workout_blank(text) from public, anon, authenticated;
revoke execute on function public.workout_sets_from_content(text) from public, anon, authenticated;
revoke execute on function public.workout_session_from_content(text) from public, anon, authenticated;
revoke execute on function public.workout_logs_derive() from public, anon, authenticated;
revoke execute on function public.recompute_best_yet(uuid, text[]) from public, anon, authenticated;
revoke execute on function public.workout_logs_sets_sync() from public, anon, authenticated;
revoke execute on function public.workout_logs_sets_remove() from public, anon, authenticated;

drop trigger if exists workout_logs_derive on public.workout_logs;
create trigger workout_logs_derive before insert or update on public.workout_logs
  for each row execute function public.workout_logs_derive();
drop trigger if exists workout_logs_sets_sync on public.workout_logs;
create trigger workout_logs_sets_sync after insert or update of content, date, user_id on public.workout_logs
  for each row execute function public.workout_logs_sets_sync();
drop trigger if exists workout_logs_sets_remove on public.workout_logs;
create trigger workout_logs_sets_remove before delete on public.workout_logs
  for each row execute function public.workout_logs_sets_remove();

-- 10. Analysis views. security_invoker: each reader sees only the rows their own policies allow.
create or replace view public.workout_session_summary with (security_invoker = on) as
  select id, user_id, date, title, plan_day_number, started_at, finished_at, duration_seconds, session_effort,
         completed_sets, total_volume_kg
  from public.workout_logs;
create or replace view public.exercise_best_over_time with (security_invoker = on) as
  select user_id, exercise_key, max(exercise_name) as exercise_name, log_date,
         max(weight_kg) filter (where completed and set_kind = 'work' and tracking = 'weight-reps') as top_weight_kg,
         -- The reps done at the top weight, not the most reps at any weight.
         (array_agg(reps order by weight_kg desc nulls last, reps desc nulls last)
           filter (where completed and set_kind = 'work' and tracking = 'weight-reps'))[1] as top_reps,
         max(duration_seconds) filter (where completed and set_kind = 'work' and tracking = 'duration') as top_duration_seconds,
         bool_or(is_best_yet) as best_yet
  from public.workout_log_sets
  group by user_id, exercise_key, log_date;

-- 11. Who may read what. Nobody writes the set table; only the trigger functions do.
alter table public.workout_log_sets enable row level security;
revoke all on public.workout_log_sets from anon, authenticated;
grant select on public.workout_log_sets to authenticated;
drop policy if exists "read: owner, coach, admin" on public.workout_log_sets;
create policy "read: owner, coach, admin" on public.workout_log_sets
  for select to authenticated
  using ((user_id = (select auth.uid())) or public.is_coach_of(user_id) or (select public.is_admin()));
revoke all on public.workout_session_summary, public.exercise_best_over_time from anon, authenticated;
grant select on public.workout_session_summary, public.exercise_best_over_time to authenticated;

-- 12. Backfill: derive every existing log once through the same triggers.
update public.workout_logs set content = content;

-- 13. Example queries (run as an admin, or as postgres in the SQL editor):
--
-- Session effort per week, per client:
--   select user_id, date_trunc('week', date)::date as week, round(avg(session_effort), 1) as effort, count(*) as sessions
--   from public.workout_session_summary where session_effort is not null group by 1, 2 order by 1, 2;
--
-- Average session length (minutes), per client:
--   select user_id, round(avg(duration_seconds) / 60.0, 1) as minutes
--   from public.workout_session_summary where duration_seconds is not null group by 1;
--
-- Best lift per exercise over time, for one client:
--   select exercise_name, log_date, top_weight_kg, top_reps, best_yet
--   from public.exercise_best_over_time where user_id = '<client id>' order by exercise_key, log_date;
--
-- How often completed work sets are Hard or Max:
--   select user_id, round(100.0 * count(*) filter (where effort in ('hard', 'max')) / nullif(count(*) filter (where effort is not null), 0), 1) as hard_or_max_pct
--   from public.workout_log_sets where completed and set_kind = 'work' group by 1;

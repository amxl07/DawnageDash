-- Migration 18: meal items, food list fields, weekly reviews and save_meal_plan
-- (coach dashboard redesign, Plan A Task 7; spec docs/superpowers/specs/2026-12-19-coach-dashboard-redesign-design.md §12).
--
-- What it does. It only adds: no column is removed, and the phone app keeps reading what it reads today.
--   1. meal_plans.items (jsonb, null): the foods behind a meal, written by the new meal plan builder. The phone keeps
--      reading description and the totals, which the builder writes from the items. Older rows keep items null.
--   2. New food_items columns for a reviewed food list: verified, diet_tag, aliases, category, portions, coach_id (set
--      on a coach's own custom food), source, hidden. Existing foods get: not verified, no tag, no aliases or
--      portions, shared (coach_id null), shown.
--   3. food_items policies: everyone signed in reads the shared foods and their own; a coach adds, edits and deletes
--      their own custom foods, never marked verified; admins write every food.
--   4. weekly_check_in_reviews: which weekly check-ins have been reviewed. The client's coach and admins read and
--      write it; clients can't read it. mark_weekly_reviewed(client, up_to) marks every unreviewed check-in up to a time.
--   5. save_meal_plan(client, pointer, meals): replaces the client's whole meal plan (every meal_plans row of the
--      client, including orphan rows left by older plans) with five 'Daily' rows, and points users.active_meal_plan
--      at it, all or nothing. It runs as the caller, so today's row security still decides who may do it.
--   6. Data fix: meal_type 'Mid-Morning Snack' becomes 'Mid Morning Snack'.
--
-- HOW TO APPLY (the owner, after taking a backup):
--   * Run it at a quiet time: it briefly locks meal_plans, food_items, users and weekly_check_ins, and app and dashboard
--     reads and saves of those tables may wait until it finishes (seconds).
--   * Run in the Supabase SQL editor (one run = one transaction) or with `psql -1 -f`. In the editor, paste the whole
--     file and run it once, with the default postgres role (not impersonating a user). If anything fails, nothing is
--     changed. The editor may ask you to confirm a destructive operation because of the "drop policy" lines: that is
--     expected (each dropped policy is replaced in the same run).
--   * The file has no begin/commit on purpose, so the repo's dry run (node scripts/db-tests/permissions.mjs --migration
--     <file>) can still roll it back.
--   * It waits at most 5 s for each table lock; if it stops with "canceling statement due to lock timeout", nothing
--     changed: run it again a little later. Running it a second time is harmless.
--   * Pre-check (read only): select count(*) from public.users where coach_id is not null and role is distinct from 'client';
--     Anyone counted there has a coach but is not role 'client'. Their coach gets error 42501 from save_meal_plan (the
--     users policy only lets a coach update users whose role is 'client'); an admin can still save their plan.
--   * Then run the checks at the end of this file.
-- Tested on a throwaway local Postgres only: scripts/db-tests/meal-items.mjs.
-- Rollback: sqlmigrationfiles/rollback/2026-12-21_18_meal_items_and_reviews.rollback.sql (it keeps the data fix, and
-- keeps a copy of what was written since in a private rollback_18 schema).

set local lock_timeout = '5s';

-- 1. Meal items.
alter table public.meal_plans add column if not exists items jsonb;
comment on column public.meal_plans.items is
  'The foods behind this meal, written by the dashboard meal plan builder (a list of items, each with a copy of the food''s values). Null for a meal written as text. description and the totals are generated from it and are what the phone reads.';

-- 2. Food list fields. The new not-null columns have constant defaults, so existing rows are not rewritten.
--    No check on serving_size: existing rows are not reviewed yet, and a NOT VALID check still runs on every UPDATE,
--    so it would block hiding a bad food (the review SQL does exactly that). The dashboard's food checks flag it.
alter table public.food_items
  add column if not exists verified boolean not null default false,
  add column if not exists diet_tag text check (diet_tag in ('veg', 'egg', 'non_veg', 'vegan')),
  add column if not exists aliases text[] not null default '{}',
  add column if not exists category text,
  add column if not exists portions jsonb not null default '[]',
  add column if not exists coach_id uuid references public.users (id) on delete cascade,
  add column if not exists source text,
  add column if not exists hidden boolean not null default false;
create index if not exists food_items_coach_id_idx on public.food_items (coach_id);
comment on column public.food_items.verified is 'Checked by an admin. Only admins can set it.';
comment on column public.food_items.diet_tag is 'veg, egg, non_veg or vegan; null until reviewed.';
comment on column public.food_items.aliases is 'Other names the search matches.';
comment on column public.food_items.portions is 'Household units, for example [{"label":"katori","base_amount":150}].';
comment on column public.food_items.coach_id is 'Set on a coach''s own custom food (only that coach and admins see it). Null for the shared list. Deleting the coach deletes their custom foods; saved meal plans keep their own copy of the values.';
comment on column public.food_items.hidden is 'Left out of search (duplicates, bad rows). The row stays, so saved plans that used it still read.';

-- 3. Food list policies: replace "Signed-in users can read food items" (read only, everything).
--    is_coach() is true for coaches and admins, so a client can't add foods of their own. A coach's food that an admin
--    has verified can be edited by that coach only in an update that also sets verified = false.
alter table public.food_items enable row level security;  -- already on (migration 02); the grant below relies on it
grant select, insert, update, delete on public.food_items to authenticated;
drop policy if exists "Signed-in users can read food items" on public.food_items;
drop policy if exists "read: shared, own, admin" on public.food_items;
drop policy if exists "insert: own unverified (coach), admin" on public.food_items;
drop policy if exists "update: own unverified (coach), admin" on public.food_items;
drop policy if exists "delete: own (coach), admin" on public.food_items;
create policy "read: shared, own, admin" on public.food_items for select to authenticated
  using (coach_id is null or coach_id = (select auth.uid()) or (select public.is_admin()));
create policy "insert: own unverified (coach), admin" on public.food_items for insert to authenticated
  with check ((select public.is_admin())
    or (coach_id = (select auth.uid()) and verified = false and (select public.is_coach())));
create policy "update: own unverified (coach), admin" on public.food_items for update to authenticated
  using ((select public.is_admin()) or coach_id = (select auth.uid()))
  with check ((select public.is_admin())
    or (coach_id = (select auth.uid()) and verified = false and (select public.is_coach())));
create policy "delete: own (coach), admin" on public.food_items for delete to authenticated
  using ((select public.is_admin()) or coach_id = (select auth.uid()));

-- 4. Weekly check-in reviews. Rows are added and removed, never edited.
create table if not exists public.weekly_check_in_reviews (
  weekly_check_in_id uuid primary key references public.weekly_check_ins (id) on delete cascade,
  client_id uuid not null references public.users (id) on delete cascade,
  reviewed_by uuid not null default auth.uid(),
  reviewed_at timestamptz not null default now()
);
create index if not exists weekly_check_in_reviews_client_id_idx on public.weekly_check_in_reviews (client_id);
comment on table public.weekly_check_in_reviews is 'A weekly check-in the client''s coach (or an admin) has reviewed. Clients can''t read it.';
alter table public.weekly_check_in_reviews enable row level security;
revoke all on public.weekly_check_in_reviews from anon, authenticated;
grant select, insert, delete on public.weekly_check_in_reviews to authenticated;
drop policy if exists "read: coach, admin" on public.weekly_check_in_reviews;
drop policy if exists "insert: coach, admin, as themselves" on public.weekly_check_in_reviews;
drop policy if exists "delete: coach, admin" on public.weekly_check_in_reviews;
create policy "read: coach, admin" on public.weekly_check_in_reviews for select to authenticated
  using (public.is_coach_of(client_id) or (select public.is_admin()));
-- A review always names its own author, and only for a check-in of that client.
create policy "insert: coach, admin, as themselves" on public.weekly_check_in_reviews for insert to authenticated
  with check ((public.is_coach_of(client_id) or (select public.is_admin()))
    and reviewed_by = (select auth.uid())
    and exists (select 1 from public.weekly_check_ins w
                where w.id = weekly_check_in_reviews.weekly_check_in_id and w.user_id = weekly_check_in_reviews.client_id));
create policy "delete: coach, admin" on public.weekly_check_in_reviews for delete to authenticated
  using (public.is_coach_of(client_id) or (select public.is_admin()));

-- 5. Mark every unreviewed check-in of a client, sent at or before p_up_to, as reviewed. Returns how many it marked.
--    Runs as the caller: the policies above decide what it may read and insert.
create or replace function public.mark_weekly_reviewed(p_client uuid, p_up_to timestamptz)
 returns integer
 language plpgsql
 security invoker
 set search_path = ''
as $function$
declare
  marked integer;
begin
  if p_client is null or not (public.is_coach_of(p_client) or public.is_admin()) then
    raise exception 'Only this client''s coach or an admin can mark their check-ins reviewed' using errcode = '42501';
  end if;
  if p_up_to is null then
    raise exception 'p_up_to is required' using errcode = '22023';
  end if;
  insert into public.weekly_check_in_reviews (weekly_check_in_id, client_id)
  select w.id, w.user_id
  from public.weekly_check_ins w
  where w.user_id = p_client and w.created_at <= p_up_to
    and not exists (select 1 from public.weekly_check_in_reviews r where r.weekly_check_in_id = w.id)
  on conflict (weekly_check_in_id) do nothing;
  get diagnostics marked = row_count;
  return marked;
end;
$function$;

-- 6. Save a client's whole meal plan at once.
--    p_pointer: {"calories": whole number above 0, "dietType": "Vegetarian" | "Eggetarian" | "Non-Vegetarian",
--                optional "protein", "carbs", "fats": number or null}.
--    p_meals:   the five meals, each {"meal_type", "description", "calories", "protein", "carbs", "fats", "items"}.
--               A written (legacy) meal may have null numbers and null items; calories is a whole number of 0 or
--               more (the column is an integer); the macros are 0 to 9999.9, kept to one decimal; items is a list or null.
--    Refuses with 42501 unless the caller is the client's coach or an admin, and with 22023 for a malformed plan.
--    Any failure leaves the client's previous plan and pointer exactly as they were.
create or replace function public.save_meal_plan(p_client uuid, p_pointer jsonb, p_meals jsonb)
 returns setof public.meal_plans
 language plpgsql
 security invoker
 set search_path = ''
as $function$
declare
  meal_types constant text[] := array['Breakfast', 'Mid Morning Snack', 'Lunch', 'Evening Snack', 'Dinner'];
  target numeric;
  diet text;
  meal jsonb;
  field text;
  kind text;
  n numeric;
begin
  if p_client is null or not (public.is_coach_of(p_client) or public.is_admin()) then
    raise exception 'Only this client''s coach or an admin can save their meal plan' using errcode = '42501';
  end if;

  -- The pointer. (Separate IFs, so a cast never runs on a value of the wrong type.)
  if jsonb_typeof(p_pointer) is distinct from 'object' then
    raise exception 'The plan pointer must be a JSON object' using errcode = '22023';
  end if;
  if jsonb_typeof(p_pointer->'calories') is distinct from 'number' then
    raise exception 'The plan pointer needs calories, a whole number above 0' using errcode = '22023';
  end if;
  target := (p_pointer->>'calories')::numeric;
  if target <> trunc(target) or target < 1 or target > 2147483647 then
    raise exception 'The plan pointer needs calories, a whole number above 0' using errcode = '22023';
  end if;
  diet := p_pointer->>'dietType';
  if jsonb_typeof(p_pointer->'dietType') is distinct from 'string' or diet not in ('Vegetarian', 'Eggetarian', 'Non-Vegetarian') then
    raise exception 'The plan pointer needs dietType Vegetarian, Eggetarian or Non-Vegetarian' using errcode = '22023';
  end if;
  foreach field in array array['protein', 'carbs', 'fats'] loop
    if coalesce(jsonb_typeof(p_pointer->field), 'null') not in ('number', 'null') then
      raise exception 'The plan pointer''s % must be a number or null', field using errcode = '22023';
    end if;
  end loop;

  -- The meals: exactly the five meal types, once each.
  if jsonb_typeof(p_meals) is distinct from 'array' then
    raise exception 'The meals must be a list of the five meals' using errcode = '22023';
  end if;
  if jsonb_array_length(p_meals) <> 5 then
    raise exception 'The meals must be a list of the five meals, not %', jsonb_array_length(p_meals) using errcode = '22023';
  end if;
  for meal in select value from jsonb_array_elements(p_meals) loop
    if jsonb_typeof(meal) is distinct from 'object' then
      raise exception 'Each meal must be a JSON object' using errcode = '22023';
    end if;
    if jsonb_typeof(meal->'meal_type') is distinct from 'string' or not (meal->>'meal_type' = any (meal_types)) then
      raise exception 'Unknown meal type %', coalesce(meal->>'meal_type', 'null') using errcode = '22023';
    end if;
    if coalesce(jsonb_typeof(meal->'description'), 'null') not in ('string', 'null') then
      raise exception '%: description must be text or null', meal->>'meal_type' using errcode = '22023';
    end if;
    kind := coalesce(jsonb_typeof(meal->'calories'), 'null');
    if kind not in ('number', 'null') then
      raise exception '%: calories must be a whole number of 0 or more, or null', meal->>'meal_type' using errcode = '22023';
    end if;
    if kind = 'number' then
      n := (meal->>'calories')::numeric;
      if n < 0 or n <> trunc(n) then
        raise exception '%: calories must be a whole number of 0 or more, or null', meal->>'meal_type' using errcode = '22023';
      end if;
    end if;
    foreach field in array array['protein', 'carbs', 'fats'] loop
      if coalesce(jsonb_typeof(meal->field), 'null') not in ('number', 'null') then
        raise exception '%: % must be a number or null', meal->>'meal_type', field using errcode = '22023';
      end if;
      -- The columns are numeric(5,1): one decimal is kept, and 9999.95 would round up to 10000.0, which doesn't fit.
      n := (meal->>field)::numeric;
      if n < 0 or n >= 9999.95 then
        raise exception '%: % must be between 0 and 9999.9', meal->>'meal_type', field using errcode = '22023';
      end if;
    end loop;
    if coalesce(jsonb_typeof(meal->'items'), 'null') not in ('array', 'null') then
      raise exception '%: items must be a list or null', meal->>'meal_type' using errcode = '22023';
    end if;
  end loop;
  if (select count(distinct e.m->>'meal_type') from jsonb_array_elements(p_meals) as e(m)) <> 5 then
    raise exception 'Send each of the five meal types once' using errcode = '22023';
  end if;

  -- Point the client at the new plan first: this locks their users row until the transaction ends, so two saves for
  -- one client run one after the other and never leave two plans behind. users.active_meal_plan is text. Only the known
  -- keys are stored (a missing macro becomes null), calories as a whole number. jsonb orders the keys its own way and
  -- adds spaces ({"fats": null, "carbs": null, "protein": 120, "calories": 1750, "dietType": "Vegetarian"}), which is
  -- fine: the phone and the dashboard parse it as JSON.
  update public.users
     set active_meal_plan = jsonb_build_object('calories', target::integer, 'dietType', diet,
           'protein', p_pointer->'protein', 'carbs', p_pointer->'carbs', 'fats', p_pointer->'fats')::text
   where id = p_client;
  if not found then
    raise exception 'Client % was not found, or you cannot update them', p_client using errcode = '42501';
  end if;

  -- Every row of the client goes, including orphan rows of older pointers (spec §12.6).
  delete from public.meal_plans where user_id = p_client;

  -- level is left to its column default, as the dashboard's other meal plan writers (Plans.tsx, useTemplates.ts) do.
  return query
    with added as (
      insert into public.meal_plans (user_id, day_of_week, meal_type, description, calories, protein, carbs, fats, items,
                                     diet_type, calories_target, updated_at)
      select p_client, 'Daily', e.m->>'meal_type', e.m->>'description', (e.m->>'calories')::numeric::integer,
             (e.m->>'protein')::numeric, (e.m->>'carbs')::numeric, (e.m->>'fats')::numeric,
             case when jsonb_typeof(e.m->'items') = 'array' then e.m->'items' end,
             diet, target::integer, now()
      from jsonb_array_elements(p_meals) as e(m)
      order by array_position(meal_types, e.m->>'meal_type')
      returning *
    )
    select * from added order by array_position(meal_types, added.meal_type::text);
end;
$function$;

-- 7. Signed-in callers only (row security still applies inside both functions).
revoke execute on function public.save_meal_plan(uuid, jsonb, jsonb) from public, anon;
revoke execute on function public.mark_weekly_reviewed(uuid, timestamptz) from public, anon;
grant execute on function public.save_meal_plan(uuid, jsonb, jsonb) to authenticated;
grant execute on function public.mark_weekly_reviewed(uuid, timestamptz) to authenticated;

-- 8. Data fix. The phone app only shows 'Mid Morning Snack' (no hyphen), so rows spelled 'Mid-Morning Snack' (written
--    by the old template assign) were missing on the phone. Run from the SQL editor, the plan-updated notification
--    trigger sends nothing (it only notifies for changes made by a signed-in coach).
update public.meal_plans set meal_type = 'Mid Morning Snack' where meal_type = 'Mid-Morning Snack';


-- 9. Checks after applying (read only; run as a separate query):
--
--   select table_name, column_name, data_type, is_nullable, column_default from information_schema.columns
--    where table_schema = 'public' and table_name in ('meal_plans', 'food_items', 'weekly_check_in_reviews')
--    order by table_name, ordinal_position;
--   select tablename, policyname, cmd from pg_policies
--    where schemaname = 'public' and tablename in ('food_items', 'weekly_check_in_reviews') order by 1, 2;
--   select p.oid::regprocedure, p.prosecdef as security_definer, p.proacl from pg_proc p
--    where p.pronamespace = 'public'::regnamespace and p.proname in ('save_meal_plan', 'mark_weekly_reviewed');
--   select count(*) as hyphenated_left from public.meal_plans where meal_type = 'Mid-Morning Snack';
--
-- Expected: meal_plans.items jsonb; the eight food_items columns; weekly_check_in_reviews with four columns; food_items
-- policies "read: shared, own, admin", "insert: own unverified (coach), admin", "update: own unverified (coach), admin",
-- "delete: own (coach), admin"; weekly_check_in_reviews policies "read: coach, admin", "insert: coach, admin, as
-- themselves", "delete: coach, admin"; both functions with security_definer false and
-- execute for authenticated (plus postgres and service_role) only, not anon; hyphenated_left 0.

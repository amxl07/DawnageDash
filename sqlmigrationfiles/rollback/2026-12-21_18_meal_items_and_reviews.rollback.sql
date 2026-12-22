-- Rollback for migration 18 (sqlmigrationfiles/2026-12-21_18_meal_items_and_reviews.sql).
-- Roll back the dashboard build that uses save_meal_plan, the food list and the weekly reviews first: it stops working
-- without them. Run in the Supabase SQL editor (one run = one transaction) or with `psql -1 -f`, with the default
-- postgres role, at a quiet time (steps: docs/review/2026-12-21-migration-18-runbook.md). No begin/commit on purpose (a dry run can roll it back). Safe to run more than once.
--
-- What it removes from the app: meal_plans.items, the food list review fields (verified, diet_tag, aliases, category,
-- portions, coach_id, source, hidden) and coaches' own custom foods, the weekly_check_in_reviews table, and the two
-- functions. Saved meal plans keep their description and totals, which is all the phone reads, so clients see the
-- same plans; the old dashboard shows those meals as written text. Custom foods leave the food list because without
-- coach_id they would become shared foods every coach sees.
--
-- Nothing written since the migration is lost: first it copies it into a private schema, rollback_18, that the app
-- and the API can't reach:
--   rollback_18.custom_foods   coaches' custom foods (every column)
--   rollback_18.food_reviews   the review fields of each shared food that has any of them filled in
--   rollback_18.meal_items     id, user_id, meal_type and items of each meal that had items
--   rollback_18.weekly_reviews the reviewed check-ins
-- Running the rollback again keeps the latest copy of each row. Something cleared or deleted since an earlier rollback
-- can come back on a later restore; to avoid that, drop schema rollback_18 after a successful restore. If a later migration has added to these tables, roll that
-- one back first: this file only copies the columns migration 18 knows about.
--
-- RESTORE (after applying migration 18 again; run these lines as one query in the SQL editor):
--   insert into public.food_items (id, name, serving_size, serving_unit, calories, protein, carbs, fats, created_at,
--       verified, diet_tag, aliases, category, portions, coach_id, source, hidden)
--     select id, name, serving_size, serving_unit, calories, protein, carbs, fats, created_at,
--       verified, diet_tag, aliases, category, portions, coach_id, source, hidden
--     from rollback_18.custom_foods s
--     where exists (select 1 from public.users u where u.id = s.coach_id)
--     on conflict (id) do nothing;
--   update public.food_items f set verified = s.verified, diet_tag = s.diet_tag, aliases = s.aliases, category = s.category,
--       portions = s.portions, source = s.source, hidden = s.hidden
--     from rollback_18.food_reviews s
--     where s.id = f.id and not f.verified and f.diet_tag is null and f.aliases = '{}' and f.category is null
--       and f.portions = '[]' and f.source is null and not f.hidden;
--   update public.meal_plans m set items = s.items
--     from rollback_18.meal_items s
--     where s.id = m.id and m.items is null;
--   insert into public.weekly_check_in_reviews (weekly_check_in_id, client_id, reviewed_by, reviewed_at)
--     select weekly_check_in_id, client_id, reviewed_by, reviewed_at
--     from rollback_18.weekly_reviews s
--     where exists (select 1 from public.weekly_check_ins w where w.id = s.weekly_check_in_id and w.user_id = s.client_id)
--     on conflict (weekly_check_in_id) do nothing;
-- (end of restore)
-- A food reviewed again before the restore keeps its newer review. Only meals that still exist get their items back: a plan saved again with the old editor has new rows (it deletes
-- and inserts), and those keep their text. Once you are sure you won't need the copy: drop schema rollback_18 cascade;
--
-- What it keeps: the meal type fix. Rows renamed from 'Mid-Morning Snack' stay 'Mid Morning Snack', the only spelling
-- the phone app shows; there is no record of which rows were renamed, and renaming them back would hide those meals on
-- the phone again. Also kept: the food_items table grant to signed-in users (they had it before; with only the read
-- policy restored it allows nothing more than reading).

set local lock_timeout = '5s';

-- 1. Copy what was written since the migration (each step is skipped when its source is already gone).
create schema if not exists rollback_18;
revoke all on schema rollback_18 from public, anon, authenticated;
do $stash$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'food_items' and column_name = 'coach_id') then
    if to_regclass('rollback_18.custom_foods') is null then
      create table rollback_18.custom_foods as
        select id, name, serving_size, serving_unit, calories, protein, carbs, fats, created_at,
          verified, diet_tag, aliases, category, portions, coach_id, source, hidden
        from public.food_items where coach_id is not null;
    else
      delete from rollback_18.custom_foods s using public.food_items f where f.id = s.id and f.coach_id is not null;
      insert into rollback_18.custom_foods (id, name, serving_size, serving_unit, calories, protein, carbs, fats, created_at,
          verified, diet_tag, aliases, category, portions, coach_id, source, hidden)
        select id, name, serving_size, serving_unit, calories, protein, carbs, fats, created_at,
          verified, diet_tag, aliases, category, portions, coach_id, source, hidden
        from public.food_items where coach_id is not null;
    end if;
  end if;
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'food_items' and column_name = 'verified') then
    create table if not exists rollback_18.food_reviews (id uuid primary key, verified boolean, diet_tag text, aliases text[],
      category text, portions jsonb, source text, hidden boolean);
    insert into rollback_18.food_reviews (id, verified, diet_tag, aliases, category, portions, source, hidden)
    select id, verified, diet_tag, aliases, category, portions, source, hidden from public.food_items
    where coach_id is null and (verified or diet_tag is not null or aliases <> '{}' or category is not null
      or portions <> '[]' or source is not null or hidden)
    on conflict (id) do update set verified = excluded.verified, diet_tag = excluded.diet_tag, aliases = excluded.aliases,
      category = excluded.category, portions = excluded.portions, source = excluded.source, hidden = excluded.hidden;
  end if;
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'meal_plans' and column_name = 'items') then
    if to_regclass('rollback_18.meal_items') is null then
      create table rollback_18.meal_items as
        select id, user_id, meal_type, items from public.meal_plans where items is not null;
    else
      delete from rollback_18.meal_items s using public.meal_plans m where m.id = s.id and m.items is not null;
      insert into rollback_18.meal_items (id, user_id, meal_type, items)
        select id, user_id, meal_type, items from public.meal_plans where items is not null;
    end if;
  end if;
  if to_regclass('public.weekly_check_in_reviews') is not null then
    if to_regclass('rollback_18.weekly_reviews') is null then
      create table rollback_18.weekly_reviews as
        select weekly_check_in_id, client_id, reviewed_by, reviewed_at from public.weekly_check_in_reviews;
    else
      delete from rollback_18.weekly_reviews s using public.weekly_check_in_reviews r
        where r.weekly_check_in_id = s.weekly_check_in_id;
      insert into rollback_18.weekly_reviews (weekly_check_in_id, client_id, reviewed_by, reviewed_at)
        select weekly_check_in_id, client_id, reviewed_by, reviewed_at from public.weekly_check_in_reviews;
    end if;
  end if;
end $stash$;
revoke all on all tables in schema rollback_18 from public, anon, authenticated;

-- 2. Remove what migration 18 added.
drop function if exists public.save_meal_plan(uuid, jsonb, jsonb);
drop function if exists public.mark_weekly_reviewed(uuid, timestamptz);
drop table if exists public.weekly_check_in_reviews;

drop policy if exists "read: shared, own, admin" on public.food_items;
drop policy if exists "insert: own unverified (coach), admin" on public.food_items;
drop policy if exists "update: own unverified (coach), admin" on public.food_items;
drop policy if exists "delete: own (coach), admin" on public.food_items;
drop policy if exists "Signed-in users can read food items" on public.food_items;
create policy "Signed-in users can read food items" on public.food_items for select to authenticated
  using (true);

do $rollback$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'food_items' and column_name = 'coach_id') then
    delete from public.food_items where coach_id is not null;
  end if;
end $rollback$;
drop index if exists public.food_items_coach_id_idx;
alter table public.food_items
  drop column if exists verified,
  drop column if exists diet_tag,
  drop column if exists aliases,
  drop column if exists category,
  drop column if exists portions,
  drop column if exists coach_id,
  drop column if exists source,
  drop column if exists hidden;

alter table public.meal_plans drop column if exists items;

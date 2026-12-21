-- Rollback for migration 18 (sqlmigrationfiles/2026-12-21_18_meal_items_and_reviews.sql).
-- Run it in the Supabase SQL editor only after the dashboard build that uses save_meal_plan, the food list and the
-- weekly reviews has been rolled back too: that build stops working without them. Safe to run more than once.
--
-- What it loses (export first if you want to keep any of it):
--   * meal_plans.items: the foods behind each built meal. Every meal keeps its description and totals, which is all
--     the phone reads, so clients see the same plan; the dashboard shows those meals as written text.
--   * the food list review fields (verified, diet_tag, aliases, category, portions, source, hidden) and coaches' own
--     custom foods. Custom foods are deleted, not kept: without coach_id they would become shared foods that every
--     coach sees. To keep a copy first:  select * from public.food_items where coach_id is not null;
--   * which weekly check-ins were reviewed (the weekly_check_in_reviews table).
-- What it keeps: the meal type fix. Rows renamed from 'Mid-Morning Snack' stay 'Mid Morning Snack', the only spelling
-- the phone app shows; there is no record of which rows were renamed, and renaming them back would hide those meals
-- on the phone again. Also kept: the food_items table grant to signed-in users (they had it before; with only the
-- read policy restored it allows nothing more than reading).

begin;
set local lock_timeout = '5s';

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

commit;

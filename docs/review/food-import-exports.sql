-- Two read-only exports for the food import. They change nothing: both are a single select.
-- In the Supabase SQL editor, run each one on its own and use "Export" > "Download CSV". Save them as
--   1. data/food-import/out/old-foods.csv
--   2. data/food-import/out/food-usage.csv
-- Don't commit them: the out/ folder is ignored by git, and this repository is public.
-- Set the editor's row limit to "No limit" first. all_rows says how many rows there are, and the scripts refuse a file
-- that has fewer.

-- 1. The hand-typed foods. A coach's own custom foods have no source either, so they are left out here: the import
--    never touches them.
select *, count(*) over () as all_rows
from public.food_items
where source is null and coach_id is null
order by lower(name), id;

-- 2. How many saved plans and templates use each of those foods. A client's five meals are one plan.
--    The new builder saves the food's id. Every older plan is written text ("Rice (40 g), Paneer (100 g)"), so a food
--    also counts when its whole name is in the text. That counts "Rice" in "Rice Flakes" too: a few foods more to
--    review, none fewer. Only ids and counts leave the database, no client's plan.
with foods as (
  select id, ' ' || btrim(regexp_replace(lower(name), '[^a-z0-9]+', ' ', 'g')) || ' ' as words
  from public.food_items
  where source is null and coach_id is null
), saved as (
  select 'plan ' || user_id::text as saved_in, coalesce(description, '') as written, coalesce(items::text, '') as items
  from public.meal_plans
  union all
  select 'template ' || id::text, content, content
  from public.meal_templates
), readable as (
  select saved_in, ' ' || regexp_replace(lower(written), '[^a-z0-9]+', ' ', 'g') || ' ' as written, items
  from saved
)
select f.id as food_id, count(distinct s.saved_in) as used_in, count(*) over () as all_rows
from foods f
join readable s on position(f.id::text in s.items) > 0 or (btrim(f.words) <> '' and position(f.words in s.written) > 0)
group by f.id
order by used_in desc, f.id;

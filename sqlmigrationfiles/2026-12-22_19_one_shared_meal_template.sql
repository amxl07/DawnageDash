-- Migration 19: one shared meal template for each calorie target and diet type (coach dashboard redesign, rulings T12-17 and T12-22).
--
-- Why. A client without a plan of their own gets the shared template for their calories and diet type. The phone app asks for
-- exactly one; when there are two, every client with that target sees an error instead of a plan. The dashboard checks before and
-- after each save, but two coaches who save at the same moment can still end up with two. Only the database can rule that out.
--
-- What it does. It adds one unique index on public.meal_templates (calories_target, diet_type), for shared templates only
-- (coach_id is null). Coaches' own templates may repeat a pair as before. It changes and removes no rows.
-- If there are two shared templates for a pair already, it stops, names them and changes nothing: delete or change one of them in
-- the dashboard (Templates > Meal Plan > Shared), then run it again.
--
-- The dashboard works without it and with it. With it, a second one is refused, and the coach is asked what to do.
--
-- HOW TO APPLY: one run = one transaction, in the Supabase SQL editor or with `psql -1 -f`. Running it a second time is harmless. The
-- file has no begin/commit on purpose, so a dry run can roll it back. It blocks changes to templates for a moment, not reading them,
-- and gives up after waiting 5 s for a lock. To look for doubles first (this only reads; no rows means there are none):
--   select calories_target, diet_type, count(*), string_agg(name, ', ') from public.meal_templates
--   where coach_id is null group by calories_target, diet_type having count(*) > 1;
-- Tested on a throwaway local Postgres only: scripts/db-tests/one-shared-template.mjs.
-- Rollback: sqlmigrationfiles/rollback/2026-12-22_19_one_shared_meal_template.rollback.sql.

set local lock_timeout = '5s';

-- Nobody can add a second one between the check and the index.
lock table public.meal_templates in share mode;

do $check$
declare doubles text;
begin
  select string_agg(format('%s kcal %s: %s', calories_target, diet_type, names), '; ' order by calories_target, diet_type) into doubles
  from (select calories_target, diet_type, string_agg(format('"%s"', name), ' and ' order by name) as names
        from public.meal_templates where coach_id is null
        group by calories_target, diet_type having count(*) > 1) as pairs;
  if doubles is not null then
    raise exception 'Nothing was changed: some calorie targets have more than one shared template. %', doubles
      using hint = 'Delete or change one of each in the dashboard (Templates > Meal Plan > Shared), then run this again.';
  end if;
end $check$;

-- The dashboard knows this index by its name (client/src/lib/meal-template-save.ts).
create unique index if not exists meal_templates_one_shared_per_pair
  on public.meal_templates (calories_target, diet_type) where coach_id is null;
comment on index public.meal_templates_one_shared_per_pair is
  'One shared template for each calorie target and diet type: the phone app shows clients an error when there are two.';

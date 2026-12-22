-- Rollback for migration 19 (sqlmigrationfiles/2026-12-22_19_one_shared_meal_template.sql).
-- Removes the rule that a calorie target and diet type have one shared template. It changes no rows, and the dashboard keeps working:
-- it still checks before and after each save. Run in the Supabase SQL editor (one run = one transaction) or with `psql -1 -f`.
-- No begin/commit on purpose (a dry run can roll it back). Safe to run more than once.

set local lock_timeout = '5s';

drop index if exists public.meal_templates_one_shared_per_pair;

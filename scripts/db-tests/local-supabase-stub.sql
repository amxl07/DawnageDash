-- The slice of Supabase that migrations 17 and 18 rely on, for a throwaway local Postgres.
-- is_admin and is_coach_of are copied verbatim from the live database (read 2026-12-02); the
-- workout_logs columns and policies match live. The migration 18 tables are at the end (read 2026-12-21).
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
-- Like Supabase: new tables and functions in public are granted to the API roles by default.
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
grant usage on schema public to anon, authenticated;

create schema if not exists auth;
grant usage on schema auth to anon, authenticated;
create or replace function auth.uid() returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claims', true)::json->>'sub', '')::uuid $$;
grant execute on function auth.uid() to anon, authenticated;

create table public.users (id uuid primary key, role text not null default 'client', coach_id uuid);
alter table public.users enable row level security;
-- The users policies are copied from live at the end of this file (they need is_coach, defined there).

create table public.workout_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  date date not null,
  title varchar not null,
  content text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
alter table public.workout_logs enable row level security;

CREATE OR REPLACE FUNCTION public.is_admin()
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  RETURN (SELECT role FROM public.users WHERE id = auth.uid()) = 'admin';
END;
$function$;

CREATE OR REPLACE FUNCTION public.is_coach_of(target_user_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  RETURN EXISTS (
    SELECT 1
    FROM public.users
    WHERE id = target_user_id
      AND coach_id = auth.uid()
  );
END;
$function$;

create policy "delete: owner, coach" on public.workout_logs for delete to authenticated
  using ((user_id = (select auth.uid())) or is_coach_of(user_id));
create policy "insert: owner, coach" on public.workout_logs for insert to authenticated
  with check ((user_id = (select auth.uid())) or is_coach_of(user_id));
create policy "read: owner, coach, admin" on public.workout_logs for select to authenticated
  using ((user_id = (select auth.uid())) or is_coach_of(user_id) or (select is_admin()));
create policy "update: owner, coach" on public.workout_logs for update to authenticated
  using ((user_id = (select auth.uid())) or is_coach_of(user_id))
  with check ((user_id = (select auth.uid())) or is_coach_of(user_id));

-- ---------------------------------------------------------------- migration 18 (meal items and reviews)
-- Columns, defaults and policies below are copied from the live database (read 2026-12-21, read-only
-- information_schema.columns and pg_policies selects). The read listed columns only: primary keys on id are
-- assumed, and the weekly_check_ins unique key comes from migration 05 (2026-11-22_05_dedupe_and_unique_days.sql).
-- Live shows uuid_generate_v4() unqualified because Supabase keeps uuid-ossp in the extensions schema.
create schema if not exists extensions;
create extension if not exists "uuid-ossp" with schema extensions;

-- is_coach is not in the 2026-12-02 read; this is its definition from the latest repo migration that defines it,
-- sqlmigrationfiles/2026-11-22_03_coach_access_from_db_role.sql.
create or replace function public.is_coach()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.users
    where id = auth.uid() and role in ('coach', 'admin')
  );
$$;

-- users: the two columns the new tests and the meal_templates policies use (live has many more), and the live policies.
alter table public.users
  add column active_meal_plan text,
  add column can_edit_global_templates boolean default false;
create policy "insert: own profile" on public.users for insert to authenticated
  with check (id = (select auth.uid()));
create policy "read: self, own or unassigned clients (coach), admin" on public.users for select to authenticated
  using ((id = (select auth.uid())) or (select public.is_admin())
    or ((role = 'client') and ((coach_id = (select auth.uid())) or (coach_id is null)) and (select public.is_coach())));
create policy "update: self, own or unassigned clients (coach), admin" on public.users for update to authenticated
  using ((id = (select auth.uid())) or (select public.is_admin())
    or ((role = 'client') and ((coach_id = (select auth.uid())) or (coach_id is null)) and (select public.is_coach())))
  with check ((id = (select auth.uid())) or (select public.is_admin())
    or ((role = 'client') and ((coach_id = (select auth.uid())) or (coach_id is null)) and (select public.is_coach())));

create table public.food_items (
  id uuid primary key default gen_random_uuid(),
  name varchar not null,
  serving_size numeric default 100,
  serving_unit varchar default 'g'::character varying,
  calories integer not null,
  protein numeric not null,
  carbs numeric not null,
  fats numeric not null,
  created_at timestamp without time zone default now()
);
alter table public.food_items enable row level security;
create policy "Signed-in users can read food items" on public.food_items for select to authenticated
  using (true);

-- TODO: the 2026-12-21 read gave data_type without type modifiers. The original DDL used lengths and precisions (for
-- example DECIMAL(5,1) macros, VARCHAR(20) meal_type); the controller is getting the live modifiers from the owner,
-- and these numeric/varchar columns should then match them exactly.
create table public.meal_plans (
  id uuid primary key default extensions.uuid_generate_v4(),
  user_id uuid not null,
  day_of_week varchar not null,
  meal_type varchar not null,
  description text,
  calories integer,
  protein numeric,
  carbs numeric,
  fats numeric,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  level varchar default 'Beginner'::character varying,
  diet_type varchar,
  calories_target integer
);
alter table public.meal_plans enable row level security;
create policy "delete: coach, admin" on public.meal_plans for delete to authenticated
  using (is_coach_of(user_id) or (select is_admin()));
create policy "insert: coach, admin" on public.meal_plans for insert to authenticated
  with check (is_coach_of(user_id) or (select is_admin()));
create policy "read: owner, coach, admin" on public.meal_plans for select to authenticated
  using ((user_id = (select auth.uid())) or is_coach_of(user_id) or (select is_admin()));
create policy "update: coach, admin" on public.meal_plans for update to authenticated
  using (is_coach_of(user_id) or (select is_admin()))
  with check (is_coach_of(user_id) or (select is_admin()));

create table public.meal_templates (
  id uuid primary key default gen_random_uuid(),
  name varchar not null,
  calories_target integer not null,
  diet_type varchar not null,
  content text not null,
  created_at timestamp without time zone default now(),
  updated_at timestamp without time zone default now(),
  coach_id uuid
);
alter table public.meal_templates enable row level security;
create policy "delete: own, or global if permitted" on public.meal_templates for delete to authenticated
  using ((coach_id = (select auth.uid())) or ((coach_id is null) and ((select is_admin())
    or (select u.can_edit_global_templates from users u where (u.id = (select auth.uid()))))));
create policy "insert: own, or global if permitted" on public.meal_templates for insert to authenticated
  with check ((coach_id = (select auth.uid())) or ((coach_id is null) and ((select is_admin())
    or (select u.can_edit_global_templates from users u where (u.id = (select auth.uid()))))));
create policy "read: global, own, admin" on public.meal_templates for select to authenticated
  using ((coach_id is null) or (coach_id = (select auth.uid())) or (select is_admin()));
create policy "update: own, or global if permitted" on public.meal_templates for update to authenticated
  using ((coach_id = (select auth.uid())) or ((coach_id is null) and ((select is_admin())
    or (select u.can_edit_global_templates from users u where (u.id = (select auth.uid()))))))
  with check ((coach_id = (select auth.uid())) or ((coach_id is null) and ((select is_admin())
    or (select u.can_edit_global_templates from users u where (u.id = (select auth.uid()))))));

create table public.weekly_check_ins (
  id uuid primary key default extensions.uuid_generate_v4(),
  user_id uuid not null,
  created_at timestamptz default now(),
  week_start_date date,
  overall_feeling text,
  weekly_wins text,
  nutrition_adherence text,
  digestion text,
  enjoying_meals text,
  hunger_levels text,
  nutrition_questions text,
  training_progress text,
  enjoying_training text,
  missed_sessions text,
  joint_pain text,
  step_count text,
  training_questions text,
  recovery_issues text,
  water_intake text,
  stress_level text,
  overall_experience text,
  feedback text,
  constraint weekly_check_ins_user_week_key unique (user_id, week_start_date)
);
alter table public.weekly_check_ins enable row level security;
create policy "insert: owner" on public.weekly_check_ins for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "read: owner, coach, admin" on public.weekly_check_ins for select to authenticated
  using ((user_id = (select auth.uid())) or is_coach_of(user_id) or (select is_admin()));
create policy "update: owner" on public.weekly_check_ins for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

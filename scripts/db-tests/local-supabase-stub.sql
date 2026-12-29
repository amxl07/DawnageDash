-- The slice of Supabase that migrations 17 and 18 rely on, for a throwaway local Postgres.
-- is_admin and is_coach_of are copied verbatim from the live database (read 2026-12-02); the
-- workout_logs columns and policies match live. The migration 18 tables are at the end (read 2026-12-22).
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  -- What a server function signs in as (migration 24): row security doesn't hold it back, but what a role may do does.
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
-- Like Supabase: new tables and functions in public are granted to the API roles by default.
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
grant usage on schema public to anon, authenticated, service_role;

create schema if not exists auth;
grant usage on schema auth to anon, authenticated;
create or replace function auth.uid() returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claims', true)::json->>'sub', '')::uuid $$;
grant execute on function auth.uid() to anon, authenticated;

create table public.users (id uuid primary key, role text default 'client', coach_id uuid); -- role is nullable, as live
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
-- Columns, defaults and policies below are copied from the live database (read 2026-12-21); exact types, constraints
-- and indexes of food_items, meal_plans, meal_templates and weekly_check_ins too (read 2026-12-22).
-- Not copied: the live triggers on meal_plans, users and weekly_check_ins (they need the notifications table and more).
-- Live shows uuid_generate_v4() unqualified because Supabase keeps uuid-ossp in the extensions schema.
create schema if not exists extensions;
create extension if not exists "uuid-ossp" with schema extensions;

-- is_coach as live (read 2026-12-22); the same as sqlmigrationfiles/2026-11-22_03_coach_access_from_db_role.sql.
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
  name varchar(100) not null,
  serving_size numeric(10,2) default 100,
  serving_unit varchar(20) default 'g'::character varying,
  calories integer not null,
  protein numeric(10,2) not null,
  carbs numeric(10,2) not null,
  fats numeric(10,2) not null,
  created_at timestamp without time zone default now()
);
alter table public.food_items enable row level security;
create policy "Signed-in users can read food items" on public.food_items for select to authenticated
  using (true);

-- read 2026-12-22: macros keep one decimal (18.25 is stored as 18.3) and must round to less than 10000.
create table public.meal_plans (
  id uuid primary key default extensions.uuid_generate_v4(),
  user_id uuid not null references public.users (id) on delete cascade,
  day_of_week varchar(10) not null,
  meal_type varchar(20) not null,
  description text,
  calories integer,
  protein numeric(5,1),
  carbs numeric(5,1),
  fats numeric(5,1),
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  level varchar(20) default 'Beginner'::character varying,
  diet_type varchar(50),
  calories_target integer
);
create index idx_meal_plans_level on public.meal_plans (user_id, level);
create index idx_meal_plans_user_id on public.meal_plans (user_id);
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
  name varchar(100) not null,
  calories_target integer not null,
  diet_type varchar(50) not null,
  content text not null,
  created_at timestamp without time zone default now(),
  updated_at timestamp without time zone default now(),
  coach_id uuid references public.users (id) on delete cascade
);
create index idx_meal_templates_coach on public.meal_templates (coach_id);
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
  user_id uuid not null references public.users (id) on delete cascade,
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

-- ---------------------------------------------------------------- migration 25 (coach profiles): files
-- Storage as live, as far as its rules go: row security on, open to the API roles, and one file per name in a bucket.
create schema if not exists storage;
grant usage on schema storage to anon, authenticated;
create table storage.buckets (
  id text primary key, name text not null, public boolean default false, file_size_limit bigint, allowed_mime_types text[],
  created_at timestamptz default now(), updated_at timestamptz default now()
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id), name text, owner uuid, owner_id text,
  metadata jsonb, created_at timestamptz default now(), updated_at timestamptz default now()
);
create unique index bucketid_objname on storage.objects (bucket_id, name);
alter table storage.buckets enable row level security;
alter table storage.objects enable row level security;
grant all on storage.buckets, storage.objects to anon, authenticated;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('progress_photos', 'progress_photos', false, 2097152, array['image/jpeg', 'image/webp']);
-- migration 24 (logged meals): the server function that deletes old photos. It isn't given any table of public here, so that a
-- migration has to say what it needs.
grant usage on schema storage to service_role;
grant all on storage.buckets, storage.objects to service_role;

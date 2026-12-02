-- The slice of Supabase that migration 17 relies on, for a throwaway local Postgres.
-- is_admin and is_coach_of are copied verbatim from the live database (read 2026-12-02); the
-- workout_logs columns and policies match live.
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
create policy "read: self" on public.users for select to authenticated using (id = (select auth.uid()));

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

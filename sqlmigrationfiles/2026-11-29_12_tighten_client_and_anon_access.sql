-- Verified with scripts/db-tests/permissions.mjs (dry run + after apply).

-- M2: a client editing their own users row cannot change what their coach controls.
-- package_start_date may be set once (first check-in); nested trigger writes are exempt.
create or replace function public.guard_users_privileged_columns()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  if auth.uid() is null or public.is_admin() or pg_trigger_depth() > 1 then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if coalesce(new.role, 'client') <> 'client' or coalesce(new.can_edit_global_templates, false) then
      raise exception 'Only an admin can grant roles or template permissions' using errcode = '42501';
    end if;
    if new.id = auth.uid() and (new.coach_id is not null or new.package_type is not null
        or new.package_duration is not null or new.coach_note is not null) then
      raise exception 'Only your coach can set coaching details' using errcode = '42501';
    end if;
    return new;
  end if;
  if new.role is distinct from old.role or new.can_edit_global_templates is distinct from old.can_edit_global_templates then
    raise exception 'Only an admin can change roles or template permissions' using errcode = '42501';
  end if;
  if new.id = auth.uid() and not public.is_coach() and (
       new.coach_id is distinct from old.coach_id
    or new.package_type is distinct from old.package_type
    or new.package_duration is distinct from old.package_duration
    or (old.package_start_date is not null and new.package_start_date is distinct from old.package_start_date)
    or new.coach_note is distinct from old.coach_note
    or new.training_note is distinct from old.training_note
    or new.nutrition_note is distinct from old.nutrition_note
    or new.cardio_note is distinct from old.cardio_note
    or new.steps_note is distinct from old.steps_note
    or new.supplements_note is distinct from old.supplements_note
    or new.supplements_data is distinct from old.supplements_data
    or new.active_workout_plan is distinct from old.active_workout_plan
    or new.active_meal_plan is distinct from old.active_meal_plan) then
    raise exception 'Only your coach can change coaching details' using errcode = '42501';
  end if;
  return new;
end;
$function$;

-- M1: clients read their plans; only their coach (or an admin, via the existing admin policy) writes them.
drop policy if exists "Coaches and Users can manage workout plans" on public.workout_plans;
drop policy if exists "Users can insert own workout plans" on public.workout_plans;
drop policy if exists "Users can update own workout plans" on public.workout_plans;
drop policy if exists "Users can delete own workout plans" on public.workout_plans;
create policy "Coaches manage their clients' workout plans" on public.workout_plans
  for all to authenticated using (public.is_coach_of(user_id)) with check (public.is_coach_of(user_id));

drop policy if exists "Coaches and Users can manage meal plans" on public.meal_plans;
drop policy if exists "Users can insert own meal plans" on public.meal_plans;
drop policy if exists "Users can update own meal plans" on public.meal_plans;
drop policy if exists "Users can delete own meal plans" on public.meal_plans;
create policy "Coaches manage their clients' meal plans" on public.meal_plans
  for all to authenticated using (public.is_coach_of(user_id)) with check (public.is_coach_of(user_id));

-- Signed-out callers only use Auth; the one table they need is the release policy.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
grant select on public.app_release_policy to anon;
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke all on sequences from anon;
alter default privileges for role postgres in schema public revoke execute on functions from anon, public;

-- Policy helpers: signed-in callers only (functions are executable by PUBLIC by default).
revoke execute on function public.is_admin(), public.is_coach(), public.is_coach_of(uuid), public.get_my_coach() from public, anon;
grant execute on function public.is_admin(), public.is_coach(), public.is_coach_of(uuid), public.get_my_coach() to authenticated, service_role;

-- They only read, so let the planner treat them as stable; and index the column every coach check uses.
alter function public.is_admin() stable;
alter function public.is_coach_of(uuid) stable;
create index if not exists users_coach_id_idx on public.users (coach_id);

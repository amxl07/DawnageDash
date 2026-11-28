-- Restores pre-2026-11-29 access (re-opens M1, M2 and anon reads). Keep users_coach_id_idx.
create or replace function public.guard_users_privileged_columns()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if coalesce(new.role, 'client') <> 'client' or coalesce(new.can_edit_global_templates, false) then
      raise exception 'Only an admin can grant roles or template permissions' using errcode = '42501';
    end if;
  elsif new.role is distinct from old.role
     or new.can_edit_global_templates is distinct from old.can_edit_global_templates then
    raise exception 'Only an admin can change roles or template permissions' using errcode = '42501';
  end if;
  return new;
end;
$function$;

drop policy if exists "Coaches manage their clients' workout plans" on public.workout_plans;
create policy "Coaches and Users can manage workout plans" on public.workout_plans for all using ((auth.uid() = user_id) or public.is_coach_of(user_id));
create policy "Users can insert own workout plans" on public.workout_plans for insert with check (auth.uid() = user_id);
create policy "Users can update own workout plans" on public.workout_plans for update using (auth.uid() = user_id);
create policy "Users can delete own workout plans" on public.workout_plans for delete using (auth.uid() = user_id);

drop policy if exists "Coaches manage their clients' meal plans" on public.meal_plans;
create policy "Coaches and Users can manage meal plans" on public.meal_plans for all using ((auth.uid() = user_id) or public.is_coach_of(user_id));
create policy "Users can insert own meal plans" on public.meal_plans for insert with check (auth.uid() = user_id);
create policy "Users can update own meal plans" on public.meal_plans for update using (auth.uid() = user_id);
create policy "Users can delete own meal plans" on public.meal_plans for delete using (auth.uid() = user_id);

grant all on all tables in schema public to anon;
grant all on all sequences in schema public to anon;
alter default privileges for role postgres in schema public grant all on tables to anon;
alter default privileges for role postgres in schema public grant all on sequences to anon;
alter default privileges for role postgres in schema public grant execute on functions to anon, public;
grant execute on function public.is_admin(), public.is_coach(), public.is_coach_of(uuid), public.get_my_coach() to public, anon;
alter function public.is_admin() volatile;
alter function public.is_coach_of(uuid) volatile;

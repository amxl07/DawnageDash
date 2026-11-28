-- Step 2 of 2 (after the dashboard reading coach_notes is deployed): remove the copy clients could read.
-- The guard is recreated first because it referenced users.coach_note.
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
    if new.id = auth.uid() and (new.coach_id is not null or new.package_type is not null or new.package_duration is not null) then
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

drop trigger if exists mirror_coach_note on public.users;
drop function if exists public.mirror_coach_note();
-- Safety copy for any note the mirror missed; never overwrite a newer note in the table.
insert into public.coach_notes (client_id, note)
select id, coach_note from public.users where coalesce(coach_note, '') <> ''
on conflict (client_id) do nothing;
alter table public.users drop column coach_note;

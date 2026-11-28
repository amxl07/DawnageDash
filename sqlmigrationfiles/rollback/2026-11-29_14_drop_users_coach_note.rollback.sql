-- Re-adds users.coach_note from coach_notes and the mirror trigger. Then re-run migration 12's guard
-- (sqlmigrationfiles/2026-11-29_12_tighten_client_and_anon_access.sql) to protect the column again.
alter table public.users add column if not exists coach_note text;
update public.users u set coach_note = n.note from public.coach_notes n where n.client_id = u.id;
create or replace function public.mirror_coach_note()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  insert into public.coach_notes (client_id, note) values (new.id, coalesce(new.coach_note, ''))
  on conflict (client_id) do update set note = excluded.note, updated_at = now();
  return new;
end;
$function$;
revoke execute on function public.mirror_coach_note() from public, anon, authenticated;
create trigger mirror_coach_note after update of coach_note on public.users
  for each row when (new.coach_note is distinct from old.coach_note) execute function public.mirror_coach_note();

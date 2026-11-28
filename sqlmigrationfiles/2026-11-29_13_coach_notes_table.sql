-- Coach's private note about a client, moved off users (which the client can read).
-- Step 1 of 2: create, copy, and mirror writes from dashboards still on the old build.
-- Step 2 (migration 14) clears users.coach_note and removes the mirror.
create table if not exists public.coach_notes (
  client_id uuid primary key references public.users (id) on delete cascade,
  note text not null default '',
  updated_at timestamptz not null default now()
);
comment on table public.coach_notes is 'Private coach note per client. Readable and writable by that client''s coach and admins only.';

alter table public.coach_notes enable row level security;
revoke all on public.coach_notes from anon, authenticated;
grant select, insert, update, delete on public.coach_notes to authenticated;
create policy "Coach and admins manage the client's note" on public.coach_notes
  for all to authenticated
  using ((select public.is_admin()) or public.is_coach_of(client_id))
  with check ((select public.is_admin()) or public.is_coach_of(client_id));

insert into public.coach_notes (client_id, note)
select id, coach_note from public.users where coalesce(coach_note, '') <> ''
on conflict (client_id) do update set note = excluded.note, updated_at = now();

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

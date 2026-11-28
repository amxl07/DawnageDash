-- Copies notes back onto users, then removes the table and mirror.
update public.users u set coach_note = n.note from public.coach_notes n where n.client_id = u.id;
drop trigger if exists mirror_coach_note on public.users;
drop function if exists public.mirror_coach_note();
drop table if exists public.coach_notes;

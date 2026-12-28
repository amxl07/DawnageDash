-- Rollback for migration 25 (sqlmigrationfiles/2026-12-28_25_coach_profiles.sql).
-- Roll back the dashboard first: its page My profile can't save without these tables, and its page Coaches can't say who has a profile. Run
-- in the Supabase SQL editor (one run = one transaction) or with `psql -1 -f`, with the default postgres role. No begin/commit on purpose
-- (a dry run can roll it back). Safe to run more than once.
--
-- It removes the two tables, their rules, their functions and the rules for the files. The alerts that were sent stay.
--
-- The bucket coach_media and its files stay too: Supabase doesn't let SQL delete files. It is private and has no rule any more, so nobody
-- can open them. To remove them for good, empty and delete the bucket under Storage in the Supabase dashboard.
--
-- Nothing that people wrote is lost: when there is a profile or a certificate, all of them are first copied into a private schema,
-- rollback_25, that the app and the API can't reach. Running it again keeps the latest copy of each row.
--
-- RESTORE (right after applying migration 25 again, before anybody saves a profile; run these lines as one query in the SQL editor):
--   alter table public.coach_profiles disable trigger user;
--   alter table public.coach_certificates disable trigger user;
--   insert into public.coach_profiles (coach_id, title, photo, photo_small, face_x, face_y, coaching_since, clients_coached, reply_hours, specialties,
--       about, approach, achievements, languages, availability, whatsapp, with_dawnage_since, revision, updated_by, created_at, updated_at)
--     select coach_id, title, photo, photo_small, face_x, face_y, coaching_since, clients_coached, reply_hours, specialties,
--       about, approach, achievements, languages, availability, whatsapp, with_dawnage_since, revision,
--       (select u.id from public.users u where u.id = s.updated_by), created_at, updated_at
--     from rollback_25.coach_profiles s where exists (select 1 from public.users u where u.id = s.coach_id)
--     on conflict (coach_id) do nothing;
--   insert into public.coach_certificates (id, coach_id, name, issuer, year, credential_id, picture, checked_at, checked_by, revision, created_at, updated_at)
--     select id, coach_id, name, issuer, year, credential_id, picture, checked_at,
--       (select u.id from public.users u where u.id = s.checked_by), revision, created_at, updated_at
--     from rollback_25.coach_certificates s where exists (select 1 from public.users u where u.id = s.coach_id)
--     on conflict (id) do nothing;
--   alter table public.coach_profiles enable trigger user;
--   alter table public.coach_certificates enable trigger user;
-- (end of restore)
-- Once you are sure you won't need the copy: drop schema rollback_25 cascade; It also holds the profile of a coach whose account is deleted
-- later, so don't keep it longer than you need it.

set local lock_timeout = '5s';

-- 1. Copy what was written.
do $stash$
begin
  if to_regclass('public.coach_profiles') is null or to_regclass('public.coach_certificates') is null then return; end if;
  if not exists (select 1 from public.coach_profiles) and not exists (select 1 from public.coach_certificates) then return; end if;
  create schema if not exists rollback_25;
  revoke all on schema rollback_25 from public, anon, authenticated;
  create table if not exists rollback_25.coach_profiles as table public.coach_profiles with no data;
  create table if not exists rollback_25.coach_certificates as table public.coach_certificates with no data;
  delete from rollback_25.coach_profiles s using public.coach_profiles p where p.coach_id = s.coach_id;
  delete from rollback_25.coach_certificates s using public.coach_certificates c where c.id = s.id;
  insert into rollback_25.coach_profiles select * from public.coach_profiles;
  insert into rollback_25.coach_certificates select * from public.coach_certificates;
  revoke all on all tables in schema rollback_25 from public, anon, authenticated;
end $stash$;

-- 2. Remove what migration 25 added. A table takes its rules and triggers with it.
drop policy if exists "Coach media: read" on storage.objects;
drop policy if exists "Coach media: upload" on storage.objects;
drop policy if exists "Coach media: delete what no profile shows" on storage.objects;
drop function if exists public.check_certificate(uuid, boolean, integer);
drop table if exists public.coach_certificates;
drop table if exists public.coach_profiles;
drop function if exists public.notify_admins_certificate();
drop function if exists public.coach_certificate_guard();
drop function if exists public.coach_profile_touch();
drop function if exists public.may_edit_coach(uuid);
drop function if exists public.coach_media_in_use(text);
drop function if exists public.my_coach_id();
drop function if exists public.profile_picture_ok(text, uuid, text);
drop function if exists public.profile_achievements_ok(jsonb);
drop function if exists public.profile_lines_ok(text[], integer, integer);
drop function if exists public.profile_text_ok(text, integer);

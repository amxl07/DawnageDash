-- Migration 25: coach profiles, checked certificates and their pictures
-- (design: docs/superpowers/specs/2026-12-28-coach-profile-design.md §5 and §6, approved by the owner on 28 December 2026).
--
-- Why. A client pays for a person, and the app shows only that person's name. After this a coach can say who they are, with a photo and
-- their certificates, and the client can see it.
--
-- What it does. It only adds: no table, column or row that is there now changes.
--   1. coach_profiles: one row per coach, every field optional. The coach and admins write it, the coach's own clients read it. `revision`
--      goes up with every change, so the dashboard can refuse to overwrite somebody else's.
--   2. coach_certificates: at most 12 per coach, with the same readers and writers.
--   3. check_certificate(certificate, yes or no, the revision the admin saw): gives the seal or takes it away. Admins only.
--   4. The private bucket coach_media: a JPEG of at most 1 MB each. A client sees a file only while the profile of their own coach names it.
--   5. Alerts: every admin hears of a new certificate, once a day for each coach, and of each change of a checked one.
--
-- What is easy to lose when changing it:
--   * The seal. Only check_certificate() gives it, for the revision the admin saw. Any change of the certificate takes it away. A picture that
--     a profile or a certificate names can't be deleted, replaced or uploaded afterwards, or the coach could put another picture under it.
--   * A client sees a file only while the profile of their own coach names it: not what was uploaded and never saved.
--   * Blank text can't be stored, so "it is there" always means that there is something to show.
--
-- HOW TO APPLY: docs/review/2026-12-28-migration-25-runbook.md, BEFORE the pull request with the dashboard is merged: its page Coaches reads
-- the new tables from then on. One run = one transaction, in the Supabase SQL editor or with `psql -1 -f`. Running it a second time is
-- harmless. The file has no begin/commit on purpose, so a dry run can roll it back. It gives up after waiting 5 s for a lock.
-- It needs migrations 03 (is_coach), 14 (the guard on users) and 16 (notifications).
-- Tested on a throwaway local Postgres only: scripts/db-tests/coach-profiles.mjs.
-- Rollback: sqlmigrationfiles/rollback/2026-12-28_25_coach_profiles.rollback.sql (it keeps a private copy of what was written).

set local lock_timeout = '5s';
create or replace function public.profile_text_ok(value text, most integer) returns boolean language sql immutable set search_path to ''
as $$ select value is null or (char_length(value) between 1 and most and value = btrim(value, E' \t\r\n')) $$;
create or replace function public.profile_lines_ok(lines text[], most integer, longest integer) returns boolean language sql immutable set search_path to ''
as $$ select lines is not null and coalesce(array_ndims(lines), 1) = 1 and cardinality(lines) <= most
  and not exists (select 1 from unnest(lines) line where line is null or not public.profile_text_ok(line, longest)) $$;
create or replace function public.profile_achievements_ok(list jsonb) returns boolean language plpgsql immutable set search_path to ''
as $$
declare item jsonb;
begin
  if list is null or jsonb_typeof(list) <> 'array' or jsonb_array_length(list) > 10 then return false; end if;
  for item in select value from jsonb_array_elements(list) loop
    if jsonb_typeof(item) <> 'object' or (item - 'year' - 'text') <> '{}'::jsonb or not (item ?& array['year', 'text']) then return false; end if;
    if jsonb_typeof(item->'text') <> 'string' or not public.profile_text_ok(item->>'text', 100) then return false; end if;
    if jsonb_typeof(item->'year') = 'null' then continue; end if;
    if jsonb_typeof(item->'year') <> 'number' or (item->>'year') !~ '^(19[5-9][0-9]|20[0-9][0-9])$' then return false; end if;
  end loop;
  return true;
end $$;
create or replace function public.profile_picture_ok(path text, owner uuid, kind text) returns boolean language sql immutable set search_path to ''
as $$ select path is null or path ~ ('^' || owner || '/' || kind || '-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$') $$;
revoke execute on function public.profile_text_ok(text, integer), public.profile_lines_ok(text[], integer, integer), public.profile_achievements_ok(jsonb), public.profile_picture_ok(text, uuid, text) from public, anon;
grant execute on function public.profile_text_ok(text, integer), public.profile_lines_ok(text[], integer, integer), public.profile_achievements_ok(jsonb), public.profile_picture_ok(text, uuid, text) to authenticated;

create table if not exists public.coach_profiles (
  coach_id uuid primary key references public.users (id) on delete cascade,
  title text check (public.profile_text_ok(title, 60)),
  photo text check (public.profile_picture_ok(photo, coach_id, 'photo')),
  photo_small text check (public.profile_picture_ok(photo_small, coach_id, 'small')),
  face_x numeric(4,3) check (face_x between 0 and 1),   -- where the face is in `photo`: 0 is the left edge, 1 the right
  face_y numeric(4,3) check (face_y between 0 and 1),
  coaching_since smallint check (coaching_since between 1950 and 2099),
  clients_coached integer check (clients_coached between 1 and 99999),
  reply_hours smallint check (reply_hours in (1, 4, 12, 24, 48)),
  specialties text[] not null default '{}' check (public.profile_lines_ok(specialties, 8, 30)),
  about text check (public.profile_text_ok(about, 1000)),
  approach text[] not null default '{}' check (public.profile_lines_ok(approach, 5, 80)),
  achievements jsonb not null default '[]' check (public.profile_achievements_ok(achievements)),
  languages text[] not null default '{}' check (public.profile_lines_ok(languages, 8, 30)),
  availability text check (public.profile_text_ok(availability, 60)),
  whatsapp text check (whatsapp ~ '^\+[1-9][0-9]{7,14}$'),
  with_dawnage_since date check (extract(day from with_dawnage_since) = 1 and with_dawnage_since between '2000-01-01' and '2099-12-01'),
  revision integer not null default 1,
  updated_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(photo, photo_small, face_x, face_y) in (0, 4))
);
create table if not exists public.coach_certificates (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references public.users (id) on delete cascade,
  name text not null check (public.profile_text_ok(name, 100)),
  issuer text check (public.profile_text_ok(issuer, 100)),
  year smallint check (year between 1950 and 2099),
  credential_id text check (public.profile_text_ok(credential_id, 60)),
  picture text check (public.profile_picture_ok(picture, coach_id, 'certificate')),
  checked_at timestamptz,
  checked_by uuid references public.users (id) on delete set null,
  revision integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists coach_certificates_coach_idx on public.coach_certificates (coach_id);

create or replace function public.my_coach_id() returns uuid language sql stable security definer set search_path to ''
as $$ select coach_id from public.users where id = (select auth.uid()) $$;
create or replace function public.coach_media_in_use(file text) returns boolean language sql stable security definer set search_path to ''
as $$ select exists (select 1 from public.coach_profiles p where file in (p.photo, p.photo_small)) or exists (select 1 from public.coach_certificates c where c.picture = file) $$;
create or replace function public.may_edit_coach(coach uuid) returns boolean language sql stable security definer set search_path to ''
as $$ select public.is_admin() or (coach = (select auth.uid()) and public.is_coach()) $$;

alter table public.coach_profiles enable row level security;
alter table public.coach_certificates enable row level security;
revoke all on public.coach_profiles, public.coach_certificates from public, anon, authenticated;
grant select on public.coach_profiles, public.coach_certificates to authenticated;
grant insert (coach_id, title, photo, photo_small, face_x, face_y, coaching_since, clients_coached, reply_hours, specialties, about, approach, achievements, languages, availability, whatsapp, with_dawnage_since) on public.coach_profiles to authenticated;
grant update (title, photo, photo_small, face_x, face_y, coaching_since, clients_coached, reply_hours, specialties, about, approach, achievements, languages, availability, whatsapp, with_dawnage_since) on public.coach_profiles to authenticated;
grant insert (coach_id, name, issuer, year, credential_id, picture), update (name, issuer, year, credential_id, picture), delete on public.coach_certificates to authenticated;
drop policy if exists "read: the coach, their clients, admin" on public.coach_profiles;
create policy "read: the coach, their clients, admin" on public.coach_profiles for select to authenticated using (coach_id = (select public.my_coach_id()) or public.may_edit_coach(coach_id));
drop policy if exists "insert: the coach, admin" on public.coach_profiles;
create policy "insert: the coach, admin" on public.coach_profiles for insert to authenticated with check (public.may_edit_coach(coach_id));
drop policy if exists "update: the coach, admin" on public.coach_profiles;
create policy "update: the coach, admin" on public.coach_profiles for update to authenticated using (public.may_edit_coach(coach_id)) with check (public.may_edit_coach(coach_id));
drop policy if exists "read: the coach, their clients, admin" on public.coach_certificates;
create policy "read: the coach, their clients, admin" on public.coach_certificates for select to authenticated using (coach_id = (select public.my_coach_id()) or public.may_edit_coach(coach_id));
drop policy if exists "insert: the coach, admin" on public.coach_certificates;
create policy "insert: the coach, admin" on public.coach_certificates for insert to authenticated with check (public.may_edit_coach(coach_id));
drop policy if exists "update: the coach, admin" on public.coach_certificates;
create policy "update: the coach, admin" on public.coach_certificates for update to authenticated using (public.may_edit_coach(coach_id)) with check (public.may_edit_coach(coach_id));
drop policy if exists "delete: the coach, admin" on public.coach_certificates;
create policy "delete: the coach, admin" on public.coach_certificates for delete to authenticated using (public.may_edit_coach(coach_id));

create or replace function public.coach_profile_touch() returns trigger language plpgsql set search_path to '' as $$
begin
  -- Nobody may set updated_by, so this is the account of the one who saved last being deleted. That is no change of the profile.
  if tg_op = 'UPDATE' and new.updated_by is distinct from old.updated_by then return new; end if;
  new.revision := case when tg_op = 'UPDATE' then old.revision + 1 else 1 end;
  new.updated_at := now(); new.updated_by := (select auth.uid());
  return new;
end $$;
create or replace trigger coach_profile_touch before insert or update on public.coach_profiles for each row execute function public.coach_profile_touch();

create or replace function public.coach_certificate_guard() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtextextended('coach_certificates:' || new.coach_id, 0));
    if (select count(*) from public.coach_certificates c where c.coach_id = new.coach_id) >= 12 then
      raise exception 'A profile has at most 12 certificates' using errcode = '23514';
    end if;
    return new;
  end if;
  if (new.name, new.issuer, new.year, new.credential_id, new.picture) is distinct from (old.name, old.issuer, old.year, old.credential_id, old.picture) then
    new.checked_at := null; new.checked_by := null;
    new.revision := old.revision + 1; new.updated_at := now();
  end if;
  return new;
end $$;
create or replace trigger coach_certificate_guard before insert or update on public.coach_certificates for each row execute function public.coach_certificate_guard();

create or replace function public.check_certificate(p_id uuid, p_checked boolean, p_revision integer) returns setof public.coach_certificates language plpgsql security definer set search_path to '' as $$
begin
  if public.is_admin() is not true then raise exception 'Only an admin can check a certificate' using errcode = '42501'; end if;
  return query update public.coach_certificates c set checked_at = case when p_checked then now() end, checked_by = case when p_checked then (select auth.uid()) end
    where c.id = p_id and c.revision = p_revision returning c.*;
  if not found then raise exception 'This certificate changed meanwhile' using errcode = '55000'; end if;
end $$;

create or replace function public.notify_admins_certificate() returns trigger language plpgsql security definer set search_path to '' as $$
declare changed boolean := tg_op = 'UPDATE';
begin
  if public.is_admin() then return null; end if;
  if changed and not (old.checked_at is not null and new.checked_at is null) then return null; end if;
  insert into public.notifications (user_id, kind, title, data, dedupe_key, push_status)
  select a.id, 'certificate', coalesce(nullif(btrim(c.full_name), ''), 'A coach') || case when changed then ' changed a checked certificate' else ' added a certificate' end,
    jsonb_build_object('url', '/admin/coaches/' || new.coach_id || '/profile', 'coach_id', new.coach_id),
    case when changed then 'certificate-changed:' || new.id || ':' || new.revision else 'certificate:' || new.coach_id || ':' || (now() at time zone 'UTC')::date end || ':' || a.id, 'skipped'
  from public.users a, public.users c where a.role = 'admin' and c.id = new.coach_id
  on conflict (dedupe_key) do nothing;
  return null;
end $$;
create or replace trigger notify_admins_certificate after insert or update on public.coach_certificates for each row execute function public.notify_admins_certificate();

revoke execute on function public.my_coach_id(), public.coach_media_in_use(text), public.may_edit_coach(uuid), public.check_certificate(uuid, boolean, integer), public.coach_profile_touch(), public.coach_certificate_guard(), public.notify_admins_certificate() from public, anon, authenticated;
grant execute on function public.my_coach_id(), public.coach_media_in_use(text), public.may_edit_coach(uuid), public.check_certificate(uuid, boolean, integer) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('coach_media', 'coach_media', false, 1048576, array['image/jpeg']) on conflict (id) do nothing;
drop policy if exists "Coach media: read" on storage.objects;
create policy "Coach media: read" on storage.objects for select to authenticated using (bucket_id = 'coach_media'
  and ((split_part(name, '/', 1) = (select public.my_coach_id())::text and public.coach_media_in_use(name)) or split_part(name, '/', 1) = (select auth.uid())::text or (select public.is_admin())));
drop policy if exists "Coach media: upload" on storage.objects;
create policy "Coach media: upload" on storage.objects for insert to authenticated with check (bucket_id = 'coach_media'
  and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/(photo|small|certificate)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'
  and not public.coach_media_in_use(name)
  and ((select public.is_admin()) or (split_part(name, '/', 1) = (select auth.uid())::text and (select public.is_coach()))));
drop policy if exists "Coach media: delete what no profile shows" on storage.objects;
create policy "Coach media: delete what no profile shows" on storage.objects for delete to authenticated using (bucket_id = 'coach_media'
  and not public.coach_media_in_use(name)
  and ((select public.is_admin()) or (split_part(name, '/', 1) = (select auth.uid())::text and (select public.is_coach()))));

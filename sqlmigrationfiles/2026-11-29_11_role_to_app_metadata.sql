-- Mirror users.role into auth app_metadata (server-only; users cannot edit it), keeping the
-- user_metadata copy for builds/pages that still read it. RLS keeps deciding access from users.role;
-- this only fixes UI routing, which read the user-editable copy.

create or replace function public.sync_role_to_auth_metadata()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  update auth.users
  set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', new.role),
      raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('role', new.role)
  where id = new.id;
  return new;
end;
$function$;

create or replace function public.handle_new_user()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare
  wants_coach boolean := new.raw_user_meta_data->>'role' = 'coach';
begin
  insert into public.users (id, email, full_name, role, phone_number, avatar_url, country, profile_data)
  values (
    new.id,
    new.email,
    new.raw_user_meta_data->>'full_name',
    'client',
    new.raw_user_meta_data->>'phone_number',
    new.raw_user_meta_data->>'avatar_url',
    new.raw_user_meta_data->>'country',
    case when wants_coach then '{"requested_role":"coach"}'::jsonb else '{}'::jsonb end
  )
  on conflict (id) do update set
    email = excluded.email,
    full_name = excluded.full_name,
    phone_number = excluded.phone_number,
    avatar_url = excluded.avatar_url,
    country = excluded.country,
    updated_at = now();

  update auth.users
  set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || '{"role":"client"}'::jsonb,
      raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"client"}'::jsonb
  where id = new.id;
  return new;
end;
$function$;

-- Backfill both copies from the source of truth (also repairs user_metadata drift).
update auth.users a
set raw_app_meta_data = coalesce(a.raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', u.role),
    raw_user_meta_data = coalesce(a.raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('role', u.role)
from public.users u
where u.id = a.id
  and (a.raw_app_meta_data->>'role' is distinct from u.role or a.raw_user_meta_data->>'role' is distinct from u.role);

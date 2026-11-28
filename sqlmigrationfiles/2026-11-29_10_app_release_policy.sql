-- Minimum supported app build per platform. The app reads it on launch and on foreground;
-- builds below min_build show an "Update Dawnage" screen. 0 = no gate. Edit in the Supabase table editor.
create table if not exists public.app_release_policy (
  platform text primary key check (platform in ('ios', 'android')),
  min_build integer not null default 0 check (min_build >= 0),
  store_url text check (store_url is null or store_url ~ '^https://'),
  message text,
  updated_at timestamptz not null default now()
);
comment on table public.app_release_policy is 'Raise min_build to send installed app builds below it to an update screen. 0 = no gate.';

alter table public.app_release_policy enable row level security;
revoke all on public.app_release_policy from anon, authenticated;
grant select on public.app_release_policy to anon, authenticated;
create policy "Anyone can read the app release policy" on public.app_release_policy
  for select to anon, authenticated using (true);

insert into public.app_release_policy (platform) values ('ios'), ('android') on conflict (platform) do nothing;

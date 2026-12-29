-- Migration 24: logged meals, the coach's replies and the photos
-- (design: docs/superpowers/specs/2026-12-28-meal-logger-design.md §7, approved by the owner on 28 December 2026).
--
-- Why. A coach writes a meal plan and never sees what became of it. After this a client can say what they ate, meal by meal, with a photo,
-- and their coach sees it beside the plan and can answer.
--
-- What it does. It only adds: no table, column or row that is there now changes.
--   1. meal_items_ok(items) and meal_planned_ok(planned): whether a list of foods and the copy of a planned meal have the shape both apps
--      rely on. The table refuses anything else, because a client's own key lets them write their own rows by hand.
--   2. meal_logs: one row per client, day and meal, written by the client. Its id is made on the phone, so sending it twice can't make two.
--      It keeps a copy of what was planned, which nobody can change once it is there, so a later plan can't rewrite the past.
--   3. meal_replies: the coach's like and words under a meal, apart from the meal, so that a client can't change a reply and a coach can't
--      change a meal.
--   4. The private bucket meal_photos: a JPEG or WebP of at most 1 MiB each, in a folder of the client's own. The client, their coach and
--      admins see it.
--   5. recent_meals(clients, since): each client's last day with a meal. A logged meal keeps a client current, as a workout or a run does.
--      It never starts their program.
--   6. meal_photos_to_remove(limit): the files the server function clean-meal-photos deletes every night. Photos go after 60 days. The foods
--      and the numbers stay.
--   7. Alerts: the coach hears once a day for each client, of a meal with a photo, a note or other foods. The client hears of a reply, and
--      not of a like.
--
-- What is easy to lose when changing it:
--   * A check on a table runs as whoever writes the row. So the server, which only notes that a photo is gone, must be allowed to call the
--     two shape functions as well.
--   * A photo's name has three parts, {client}/{day}/{meal}_{time}.webp. "Delete my account" looks no deeper than that.
--
-- HOW TO APPLY: docs/review/2026-12-28-migration-24-meal-logs-runbook.md, BEFORE the pull request with the dashboard is merged: Clients, Today
-- and the admin's pages ask recent_meals from then on, and show nothing when one of their reads fails. One run = one transaction, in the
-- Supabase SQL editor or with `psql -1 -f`. Running it a second time is harmless. The file has no begin/commit on purpose, so a dry run
-- can roll it back. It gives up after waiting 5 s for a lock. It needs migrations 07 (progress_photo_can_read) and 16 (notifications).
-- Tested on a throwaway local Postgres only: scripts/db-tests/meal-logs.mjs.
-- Rollback: sqlmigrationfiles/rollback/2026-12-28_24_meal_logs.rollback.sql (it keeps a private copy of what was written).

set local lock_timeout = '5s';

-- 1. The shape of the foods and of the planned meal. False, never an error, for anything else: a step that casts comes after the one that
--    says it can. Every field is there, also when it is null.
create or replace function public.meal_items_ok(items jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $function$
declare
  item jsonb;
  base jsonb;
  field text;
begin
  if items is null then return true; end if;
  if jsonb_typeof(items) <> 'array' then return false; end if;
  if jsonb_array_length(items) not between 1 and 40 then return false; end if;
  for item in select value from jsonb_array_elements(items) loop
    if jsonb_typeof(item) <> 'object' or char_length(item::text) > 3000 then return false; end if;

    if item->'typed' = 'true'::jsonb then
      -- A food the client typed in: a name and its own numbers for all of it.
      if jsonb_typeof(item->'name') is distinct from 'string' or item->>'name' !~ '\S' or char_length(item->>'name') > 80 then return false; end if;
      if jsonb_typeof(item->'calories') is distinct from 'number' then return false; end if;
      if (item->>'calories')::numeric not between 0 and 5000 then return false; end if;
      foreach field in array array['protein', 'carbs', 'fats'] loop
        if coalesce(jsonb_typeof(item->field), 'missing') not in ('null', 'number') then return false; end if;
        if (item->>field)::numeric not between 0 and 1000 then return false; end if;
      end loop;
      continue;
    end if;

    -- A food of the list, as a meal plan has it (MealItem): the amount, and a copy of the food's values.
    foreach field in array array['food_id', 'food_name', 'unit'] loop
      if jsonb_typeof(item->field) is distinct from 'string' or item->>field !~ '\S' or char_length(item->>field) > 200 then return false; end if;
    end loop;
    foreach field in array array['quantity', 'unit_base_amount'] loop
      if jsonb_typeof(item->field) is distinct from 'number' then return false; end if;
      if (item->>field)::numeric <= 0 then return false; end if;
    end loop;
    if (item->>'quantity')::numeric > 9999 then return false; end if;
    -- These may be left out.
    if coalesce(jsonb_typeof(item->'unit_plural'), 'null') not in ('null', 'string') then return false; end if;
    foreach field in array array['unit_grams', 'unit_step'] loop
      if coalesce(jsonb_typeof(item->field), 'null') not in ('null', 'number') then return false; end if;
    end loop;
    base := item->'base';
    if jsonb_typeof(base) is distinct from 'object' then return false; end if;
    if jsonb_typeof(base->'serving_unit') is distinct from 'string' then return false; end if;
    foreach field in array array['serving_size', 'calories', 'protein', 'carbs', 'fats'] loop
      if jsonb_typeof(base->field) is distinct from 'number' then return false; end if;
      if (base->>field)::numeric < 0 then return false; end if;
    end loop;
    if (base->>'serving_size')::numeric = 0 then return false; end if;
  end loop;
  return true;
end;
$function$;
comment on function public.meal_items_ok(jsonb) is
  'Whether the foods of a logged meal have the shape both apps rely on: foods of the list with an amount, or typed foods. True for null.';

create or replace function public.meal_planned_ok(planned jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $function$
declare
  day jsonb;
  field text;
begin
  if planned is null then return true; end if;
  if jsonb_typeof(planned) <> 'object' then return false; end if;
  -- This is about fields nobody knows.
  if char_length((planned - 'description' - 'items')::text) > 1000 then return false; end if;
  if coalesce(jsonb_typeof(planned->'description'), 'missing') not in ('null', 'string') or char_length(planned->>'description') > 5000 then return false; end if;
  foreach field in array array['calories', 'protein', 'carbs', 'fats'] loop
    if coalesce(jsonb_typeof(planned->field), 'missing') not in ('null', 'number') then return false; end if;
    if (planned->>field)::numeric not between 0 and 20000 then return false; end if;
  end loop;
  if coalesce(jsonb_typeof(planned->'items'), 'missing') <> 'null' and not (planned ? 'items' and public.meal_items_ok(planned->'items')) then return false; end if;
  -- The whole day's plan: how many meals it has, and its targets.
  day := planned->'day';
  if jsonb_typeof(day) is distinct from 'object' then return false; end if;
  if jsonb_typeof(day->'meals') is distinct from 'number' then return false; end if;
  if (day->>'meals')::numeric not between 1 and 5 or (day->>'meals')::numeric <> trunc((day->>'meals')::numeric) then return false; end if;
  foreach field in array array['calories', 'protein'] loop
    if coalesce(jsonb_typeof(day->field), 'missing') not in ('null', 'number') then return false; end if;
    if (day->>field)::numeric not between 0 and 100000 then return false; end if;
  end loop;
  return true;
end;
$function$;
comment on function public.meal_planned_ok(jsonb) is
  'Whether the copy of a planned meal that a logged meal keeps has the shape both apps rely on. True for null: no plan.';
-- Those who write a meal need them: the checks on the table run as them. So does the server, when it notes that a photo is gone.
revoke execute on function public.meal_items_ok(jsonb), public.meal_planned_ok(jsonb) from public, anon;
grant execute on function public.meal_items_ok(jsonb), public.meal_planned_ok(jsonb) to authenticated, service_role;

-- 2. The logged meals.
create table if not exists public.meal_logs (
  id uuid primary key,                       -- made on the phone, so sending it twice can't make two
  user_id uuid not null references public.users (id) on delete cascade,
  date date not null check (isfinite(date)),
  meal_type text not null check (meal_type in ('Breakfast', 'Mid Morning Snack', 'Lunch', 'Evening Snack', 'Dinner', 'Extra')),
  status text not null check (status in ('as_planned', 'other', 'skipped')),
  planned jsonb check (public.meal_planned_ok(planned)),   -- the meal as the client saw it; null without a plan and for Extra
  items jsonb check (public.meal_items_ok(items)),         -- what was eaten instead
  calories numeric(6,1) check (calories between 0 and 20000),
  protein numeric(5,1) check (protein between 0 and 2000),
  carbs numeric(5,1) check (carbs between 0 and 2000),
  fats numeric(5,1) check (fats between 0 and 2000),
  photo text check (char_length(photo) <= 200 and split_part(photo, '/', 1) = user_id::text),
  photo_removed_at timestamptz,
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, date, meal_type),
  check (status <> 'as_planned' or (planned is not null and items is null)),
  check (status <> 'skipped' or (items is null and coalesce(calories, 0) = 0)),
  check (status <> 'other' or items is not null or photo is not null),
  check (meal_type <> 'Extra' or (status = 'other' and planned is null))
);
comment on table public.meal_logs is 'What a client ate, one row for each day and meal. Only the client writes it.';
comment on column public.meal_logs.planned is 'A copy of the planned meal as the client saw it, with the whole day''s plan in "day". Once it is there it can''t be changed, so a later plan can''t rewrite it.';
comment on column public.meal_logs.items is 'What was eaten instead: foods of the list in the shape of meal_plans.items, or typed foods {"typed": true, "name", "calories", "protein", "carbs", "fats"}.';
comment on column public.meal_logs.calories is 'Empty when it isn''t known, never 0. The same for protein, carbs and fats.';
comment on column public.meal_logs.photo is 'The file''s name in the private bucket meal_photos. It stays after the file is deleted.';
comment on column public.meal_logs.photo_removed_at is 'When the server deleted the photo, 60 days after the meal.';

-- 3. The replies.
create table if not exists public.meal_replies (
  meal_log_id uuid primary key references public.meal_logs (id) on delete cascade,
  client_id uuid not null references public.users (id) on delete cascade,
  coach_id uuid default auth.uid() references public.users (id) on delete set null,
  liked boolean not null default false,
  body text check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (liked or body is not null)
);
create index if not exists meal_replies_client_idx on public.meal_replies (client_id);
comment on table public.meal_replies is 'The coach''s like and words under a logged meal. The client reads them, and only their coach writes them.';

-- 4. Who may do what.
alter table public.meal_logs enable row level security;
alter table public.meal_replies enable row level security;
revoke all on public.meal_logs, public.meal_replies from anon, authenticated;
grant select, insert, delete on public.meal_logs to authenticated;
-- A correction changes what was eaten, never whose meal it was, or which.
grant update (status, planned, items, calories, protein, carbs, fats, photo, note) on public.meal_logs to authenticated;
grant select, insert, update, delete on public.meal_replies to authenticated;
grant select, update (photo_removed_at) on public.meal_logs to service_role;

drop policy if exists "read: owner, coach, admin" on public.meal_logs;
drop policy if exists "insert: owner" on public.meal_logs;
drop policy if exists "update: owner" on public.meal_logs;
drop policy if exists "delete: owner, without a reply" on public.meal_logs;
create policy "read: owner, coach, admin" on public.meal_logs for select to authenticated
  using (user_id = (select auth.uid()) or public.is_coach_of(user_id) or (select public.is_admin()));
create policy "insert: owner" on public.meal_logs for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "update: owner" on public.meal_logs for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "delete: owner, without a reply" on public.meal_logs for delete to authenticated
  using (user_id = (select auth.uid()) and not exists (select 1 from public.meal_replies r where r.meal_log_id = meal_logs.id));

drop policy if exists "read: owner, coach, admin" on public.meal_replies;
drop policy if exists "insert: coach, as themselves" on public.meal_replies;
drop policy if exists "update: coach, as themselves" on public.meal_replies;
drop policy if exists "delete: coach" on public.meal_replies;
create policy "read: owner, coach, admin" on public.meal_replies for select to authenticated
  using (client_id = (select auth.uid()) or public.is_coach_of(client_id) or (select public.is_admin()));
create policy "insert: coach, as themselves" on public.meal_replies for insert to authenticated
  with check (public.is_coach_of(client_id) and coach_id = (select auth.uid())
    and exists (select 1 from public.meal_logs l where l.id = meal_replies.meal_log_id and l.user_id = meal_replies.client_id));
-- A new coach may edit the reply of the one before them; it is theirs from then on.
create policy "update: coach, as themselves" on public.meal_replies for update to authenticated
  using (public.is_coach_of(client_id))
  with check (public.is_coach_of(client_id) and coach_id = (select auth.uid())
    and exists (select 1 from public.meal_logs l where l.id = meal_replies.meal_log_id and l.user_id = meal_replies.client_id));
create policy "delete: coach" on public.meal_replies for delete to authenticated
  using (public.is_coach_of(client_id));

-- 5. The photos. There is no rule for an update, so nobody can put another picture under a name.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('meal_photos', 'meal_photos', false, 1048576, array['image/jpeg', 'image/webp']) on conflict (id) do nothing;
drop policy if exists "Meal photos: owner, coach, admin read" on storage.objects;
drop policy if exists "Meal photos: owner uploads to own folder" on storage.objects;
drop policy if exists "Meal photos: owner deletes own files" on storage.objects;
create policy "Meal photos: owner, coach, admin read" on storage.objects for select to authenticated
  using (bucket_id = 'meal_photos' and public.progress_photo_can_read(name));
create policy "Meal photos: owner uploads to own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'meal_photos' and split_part(name, '/', 1) = (select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/[0-9]{4}-[0-9]{2}-[0-9]{2}/[a-z_]+_[0-9]+\.(jpg|webp)$');
create policy "Meal photos: owner deletes own files" on storage.objects for delete to authenticated
  using (bucket_id = 'meal_photos' and split_part(name, '/', 1) = (select auth.uid())::text);

-- 6. Rules for a row.
create or replace function public.meal_logs_guard()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.photo_removed_at := null;
    return new;
  end if;
  if old.planned is not null then new.planned := old.planned; end if;
  if new.photo is distinct from old.photo then new.photo_removed_at := null; end if;
  return new;
end;
$function$;
create or replace trigger meal_logs_guard before insert or update on public.meal_logs
  for each row execute function public.meal_logs_guard();

create or replace function public.meal_replies_touch()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  new.updated_at := now();
  return new;
end;
$function$;
create or replace trigger meal_replies_touch before update on public.meal_replies
  for each row execute function public.meal_replies_touch();

-- 7. Each client's last day with a meal since then. Runs as the caller: the policies above decide whose meals count.
create or replace function public.recent_meals(p_clients uuid[], p_since date)
returns table (user_id uuid, date date)
language sql
stable
security invoker
set search_path = ''
as $function$
  select l.user_id, max(l.date) from public.meal_logs l where l.user_id = any (p_clients) and l.date >= p_since group by l.user_id;
$function$;
comment on function public.recent_meals(uuid[], date) is 'Each of these clients'' last day with a logged meal since a day. One row per client, so a page needn''t read several meals a day for each.';
revoke execute on function public.recent_meals(uuid[], date) from public, anon;
grant execute on function public.recent_meals(uuid[], date) to authenticated;

-- 8. What the nightly cleaning deletes, the oldest first: photos of meals of more than 60 days ago, and files older than 2 days that no
--    meal names (a meal that was never sent, or a photo that was changed). Not a file that a newer meal names too.
create or replace function public.meal_photos_to_remove(p_limit integer)
returns table (name text)
language sql
stable
security definer
set search_path = ''
as $function$
  select o.name
  from storage.objects o
  where o.bucket_id = 'meal_photos'
    and not exists (select 1 from public.meal_logs l where l.photo = o.name and l.date >= (now() at time zone 'UTC')::date - 60)
    and (o.created_at < now() - interval '2 days' or exists (select 1 from public.meal_logs l where l.photo = o.name))
  order by o.created_at, o.name
  limit p_limit;
$function$;
comment on function public.meal_photos_to_remove(integer) is 'The files of the bucket meal_photos that are due to be deleted. Only for the server function clean-meal-photos.';
revoke execute on function public.meal_photos_to_remove(integer) from public, anon, authenticated;
grant execute on function public.meal_photos_to_remove(integer) to service_role;

-- 9. Alerts. An alert is only sent once: its key says what it is about.
create or replace function public.notify_coach_meal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  today date := (now() at time zone 'UTC')::date;
begin
  if new.photo is null and new.status <> 'other' and coalesce(new.note, '') !~ '\S' then return null; end if;
  -- Old news is none. A client's day can be one ahead of this one: early in the morning, India is.
  if new.date not between today - 2 and today + 1 then return null; end if;
  insert into public.notifications (user_id, kind, title, data, dedupe_key)
  select u.coach_id, 'meals_logged', coalesce(nullif(btrim(u.full_name), ''), 'A client') || ' logged meals',
         jsonb_build_object('client_id', u.id, 'url', '/clients/' || u.id || '/nutrition?day=' || new.date),
         'meals:' || u.id || ':' || new.date
  from public.users u where u.id = new.user_id and u.coach_id is not null
  on conflict (dedupe_key) do nothing;
  return null;
end;
$function$;
create or replace trigger notify_coach_meal after insert or update on public.meal_logs
  for each row execute function public.notify_coach_meal();

create or replace function public.notify_client_meal_reply()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.body is null or (tg_op = 'UPDATE' and old.body is not null) then return null; end if;
  insert into public.notifications (user_id, kind, title, data, dedupe_key)
  select new.client_id, 'meal_reply',
         'Your coach replied about ' || case l.meal_type when 'Breakfast' then 'your breakfast' when 'Mid Morning Snack' then 'your mid-morning snack'
           when 'Lunch' then 'your lunch' when 'Evening Snack' then 'your evening snack' when 'Dinner' then 'your dinner' else 'a meal' end,
         jsonb_build_object('url', '/nutrition', 'day', l.date, 'meal_log_id', l.id), 'meal-reply:' || l.id
  from public.meal_logs l where l.id = new.meal_log_id
  on conflict (dedupe_key) do nothing;
  return null;
end;
$function$;
create or replace trigger notify_client_meal_reply after insert or update on public.meal_replies
  for each row execute function public.notify_client_meal_reply();

-- A trigger function is not an API endpoint.
revoke execute on function public.meal_logs_guard(), public.meal_replies_touch(), public.notify_coach_meal(), public.notify_client_meal_reply()
  from public, anon, authenticated;

-- Checks after applying: docs/review/2026-12-28-migration-24-meal-logs-runbook.md, step 4.

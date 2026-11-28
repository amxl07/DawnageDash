-- Notifications: one inbox table for coaches (dashboard bell) and clients (push via Expo).
-- The database decides what to send (triggers + pg_cron); pg_net delivers to Expo's push API.
-- No Edge Function or secret key is needed: Expo's send endpoint takes push tokens only.
set local lock_timeout = '5s';

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null default '',
  data jsonb not null default '{}',
  dedupe_key text unique,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  push_status text not null default 'pending' check (push_status in ('pending', 'sent', 'no_device', 'skipped'))
);
create index if not exists notifications_user_recent_idx on public.notifications (user_id, created_at desc);
create index if not exists notifications_push_pending_idx on public.notifications (created_at) where push_status = 'pending';
alter table public.notifications enable row level security;
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated; -- recipients can only mark as read
create policy "recipient reads" on public.notifications for select to authenticated using (user_id = (select auth.uid()));
create policy "recipient marks read" on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter publication supabase_realtime add table public.notifications;

-- Expo push tokens, written only through the RPCs below (a device moves to whoever signs in on it).
create table if not exists public.push_tokens (
  token text primary key,
  user_id uuid not null references public.users (id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  timezone text,
  updated_at timestamptz not null default now()
);
create index if not exists push_tokens_user_idx on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;
revoke all on public.push_tokens from anon, authenticated;

create table if not exists public.push_batches (
  request_id bigint primary key,
  tokens text[] not null,
  created_at timestamptz not null default now()
);
alter table public.push_batches enable row level security;
revoke all on public.push_batches from anon, authenticated;

create or replace function public.register_push_token(p_token text, p_platform text, p_timezone text default null)
 returns void language plpgsql security definer set search_path to ''
as $function$
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if p_token !~ '^ExponentPushToken\[[A-Za-z0-9_-]+\]$' or p_platform not in ('ios', 'android') then
    raise exception 'Invalid push token' using errcode = '22023';
  end if;
  insert into public.push_tokens (token, user_id, platform, timezone) values (p_token, auth.uid(), p_platform, left(p_timezone, 64))
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform,
    timezone = excluded.timezone, updated_at = now();
end;
$function$;

create or replace function public.unregister_push_token(p_token text)
 returns void language sql security definer set search_path to ''
as $function$
  delete from public.push_tokens where token = p_token and user_id = auth.uid();
$function$;

revoke execute on function public.register_push_token(text, text, text), public.unregister_push_token(text) from public, anon;
grant execute on function public.register_push_token(text, text, text), public.unregister_push_token(text) to authenticated;

-- Event: a client's weekly check-in arrives -> their coach.
create or replace function public.notify_coach_weekly_check_in()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  insert into public.notifications (user_id, kind, title, data, dedupe_key)
  select u.coach_id, 'weekly_check_in', coalesce(nullif(u.full_name, ''), 'A client') || ' sent their weekly check-in',
         jsonb_build_object('client_id', u.id, 'url', '/coach/clients'), 'weekly:' || new.id
  from public.users u where u.id = new.user_id and u.coach_id is not null
  on conflict (dedupe_key) do nothing;
  return null;
end;
$function$;
create or replace trigger notify_coach_weekly_check_in after insert on public.weekly_check_ins
  for each row execute function public.notify_coach_weekly_check_in();

-- Event: a coach or admin changes a client's plan -> the client (at most once a day).
create or replace function public.notify_client_plan_updated()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  if auth.uid() is null or auth.uid() = new.user_id then return null; end if;
  insert into public.notifications (user_id, kind, title, body, data, dedupe_key)
  values (new.user_id, 'plan_updated', 'Your coach updated your plan', 'Open Dawnage to see what changed.',
          jsonb_build_object('url', '/plans'), 'plan:' || new.user_id || ':' || current_date)
  on conflict (dedupe_key) do nothing;
  return null;
end;
$function$;
create or replace trigger notify_client_plan_updated after insert or update on public.workout_plans
  for each row execute function public.notify_client_plan_updated();
create or replace trigger notify_client_plan_updated after insert or update on public.meal_plans
  for each row execute function public.notify_client_plan_updated();

-- Daily: coach digests of silent clients and packages about to end.
create or replace function public.enqueue_coach_alerts()
 returns integer language plpgsql security definer set search_path to ''
as $function$
declare inserted integer;
begin
  with clients as (
    select u.id, u.coach_id,
           (u.package_start_date + make_interval(months => u.package_duration))::date as package_end,
           (select max(d.date) from public.daily_check_ins d where d.user_id = u.id) as last_check_in
    from public.users u where u.role = 'client' and u.coach_id is not null
  ), silent as (
    select coach_id, count(*) as n, jsonb_agg(id) as ids from clients
    where last_check_in < current_date - 3 and (package_end is null or package_end >= current_date)
    group by coach_id
  ), ending as (
    select coach_id, count(*) as n, jsonb_agg(id) as ids from clients
    where package_end between current_date and current_date + 7
    group by coach_id
  ), added as (
    insert into public.notifications (user_id, kind, title, data, dedupe_key)
    select coach_id, 'clients_silent',
           n || case when n = 1 then ' client hasn''t' else ' clients haven''t' end || ' checked in for 3+ days',
           jsonb_build_object('client_ids', ids, 'url', '/coach/clients'), 'silent:' || coach_id || ':' || current_date
    from silent
    union all
    select coach_id, 'packages_ending',
           n || case when n = 1 then ' client package ends' else ' client packages end' end || ' within 7 days',
           jsonb_build_object('client_ids', ids, 'url', '/coach/clients'), 'ending:' || coach_id || ':' || to_char(current_date, 'IYYY-IW')
    from ending
    on conflict (dedupe_key) do nothing
    returning 1
  )
  select count(*) into inserted from added;
  return inserted;
end;
$function$;

-- Every minute: send pending notifications to the recipients' devices (Expo: max 100 per request).
-- ponytail: one request per minute (100 messages); add a loop if a minute ever has more.
create or replace function public.dispatch_push()
 returns integer language plpgsql security definer set search_path to ''
as $function$
declare messages jsonb; tokens text[]; ids uuid[]; request bigint;
begin
  update public.notifications n set push_status = 'skipped'
  where n.push_status = 'pending' and n.created_at < now() - interval '1 day';
  update public.notifications n set push_status = 'no_device'
  where n.push_status = 'pending' and not exists (select 1 from public.push_tokens t where t.user_id = n.user_id);
  with due as (
    select n.id, n.title, n.body, n.data, t.token
    from public.notifications n join public.push_tokens t on t.user_id = n.user_id
    where n.push_status = 'pending'
    order by n.created_at, n.id, t.token
    limit 100
  )
  select jsonb_agg(jsonb_build_object('to', token, 'title', title, 'body', body, 'data', data, 'sound', 'default') order by id, token),
         array_agg(token order by id, token), array_agg(distinct id)
  into messages, tokens, ids from due;
  if messages is null then return 0; end if;
  select net.http_post(url := 'https://exp.host/--/api/v2/push/send', body := messages,
    headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb) into request;
  insert into public.push_batches (request_id, tokens) values (request, tokens);
  update public.notifications set push_status = 'sent' where id = any (ids);
  return jsonb_array_length(messages);
end;
$function$;

-- Every 5 minutes: drop tokens Expo reports as uninstalled (ticket order matches the message order).
create or replace function public.process_push_tickets()
 returns integer language plpgsql security definer set search_path to ''
as $function$
declare batch record; ticket jsonb; idx integer; removed integer := 0;
begin
  for batch in
    select b.request_id, b.tokens, r.status_code, r.content
    from public.push_batches b join net._http_response r on r.id = b.request_id
  loop
    begin
      if batch.status_code = 200 then
        idx := 0;
        for ticket in select value from jsonb_array_elements(batch.content::jsonb -> 'data') loop
          idx := idx + 1;
          if ticket -> 'details' ->> 'error' = 'DeviceNotRegistered' then
            delete from public.push_tokens where token = batch.tokens[idx];
            removed := removed + 1;
          end if;
        end loop;
      end if;
    exception when others then null; -- unreadable response: nothing to clean up
    end;
    delete from public.push_batches where request_id = batch.request_id;
  end loop;
  delete from public.push_batches where created_at < now() - interval '1 day';
  return removed;
end;
$function$;

revoke execute on function public.enqueue_coach_alerts(), public.dispatch_push(), public.process_push_tickets(),
  public.notify_coach_weekly_check_in(), public.notify_client_plan_updated() from public, anon, authenticated;

-- Schedules (UTC). 02:30 UTC = 08:00 in India, where most clients are.
select cron.schedule('push-dispatch', '* * * * *', 'select public.dispatch_push()');
select cron.schedule('push-tickets', '*/5 * * * *', 'select public.process_push_tickets()');
select cron.schedule('coach-alerts', '30 2 * * *', 'select public.enqueue_coach_alerts()');
select cron.schedule('housekeeping', '15 3 * * *', $job$
  delete from public.notifications where created_at < now() - interval '90 days';
  delete from cron.job_run_details where end_time < now() - interval '7 days';
$job$);

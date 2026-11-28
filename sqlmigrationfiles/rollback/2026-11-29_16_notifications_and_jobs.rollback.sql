-- Stops all jobs and removes notifications. pg_net/pg_cron extensions are left installed (harmless).
select cron.unschedule(jobname) from cron.job where jobname in ('push-dispatch', 'push-tickets', 'coach-alerts', 'housekeeping');
drop trigger if exists notify_coach_weekly_check_in on public.weekly_check_ins;
drop trigger if exists notify_client_plan_updated on public.workout_plans;
drop trigger if exists notify_client_plan_updated on public.meal_plans;
drop function if exists public.notify_coach_weekly_check_in(), public.notify_client_plan_updated(),
  public.enqueue_coach_alerts(), public.dispatch_push(), public.process_push_tickets(),
  public.register_push_token(text, text, text), public.unregister_push_token(text);
alter publication supabase_realtime drop table public.notifications;
drop table if exists public.push_batches, public.push_tokens, public.notifications;

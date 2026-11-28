-- One permissive policy per table and action, same meaning as before (scripts/db-tests/permissions.mjs).
-- auth.uid() and is_admin() are wrapped in (select ...) so Postgres evaluates them once per query,
-- not once per row (Supabase advisor 0003/0006). anon has no table privileges since migration 12.
set local lock_timeout = '5s';

do $drop$
declare r record;
begin
  for r in select tablename, policyname from pg_policies where schemaname = 'public' and tablename = any (array[
    'users', 'daily_check_ins', 'body_measurements', 'user_goals', 'progress_photos', 'weekly_check_ins',
    'weekly_progress_photos', 'workout_logs', 'workout_plans', 'meal_plans', 'onboarding_questionnaire',
    'coach_client_history', 'workout_templates', 'meal_templates', 'client_payments', 'coach_commissions',
    'coach_payouts', 'payment_transactions'])
  loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $drop$;

-- users
create policy "read: self, own or unassigned clients (coach), admin" on public.users for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin())
    or (role = 'client' and (coach_id = (select auth.uid()) or coach_id is null) and (select public.is_coach())));
create policy "insert: own profile" on public.users for insert to authenticated
  with check (id = (select auth.uid()));
create policy "update: self, own or unassigned clients (coach), admin" on public.users for update to authenticated
  using (id = (select auth.uid()) or (select public.is_admin())
    or (role = 'client' and (coach_id = (select auth.uid()) or coach_id is null) and (select public.is_coach())))
  with check (id = (select auth.uid()) or (select public.is_admin())
    or (role = 'client' and (coach_id = (select auth.uid()) or coach_id is null) and (select public.is_coach())));

-- Client-owned records: owner writes; owner, their coach and admins read.
create policy "read: owner, coach, admin" on public.daily_check_ins for select to authenticated
  using (user_id = (select auth.uid()) or public.is_coach_of(user_id) or (select public.is_admin()));
create policy "insert: owner" on public.daily_check_ins for insert to authenticated with check (user_id = (select auth.uid()));
create policy "update: owner" on public.daily_check_ins for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "delete: owner" on public.daily_check_ins for delete to authenticated using (user_id = (select auth.uid()));

create policy "read: owner, coach, admin" on public.body_measurements for select to authenticated
  using (user_id = (select auth.uid()) or public.is_coach_of(user_id) or (select public.is_admin()));
create policy "insert: owner" on public.body_measurements for insert to authenticated with check (user_id = (select auth.uid()));
create policy "update: owner" on public.body_measurements for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "delete: owner" on public.body_measurements for delete to authenticated using (user_id = (select auth.uid()));

create policy "read: owner, coach, admin" on public.user_goals for select to authenticated
  using (user_id = (select auth.uid()) or public.is_coach_of(user_id) or (select public.is_admin()));
create policy "insert: owner" on public.user_goals for insert to authenticated with check (user_id = (select auth.uid()));
create policy "update: owner" on public.user_goals for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "delete: owner" on public.user_goals for delete to authenticated using (user_id = (select auth.uid()));

create policy "read: owner, admin" on public.progress_photos for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy "insert: owner" on public.progress_photos for insert to authenticated with check (user_id = (select auth.uid()));
create policy "update: owner" on public.progress_photos for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "delete: owner" on public.progress_photos for delete to authenticated using (user_id = (select auth.uid()));

create policy "read: owner, coach, admin" on public.weekly_check_ins for select to authenticated
  using (user_id = (select auth.uid()) or public.is_coach_of(user_id) or (select public.is_admin()));
create policy "insert: owner" on public.weekly_check_ins for insert to authenticated with check (user_id = (select auth.uid()));
create policy "update: owner" on public.weekly_check_ins for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "read: owner, coach, admin" on public.weekly_progress_photos for select to authenticated
  using (user_id = (select auth.uid()) or public.is_coach_of(user_id) or (select public.is_admin()));
create policy "insert: owner" on public.weekly_progress_photos for insert to authenticated with check (user_id = (select auth.uid()));
create policy "update: owner" on public.weekly_progress_photos for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "delete: owner" on public.weekly_progress_photos for delete to authenticated using (user_id = (select auth.uid()));

create policy "read: owner, coach, admin" on public.onboarding_questionnaire for select to authenticated
  using (user_id = (select auth.uid()) or public.is_coach_of(user_id) or (select public.is_admin()));
create policy "insert: owner" on public.onboarding_questionnaire for insert to authenticated with check (user_id = (select auth.uid()));
create policy "update: owner" on public.onboarding_questionnaire for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Workout logs: the coach may also log and correct.
create policy "read: owner, coach, admin" on public.workout_logs for select to authenticated
  using (user_id = (select auth.uid()) or public.is_coach_of(user_id) or (select public.is_admin()));
create policy "insert: owner, coach" on public.workout_logs for insert to authenticated
  with check (user_id = (select auth.uid()) or public.is_coach_of(user_id));
create policy "update: owner, coach" on public.workout_logs for update to authenticated
  using (user_id = (select auth.uid()) or public.is_coach_of(user_id))
  with check (user_id = (select auth.uid()) or public.is_coach_of(user_id));
create policy "delete: owner, coach" on public.workout_logs for delete to authenticated
  using (user_id = (select auth.uid()) or public.is_coach_of(user_id));

-- Plans: clients read; their coach or an admin writes.
create policy "read: owner, coach, admin" on public.workout_plans for select to authenticated
  using (user_id = (select auth.uid()) or public.is_coach_of(user_id) or (select public.is_admin()));
create policy "insert: coach, admin" on public.workout_plans for insert to authenticated
  with check (public.is_coach_of(user_id) or (select public.is_admin()));
create policy "update: coach, admin" on public.workout_plans for update to authenticated
  using (public.is_coach_of(user_id) or (select public.is_admin()))
  with check (public.is_coach_of(user_id) or (select public.is_admin()));
create policy "delete: coach, admin" on public.workout_plans for delete to authenticated
  using (public.is_coach_of(user_id) or (select public.is_admin()));

create policy "read: owner, coach, admin" on public.meal_plans for select to authenticated
  using (user_id = (select auth.uid()) or public.is_coach_of(user_id) or (select public.is_admin()));
create policy "insert: coach, admin" on public.meal_plans for insert to authenticated
  with check (public.is_coach_of(user_id) or (select public.is_admin()));
create policy "update: coach, admin" on public.meal_plans for update to authenticated
  using (public.is_coach_of(user_id) or (select public.is_admin()))
  with check (public.is_coach_of(user_id) or (select public.is_admin()));
create policy "delete: coach, admin" on public.meal_plans for delete to authenticated
  using (public.is_coach_of(user_id) or (select public.is_admin()));

-- Coaching history
create policy "read: own coach entries, admin" on public.coach_client_history for select to authenticated
  using (coach_id = (select auth.uid()) or (select public.is_admin()));
create policy "insert: as yourself" on public.coach_client_history for insert to authenticated
  with check (coach_id = (select auth.uid()));

-- Templates: everyone signed in reads global ones; owners write their own; admins and
-- template editors write global ones.
create policy "read: global, own, admin" on public.workout_templates for select to authenticated
  using (coach_id is null or coach_id = (select auth.uid()) or (select public.is_admin()));
create policy "insert: own, or global if permitted" on public.workout_templates for insert to authenticated
  with check (coach_id = (select auth.uid()) or (coach_id is null and ((select public.is_admin())
    or (select u.can_edit_global_templates from public.users u where u.id = (select auth.uid())))));
create policy "update: own, or global if permitted" on public.workout_templates for update to authenticated
  using (coach_id = (select auth.uid()) or (coach_id is null and ((select public.is_admin())
    or (select u.can_edit_global_templates from public.users u where u.id = (select auth.uid())))))
  with check (coach_id = (select auth.uid()) or (coach_id is null and ((select public.is_admin())
    or (select u.can_edit_global_templates from public.users u where u.id = (select auth.uid())))));
create policy "delete: own, or global if permitted" on public.workout_templates for delete to authenticated
  using (coach_id = (select auth.uid()) or (coach_id is null and ((select public.is_admin())
    or (select u.can_edit_global_templates from public.users u where u.id = (select auth.uid())))));

create policy "read: global, own, admin" on public.meal_templates for select to authenticated
  using (coach_id is null or coach_id = (select auth.uid()) or (select public.is_admin()));
create policy "insert: own, or global if permitted" on public.meal_templates for insert to authenticated
  with check (coach_id = (select auth.uid()) or (coach_id is null and ((select public.is_admin())
    or (select u.can_edit_global_templates from public.users u where u.id = (select auth.uid())))));
create policy "update: own, or global if permitted" on public.meal_templates for update to authenticated
  using (coach_id = (select auth.uid()) or (coach_id is null and ((select public.is_admin())
    or (select u.can_edit_global_templates from public.users u where u.id = (select auth.uid())))))
  with check (coach_id = (select auth.uid()) or (coach_id is null and ((select public.is_admin())
    or (select u.can_edit_global_templates from public.users u where u.id = (select auth.uid())))));
create policy "delete: own, or global if permitted" on public.meal_templates for delete to authenticated
  using (coach_id = (select auth.uid()) or (coach_id is null and ((select public.is_admin())
    or (select u.can_edit_global_templates from public.users u where u.id = (select auth.uid())))));

-- Finance: admins only.
create policy "admins only" on public.client_payments for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admins only" on public.coach_commissions for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admins only" on public.coach_payouts for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "admins only" on public.payment_transactions for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

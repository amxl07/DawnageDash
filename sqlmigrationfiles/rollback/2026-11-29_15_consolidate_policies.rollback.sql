-- Restores the 85 policies that existed before migration 15 (generated from the live database).
set local lock_timeout = '5s';
do $drop$
declare r record;
begin
  for r in select tablename, policyname from pg_policies where schemaname = 'public' and tablename = any (array['users', 'daily_check_ins', 'body_measurements', 'user_goals', 'progress_photos', 'weekly_check_ins', 'weekly_progress_photos', 'workout_logs', 'workout_plans', 'meal_plans', 'onboarding_questionnaire', 'coach_client_history', 'workout_templates', 'meal_templates', 'client_payments', 'coach_commissions', 'coach_payouts', 'payment_transactions'])
  loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $drop$;
create policy "Admins can view all measurements" on public.body_measurements as PERMISSIVE for SELECT to public using (is_admin());
create policy "Users and Coaches can view measurements" on public.body_measurements as PERMISSIVE for SELECT to public using (((auth.uid() = user_id) OR is_coach_of(user_id)));
create policy "Users can delete own measurements" on public.body_measurements as PERMISSIVE for DELETE to public using ((auth.uid() = user_id));
create policy "Users can insert own measurements" on public.body_measurements as PERMISSIVE for INSERT to public with check ((auth.uid() = user_id));
create policy "Users can update own measurements" on public.body_measurements as PERMISSIVE for UPDATE to public using ((auth.uid() = user_id));
create policy "Users can view own measurements" on public.body_measurements as PERMISSIVE for SELECT to public using ((auth.uid() = user_id));
create policy admin_manage_client_payments on public.client_payments as PERMISSIVE for ALL to public using ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = 'admin'::text))))) with check ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = 'admin'::text)))));
create policy "Admins can view all history" on public.coach_client_history as PERMISSIVE for SELECT to public using (is_admin());
create policy "Coaches can insert own history" on public.coach_client_history as PERMISSIVE for INSERT to public with check ((coach_id = auth.uid()));
create policy "Coaches can view own history" on public.coach_client_history as PERMISSIVE for SELECT to public using ((coach_id = auth.uid()));
create policy admin_manage_coach_commissions on public.coach_commissions as PERMISSIVE for ALL to public using ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = 'admin'::text))))) with check ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = 'admin'::text)))));
create policy admin_manage_coach_payouts on public.coach_payouts as PERMISSIVE for ALL to public using ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = 'admin'::text))))) with check ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = 'admin'::text)))));
create policy "Admins can view all checkins" on public.daily_check_ins as PERMISSIVE for SELECT to public using (is_admin());
create policy "Users and Coaches can view checkins" on public.daily_check_ins as PERMISSIVE for SELECT to public using (((auth.uid() = user_id) OR is_coach_of(user_id)));
create policy "Users can delete own check-ins" on public.daily_check_ins as PERMISSIVE for DELETE to public using ((auth.uid() = user_id));
create policy "Users can insert own check-ins" on public.daily_check_ins as PERMISSIVE for INSERT to public with check ((auth.uid() = user_id));
create policy "Users can insert own checkins" on public.daily_check_ins as PERMISSIVE for INSERT to public with check ((auth.uid() = user_id));
create policy "Users can update own check-ins" on public.daily_check_ins as PERMISSIVE for UPDATE to public using ((auth.uid() = user_id));
create policy "Users can update own checkins" on public.daily_check_ins as PERMISSIVE for UPDATE to public using ((auth.uid() = user_id));
create policy "Users can view own check-ins" on public.daily_check_ins as PERMISSIVE for SELECT to public using ((auth.uid() = user_id));
create policy "Admins can manage all meal plans" on public.meal_plans as PERMISSIVE for ALL to authenticated using (is_admin()) with check (is_admin());
create policy "Admins can view all meal plans" on public.meal_plans as PERMISSIVE for SELECT to public using (is_admin());
create policy "Coaches manage their clients' meal plans" on public.meal_plans as PERMISSIVE for ALL to authenticated using (is_coach_of(user_id)) with check (is_coach_of(user_id));
create policy "Users and Coaches can view meal plans" on public.meal_plans as PERMISSIVE for SELECT to public using (((auth.uid() = user_id) OR is_coach_of(user_id)));
create policy "Users can view own meal plans" on public.meal_plans as PERMISSIVE for SELECT to public using ((auth.uid() = user_id));
create policy "Admins can read all meal templates" on public.meal_templates as PERMISSIVE for SELECT to public using (is_admin());
create policy "Anyone can read global meal templates" on public.meal_templates as PERMISSIVE for SELECT to public using ((coach_id IS NULL));
create policy "Authorized users can delete meal templates" on public.meal_templates as PERMISSIVE for DELETE to public using (((coach_id = auth.uid()) OR ((coach_id IS NULL) AND (is_admin() OR ( SELECT users.can_edit_global_templates
   FROM users
  WHERE (users.id = auth.uid()))))));
create policy "Authorized users can insert meal templates" on public.meal_templates as PERMISSIVE for INSERT to public with check (((coach_id = auth.uid()) OR ((coach_id IS NULL) AND (is_admin() OR ( SELECT users.can_edit_global_templates
   FROM users
  WHERE (users.id = auth.uid()))))));
create policy "Authorized users can update meal templates" on public.meal_templates as PERMISSIVE for UPDATE to public using (((coach_id = auth.uid()) OR ((coach_id IS NULL) AND (is_admin() OR ( SELECT users.can_edit_global_templates
   FROM users
  WHERE (users.id = auth.uid()))))));
create policy "Coaches can read own meal templates" on public.meal_templates as PERMISSIVE for SELECT to public using ((coach_id = auth.uid()));
create policy "Admins can view all questionnaires" on public.onboarding_questionnaire as PERMISSIVE for SELECT to public using (is_admin());
create policy "Coaches can view their clients questionnaires" on public.onboarding_questionnaire as PERMISSIVE for SELECT to public using (((auth.uid() = user_id) OR (EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = onboarding_questionnaire.user_id) AND (users.coach_id = auth.uid()))))));
create policy "Users can insert their own questionnaire" on public.onboarding_questionnaire as PERMISSIVE for INSERT to public with check ((auth.uid() = user_id));
create policy "Users can update their own questionnaire" on public.onboarding_questionnaire as PERMISSIVE for UPDATE to public using ((auth.uid() = user_id));
create policy admin_manage_payment_transactions on public.payment_transactions as PERMISSIVE for ALL to public using ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = 'admin'::text))))) with check ((EXISTS ( SELECT 1
   FROM users
  WHERE ((users.id = auth.uid()) AND (users.role = 'admin'::text)))));
create policy "Admins can view all progress photos" on public.progress_photos as PERMISSIVE for SELECT to public using (is_admin());
create policy "Users can delete own photos" on public.progress_photos as PERMISSIVE for DELETE to public using ((auth.uid() = user_id));
create policy "Users can insert own photos" on public.progress_photos as PERMISSIVE for INSERT to public with check ((auth.uid() = user_id));
create policy "Users can update own photos" on public.progress_photos as PERMISSIVE for UPDATE to public using ((auth.uid() = user_id));
create policy "Users can view own photos" on public.progress_photos as PERMISSIVE for SELECT to public using ((auth.uid() = user_id));
create policy "Admins can view all goals" on public.user_goals as PERMISSIVE for SELECT to public using (is_admin());
create policy "Users and Coaches can view goals" on public.user_goals as PERMISSIVE for SELECT to public using (((auth.uid() = user_id) OR is_coach_of(user_id)));
create policy "Users can delete own goals" on public.user_goals as PERMISSIVE for DELETE to public using ((auth.uid() = user_id));
create policy "Users can insert own goals" on public.user_goals as PERMISSIVE for INSERT to public with check ((auth.uid() = user_id));
create policy "Users can manage own goals" on public.user_goals as PERMISSIVE for ALL to public using ((auth.uid() = user_id));
create policy "Users can update own goals" on public.user_goals as PERMISSIVE for UPDATE to public using ((auth.uid() = user_id));
create policy "Users can view own goals" on public.user_goals as PERMISSIVE for SELECT to public using ((auth.uid() = user_id));
create policy "Admins can update all users" on public.users as PERMISSIVE for UPDATE to authenticated using (is_admin()) with check (is_admin());
create policy "Admins can view all users" on public.users as PERMISSIVE for SELECT to public using (is_admin());
create policy "Coaches can update own and unassigned clients" on public.users as PERMISSIVE for UPDATE to authenticated using (((role = 'client'::text) AND ((coach_id = ( SELECT auth.uid() AS uid)) OR (coach_id IS NULL)) AND is_coach())) with check (((role = 'client'::text) AND ((coach_id = ( SELECT auth.uid() AS uid)) OR (coach_id IS NULL)) AND is_coach()));
create policy "Coaches can view own and unassigned clients" on public.users as PERMISSIVE for SELECT to authenticated using (((role = 'client'::text) AND ((coach_id = ( SELECT auth.uid() AS uid)) OR (coach_id IS NULL)) AND is_coach()));
create policy "Users can insert own profile" on public.users as PERMISSIVE for INSERT to public with check ((auth.uid() = id));
create policy "Users can update own data" on public.users as PERMISSIVE for UPDATE to public using ((auth.uid() = id)) with check ((auth.uid() = id));
create policy "Users can update own profile" on public.users as PERMISSIVE for UPDATE to public using ((auth.uid() = id)) with check ((auth.uid() = id));
create policy "Users can view own data" on public.users as PERMISSIVE for SELECT to public using ((auth.uid() = id));
create policy "Users can view own profile" on public.users as PERMISSIVE for SELECT to public using ((auth.uid() = id));
create policy "Admins can view all weekly checkins" on public.weekly_check_ins as PERMISSIVE for SELECT to public using (is_admin());
create policy "Coaches can view assigned clients weekly check-ins" on public.weekly_check_ins as PERMISSIVE for SELECT to public using ((auth.uid() IN ( SELECT users.coach_id
   FROM users
  WHERE (users.id = weekly_check_ins.user_id))));
create policy "Users can insert their own weekly check-ins" on public.weekly_check_ins as PERMISSIVE for INSERT to public with check ((auth.uid() = user_id));
create policy "Users can update their own weekly check-ins" on public.weekly_check_ins as PERMISSIVE for UPDATE to public using ((auth.uid() = user_id));
create policy "Users can view their own weekly check-ins" on public.weekly_check_ins as PERMISSIVE for SELECT to public using ((auth.uid() = user_id));
create policy "Admins can view all weekly progress photos" on public.weekly_progress_photos as PERMISSIVE for SELECT to public using (is_admin());
create policy "Coaches can view client progress photos" on public.weekly_progress_photos as PERMISSIVE for SELECT to public using (is_coach_of(user_id));
create policy "Users can manage own weekly progress photos" on public.weekly_progress_photos as PERMISSIVE for ALL to authenticated using ((( SELECT auth.uid() AS uid) = user_id)) with check ((( SELECT auth.uid() AS uid) = user_id));
create policy "Admins can view all workout logs" on public.workout_logs as PERMISSIVE for SELECT to public using (is_admin());
create policy "Users and Coaches can delete workout logs" on public.workout_logs as PERMISSIVE for DELETE to public using (((auth.uid() = user_id) OR is_coach_of(user_id)));
create policy "Users and Coaches can insert workout logs" on public.workout_logs as PERMISSIVE for INSERT to public with check (((auth.uid() = user_id) OR is_coach_of(user_id)));
create policy "Users and Coaches can update workout logs" on public.workout_logs as PERMISSIVE for UPDATE to public using (((auth.uid() = user_id) OR is_coach_of(user_id)));
create policy "Users and Coaches can view workout logs" on public.workout_logs as PERMISSIVE for SELECT to public using (((auth.uid() = user_id) OR is_coach_of(user_id)));
create policy "Users can delete their own workout logs" on public.workout_logs as PERMISSIVE for DELETE to public using ((auth.uid() = user_id));
create policy "Users can insert their own workout logs" on public.workout_logs as PERMISSIVE for INSERT to public with check ((auth.uid() = user_id));
create policy "Users can update their own workout logs" on public.workout_logs as PERMISSIVE for UPDATE to public using ((auth.uid() = user_id));
create policy "Users can view their own workout logs" on public.workout_logs as PERMISSIVE for SELECT to public using ((auth.uid() = user_id));
create policy "Admins can manage all workout plans" on public.workout_plans as PERMISSIVE for ALL to authenticated using (is_admin()) with check (is_admin());
create policy "Admins can view all workout plans" on public.workout_plans as PERMISSIVE for SELECT to public using (is_admin());
create policy "Coaches manage their clients' workout plans" on public.workout_plans as PERMISSIVE for ALL to authenticated using (is_coach_of(user_id)) with check (is_coach_of(user_id));
create policy "Users and Coaches can view workout plans" on public.workout_plans as PERMISSIVE for SELECT to public using (((auth.uid() = user_id) OR is_coach_of(user_id)));
create policy "Users can view own workout plans" on public.workout_plans as PERMISSIVE for SELECT to public using ((auth.uid() = user_id));
create policy "Admins can read all workout templates" on public.workout_templates as PERMISSIVE for SELECT to public using (is_admin());
create policy "Anyone can read global workout templates" on public.workout_templates as PERMISSIVE for SELECT to public using ((coach_id IS NULL));
create policy "Authorized users can delete workout templates" on public.workout_templates as PERMISSIVE for DELETE to public using (((coach_id = auth.uid()) OR ((coach_id IS NULL) AND (is_admin() OR ( SELECT users.can_edit_global_templates
   FROM users
  WHERE (users.id = auth.uid()))))));
create policy "Authorized users can insert workout templates" on public.workout_templates as PERMISSIVE for INSERT to public with check (((coach_id = auth.uid()) OR ((coach_id IS NULL) AND (is_admin() OR ( SELECT users.can_edit_global_templates
   FROM users
  WHERE (users.id = auth.uid()))))));
create policy "Authorized users can update workout templates" on public.workout_templates as PERMISSIVE for UPDATE to public using (((coach_id = auth.uid()) OR ((coach_id IS NULL) AND (is_admin() OR ( SELECT users.can_edit_global_templates
   FROM users
  WHERE (users.id = auth.uid()))))));
create policy "Coaches can read own workout templates" on public.workout_templates as PERMISSIVE for SELECT to public using ((coach_id = auth.uid()));

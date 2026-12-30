import { format, subDays } from '@/lib/date-fns';
import { useRouter } from 'expo-router';

import { DesignScreen } from '@/design';
import { useDayPlan } from '@/features/meals/useDayPlan';
import { DAYS_READ, useMeals } from '@/features/meals/useMeals';
import { todaysRun } from '@/features/running/running-model';
import { useRunning } from '@/features/running/useRunning';
import { dayTitle } from '@/features/training/plan-labels';
import { weekSessions } from '@/features/training/week-sessions';
import { useRefreshWhileSeen } from '@/hooks/useRefreshWhileSeen';
import { calendarDaysEnding, parseLocalDate } from '@/lib/dates';
import { num } from '@/types/db';
import { targetText } from '../../../../../shared/running-plan';
import { pendingRecordRoute } from '../home-state';
import { useCoachPlanNotice } from '../useCoachPlanNotice';
import { useHomeModel } from '../useHomeModel';
import { HomeView, type HomeViewProps, type WeekDayState } from './HomeView';
import { homeMeals } from './MealsCard';
import { InstallCard } from '@/features/install/InstallCard';

const greetingFor = (hour: number) => hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

/** Maps Home's shared model to the new design. Navigation matches the v1 screen. */
export function HomeScreenV2() {
  const router = useRouter();
  const model = useHomeModel();
  const { today, data, profile, rows, assigned, needsAttention, pendingDays, trainingCurrent, nextSession, action, program, week, refresh } = model;
  const plan = useCoachPlanNotice();
  const running = useRunning();
  useRefreshWhileSeen(running.refresh);
  // While the runs are read, or when that failed, today's may be logged already: no card then.
  const run = running.state === 'ready' && running.plan ? todaysRun(running.plan, running.logs, today)?.run : undefined;
  const refused = running.logs.find((log) => log.delivery === 'blocked');
  const dayPlan = useDayPlan();
  const meals = useMeals();
  useRefreshWhileSeen(meals.refresh);
  // Also here: what isn't known is never shown as "not logged".
  const todaysMeals = dayPlan.kind === 'known' && dayPlan.plan && meals.state === 'ready' ? homeMeals(today, dayPlan.plan, meals.logs) : null;
  // One that waits on the phone longer than meals are read has no page any more.
  const refusedMeal = meals.logs.find((log) => log.delivery === 'blocked' && calendarDaysEnding(today, DAYS_READ).includes(log.date));
  const openRecord = needsAttention ? () => router.push(pendingRecordRoute(needsAttention))
    : refused ? () => router.push({ pathname: '/(app)/run', params: { plan: refused.plan_id, run: refused.run_id } })
      : refusedMeal ? () => router.push({ pathname: '/(app)/meal', params: { day: refusedMeal.date, meal: refusedMeal.meal_type } }) : null;
  const openTraining = () => router.push({ pathname: '/(app)/(tabs)/plans', params: { view: 'plan' } });
  const openCheckIn = () => router.push('/(app)/(tabs)/check-in');

  // Ruling 6: no number until the week's sessions are known (not "0 of 4" while loading or offline).
  const goal = weekSessions(assigned, data.loggedPlanDays.state === 'ready' ? [...data.loggedPlanDays.data, ...pendingDays] : null);
  const coachName = data.coach.state === 'ready' && data.coach.data.kind === 'assigned' ? data.coach.data.coach.full_name?.trim().split(/\s+/)[0] : undefined;

  const byDateDesc = [...rows].sort((a, b) => b.date.localeCompare(a.date));
  const stepsRow = byDateDesc.find((row) => row.daily_steps !== null && row.date <= today);
  const yesterday = format(subDays(parseLocalDate(today), 1), 'yyyy-MM-dd');
  const weights = byDateDesc.flatMap((row) => {
    const value = row.morning_weight === null ? NaN : num(row.morning_weight);
    return row.date <= today && Number.isFinite(value) && value >= 20 && value <= 400 ? [value] : [];
  }).slice(0, 7).reverse();

  const syncedDates = new Set(rows.map((row) => row.date));
  const weekDays = week.map((day) => {
    // A draft on an already checked-in day (an edit in progress) is still a checked-in day.
    const state: WeekDayState = day.state === 'synced' || day.state === 'queued' || (day.state === 'draft' && syncedDates.has(day.date)) ? 'done'
      : day.state === 'blocked' ? 'attention'
        : day.date === today ? 'today' : day.date < today ? 'miss' : 'future';
    const date = parseLocalDate(day.date);
    return { label: format(date, 'EEEE'), short: format(date, 'EEE'), date: date.getDate(), state };
  });
  const elapsed = week.filter((day) => day.date <= today).length;

  const problems: NonNullable<HomeViewProps['problems']> = [
    ...(data.plan.state === 'error' ? [{ title: 'Your plan couldn’t load', onRetry: data.plan.retry }] : []),
    ...(data.checkIns.state === 'error' ? [{ title: 'Your check-ins couldn’t load', onRetry: data.checkIns.retry }] : []),
  ];
  const state: HomeViewProps['state'] = data.profile.state === 'loading' && data.checkIns.state === 'loading' ? { kind: 'loading' }
    : data.profile.state === 'error' && data.checkIns.state === 'error' && data.plan.state === 'error' ? { kind: 'error', onRetry: refresh }
      : { kind: 'ready' };

  return (
    <DesignScreen root refreshing={data.refreshing} onRefresh={() => { refresh(); running.refresh(); meals.refresh(); if (dayPlan.kind === 'error') dayPlan.onRetry(); }} testID="home-screen">
      <InstallCard />
      <HomeView
        state={state}
        dateLabel={format(parseLocalDate(today), 'EEEE, d MMMM')}
        greeting={greetingFor(new Date().getHours())}
        firstName={profile?.full_name?.trim().split(/\s+/)[0] || 'there'}
        dayNumber={program.kind === 'active' ? program.day : null}
        goal={goal}
        action={action ? { label: action.title, onPress: () => { if (action.route === '/(app)/(tabs)/plans') openTraining(); else router.push(action.route); } } : null}
        attention={openRecord ? { title: 'A saved record needs attention', message: 'Your values are kept on this phone. Open it to review and retry.', onOpen: openRecord } : null}
        problems={problems}
        meals={todaysMeals && { ...todaysMeals, onLog: (meal) => router.push({ pathname: '/(app)/(tabs)/nutrition', params: { meal } }) }}
        coach={plan.notice && coachName ? { name: coachName, onDismiss: plan.dismiss, onOpen: () => { plan.dismiss(); openTraining(); } } : null}
        session={nextSession && trainingCurrent ? {
          title: dayTitle(nextSession),
          detail: `${nextSession.exercises.length} ${nextSession.exercises.length === 1 ? 'exercise' : 'exercises'}`,
          onStart: () => router.push({ pathname: '/(app)/logger', params: { day: String(nextSession.day_number) } }),
        } : null}
        run={run && running.plan ? { type: run.type, target: targetText(run), onLog: () => router.push({ pathname: '/(app)/run', params: { plan: running.plan!.id, run: run.id } }) } : null}
        week={weekDays}
        metrics={{
          steps: stepsRow && stepsRow.daily_steps !== null ? { value: stepsRow.daily_steps, when: stepsRow.date === today ? 'Today' : stepsRow.date === yesterday ? 'Yesterday' : format(parseLocalDate(stepsRow.date), 'EEE d MMM') } : null,
          weight: weights.length ? { value: weights[weights.length - 1], bars: weights } : null,
        }}
        weekly={{ sessions: goal, checkIns: { done: weekDays.filter((day, index) => day.state === 'done' && week[index].date <= today).length, elapsed } }}
        assessment={data.assessment.state === 'ready' && data.assessment.data.completed < data.assessment.data.total ? data.assessment.data : null}
        onProfile={() => router.push('/(app)/(tabs)/more')}
        onCheckIn={openCheckIn}
        onTraining={openTraining}
        onNutrition={() => router.push('/(app)/(tabs)/nutrition')}
        onProgress={() => router.push('/(app)/measurements')}
        onHistory={() => router.push({ pathname: '/(app)/(tabs)/check-in', params: { history: '1' } })}
        onAssessment={() => router.push({ pathname: '/(app)/profile', params: { assessment: '1' } })}
      />
    </DesignScreen>
  );
}

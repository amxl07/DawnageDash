import { useMemo } from 'react';

import { format } from '@/lib/date-fns';

import { DesignScreen } from '@/design';
import { dayPlanOf } from '@/features/meals/day-model';
import { useFoodList } from '@/features/meals/useFoodList';
import { useMeals } from '@/features/meals/useMeals';
import { TodayView, type TodayViewProps } from '@/features/meals/v2/TodayView';
import { useMealPlan, useUserProfile } from '@/hooks/usePlans';
import { useRefreshWhileSeen } from '@/hooks/useRefreshWhileSeen';
import { useIsOnline } from '@/lib/query-client';
import { readSupplements } from '@/lib/supplements';
import { NutritionView, type NutritionPage, type NutritionViewProps } from './NutritionView';

export type NutritionScreenProps = { view: NutritionPage; onView: (view: NutritionPage) => void } & Pick<TodayViewProps, 'day' | 'onDay'>;

/** Nothing to see. By itself, so that the screen isn't drawn again while the foods arrive. */
function FoodsAhead({ wanted }: { wanted: boolean }) {
  useFoodList(wanted);
  return null;
}

/** Maps the reads of the meal plan, the profile and the logged meals to the Nutrition view. Works offline from the gym-ready pack. */
export function NutritionScreenV2({ view, onView, day, onDay }: NutritionScreenProps) {
  const profile = useUserProfile();
  const meal = useMealPlan();
  const supplementResult = readSupplements(profile.data?.supplements_data ?? null);

  const state: NutritionViewProps['state'] =
    (meal.isLoading && !meal.data) || (profile.isLoading && !profile.data) ? { kind: 'loading' }
      : meal.isError && !meal.data ? { kind: 'error', title: 'Meal plan didn’t load', onRetry: () => { void meal.refetch(); } }
        : profile.isError && !profile.data ? { kind: 'error', title: 'Nutrition couldn’t load', onRetry: () => { void profile.refetch(); } }
          : !meal.data?.pointer ? { kind: 'empty' }
            : { kind: 'ready', calories: meal.data.pointer.calories, dietType: meal.data.pointer.dietType, meals: meal.data.meals };
  const online = useIsOnline();
  // Offline, saved data from the gym-ready pack is expected to be stale: no "couldn't refresh" card for it.
  const refreshError = meal.isError && meal.data && online ? { title: 'Meal plan couldn’t refresh', onRetry: () => { void meal.refetch(); } } : null;
  const supplements: NutritionViewProps['supplements'] =
    supplementResult.kind === 'invalid' ? { kind: 'invalid', onRetry: () => { void profile.refetch(); } }
      : supplementResult.kind === 'ready' ? { kind: 'ready', items: supplementResult.items } : { kind: 'none' };
  const note = profile.data?.nutrition_note;

  const meals = useMeals();
  useRefreshWhileSeen(meals.refresh);
  const dayPlan = useMemo(() => dayPlanOf(meal.data), [meal.data]);
  const plan: TodayViewProps['plan'] = state.kind === 'loading' || state.kind === 'error' ? state : { kind: 'known', plan: dayPlan };

  return (
    <DesignScreen root>
      <FoodsAhead wanted={plan.kind === 'known' && meals.state === 'ready'} />
      <NutritionView
        kicker={view === 'today' ? 'MEAL CHECK-IN' : `${format(new Date(), 'EEEE')}’s plan`.toUpperCase()}
        pages={{ shown: view, onShow: onView, today: <TodayView plan={plan} meals={meals} day={day} onDay={onDay} /> }}
        state={state}
        refreshError={refreshError}
        supplements={state.kind === 'ready' ? supplements : { kind: 'none' }}
        coachNote={state.kind === 'ready' && note ? note : null}
      />
    </DesignScreen>
  );
}

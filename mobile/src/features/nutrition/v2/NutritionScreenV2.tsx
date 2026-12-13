import { format } from '@/lib/date-fns';

import { DesignScreen } from '@/design';
import { useCoach } from '@/hooks/useCoach';
import { useMealPlan, useUserProfile } from '@/hooks/usePlans';
import { useIsOnline } from '@/lib/query-client';
import { readSupplements } from '@/lib/supplements';
import { NutritionView, type NutritionViewProps } from './NutritionView';

/** Maps the meal plan, profile and coach reads to the Nutrition view. Works offline from the gym-ready pack. */
export function NutritionScreenV2() {
  const profile = useUserProfile();
  const meal = useMealPlan();
  const coach = useCoach();
  const coachName = coach.data?.kind === 'assigned' ? coach.data.coach.full_name : null;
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

  return (
    <DesignScreen root>
      <NutritionView
        kicker={`${format(new Date(), 'EEEE')}’s plan`.toUpperCase()}
        state={state}
        refreshError={refreshError}
        supplements={state.kind === 'ready' ? supplements : { kind: 'none' }}
        coachNote={state.kind === 'ready' && note ? { text: note, coachName } : null}
      />
    </DesignScreen>
  );
}

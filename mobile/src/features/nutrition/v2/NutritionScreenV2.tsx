import { useCallback, useRef } from 'react';
import { View, type ScrollView } from 'react-native';

import { format } from '@/lib/date-fns';

import { PAGE_END } from '@/components/navigation/NavigationChrome';
import { DesignScreen, useDesignScreenInsets } from '@/design';
import { useDayPlan } from '@/features/meals/useDayPlan';
import { useMeals } from '@/features/meals/useMeals';
import { FoodsAhead } from '@/features/meals/v2/FoodsAhead';
import { TodayView, type TodayViewProps } from '@/features/meals/v2/TodayView';
import { useMealPlan, useUserProfile } from '@/hooks/usePlans';
import { useRefreshWhileSeen } from '@/hooks/useRefreshWhileSeen';
import { focusHeader } from '@/lib/focusHeader';
import { useIsOnline } from '@/lib/query-client';
import { readSupplements } from '@/lib/supplements';
import { useMotion } from '@/theme';
import { NutritionView, type NutritionPage, type NutritionViewProps } from './NutritionView';

export type NutritionScreenProps = { view: NutritionPage; onView: (view: NutritionPage) => void } & Pick<TodayViewProps, 'day' | 'onDay' | 'askedMeal'> & {
  /** The meal that was asked for is in view, or there is no such meal: from now on the client goes where they like. */
  onMealShown: () => void;
};

/** What stays to be seen above a card that is brought into view, so that it is clear that there is more. */
const ABOVE = 80;
/** What stays free between the question and the tab bar, so that nothing of it seems to be cut off. */
const CLEAR = 8;

/** Maps the reads of the meal plan, the profile and the logged meals to the Nutrition view. Works offline from the gym-ready pack. */
export function NutritionScreenV2({ view, onView, onMealShown, ...chosen }: NutritionScreenProps) {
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
  const plan = useDayPlan();

  const scrollRef = useRef<ScrollView>(null);
  const contentRef = useRef<View>(null);
  const showCard = useCallback((card: View | null) => {
    if (contentRef.current) card?.measureLayout(contentRef.current, (_x, y) => scrollRef.current?.scrollTo({ y: Math.max(0, y - ABOVE), animated: false }), () => undefined);
    focusHeader(card);
    onMealShown();
  }, [onMealShown]);

  const seen = useRef({ y: 0, height: 0 });
  const { paddingTop, paddingBottom } = useDesignScreenInsets(true);
  const { reduced } = useMotion();
  /** Down until all of the question stands above the tab bar, and no further than its beginning. */
  const showQuestion = useCallback((question: View) => {
    // A frame later the page is long enough.
    requestAnimationFrame(() => {
      if (contentRef.current) question.measureLayout(contentRef.current, (_x, top, _width, height) => {
        const [start, free] = [paddingTop + top, seen.current.height - (paddingBottom - PAGE_END)];
        const y = Math.min(start + height + CLEAR - free, start);
        if (y > seen.current.y) scrollRef.current?.scrollTo({ y, animated: !reduced });
      }, () => undefined);
    });
  }, [paddingTop, paddingBottom, reduced]);
  /** The cards came up on the page, so the page goes up with them: to the client nothing has moved. */
  const holdCards = useCallback((height: number) => {
    seen.current.y = Math.max(0, seen.current.y - height);
    scrollRef.current?.scrollTo({ y: seen.current.y, animated: false });
  }, []);
  return (
    <DesignScreen root testID="nutrition" scrollRef={scrollRef} seen={seen}>
      <FoodsAhead wanted={plan.kind === 'known' && meals.state === 'ready'} />
      <View ref={contentRef} collapsable={false}>
        <NutritionView
          kicker={view === 'today' ? 'MEAL CHECK-IN' : `${format(new Date(), 'EEEE')}’s plan`.toUpperCase()}
          pages={{ shown: view, onShow: onView, today: <TodayView plan={plan} meals={meals} onAskedCard={showCard} onQuestion={showQuestion} onCardsUp={holdCards} {...chosen} /> }}
          state={state}
          refreshError={refreshError}
          supplements={state.kind === 'ready' ? supplements : { kind: 'none' }}
          coachNote={state.kind === 'ready' && note ? note : null}
        />
      </View>
    </DesignScreen>
  );
}

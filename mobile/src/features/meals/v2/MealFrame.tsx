import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, type ReactNode, type Ref } from 'react';
import { Platform, View } from 'react-native';

import { DesignScreen, Skeleton, SubpageHeading } from '@/design';
import { useHomeDate } from '@/features/home/useHomeDate';
import { format } from '@/lib/date-fns';
import { calendarDaysEnding, localDateString, parseLocalDate } from '@/lib/dates';
import { LOGGED_MEALS, type LoggedMealType } from '../../../../../shared/meal-log';
import type { MealPlace } from '../mealDraft';
import { DAYS_READ, type ShownMeal } from '../useMeals';
import { loggedWords, mealName } from './meal-words';

export const NUTRITION = '/(app)/(tabs)/nutrition';
type Address = Pick<MealPlace, 'date' | 'meal'>;
const one = (param: string | string[] | undefined) => (Array.isArray(param) ? param[0] : param) ?? '';

/** The day and the meal of /(app)/meal?day=…&meal=…; null when there is no such page. */
export function useMealAddress(): Address | null {
  const params = useLocalSearchParams<{ day?: string | string[]; meal?: string | string[] }>();
  const [date, meal] = [one(params.day), one(params.meal) as LoggedMealType];
  // Of an older day nobody would know whether it was logged. Looked at once: after midnight the page is still the one that was opened.
  return useMemo(() => (LOGGED_MEALS.includes(meal) && calendarDaysEnding(localDateString(), DAYS_READ).includes(date) ? { date, meal } : null), [date, meal]);
}

export function useBackToMeals(): () => void {
  const router = useRouter();
  return () => (router.canGoBack() ? router.back() : router.replace(NUTRITION));
}

/** `log`: the logged meal that is shown. A browser puts the reader's focus only on what can hold it. */
export function MealHeading({ ref, place, log = null, isEditing = false, onBack }: { ref?: Ref<View>; place: Address; log?: ShownMeal | null; isEditing?: boolean; onBack: () => void }) {
  const today = useHomeDate();
  const words = log ? loggedWords(log) : isEditing ? 'Change meal' : 'Meal check-in';
  const day = format(parseLocalDate(place.date), 'EEE d MMM');
  const kicker = place.date === today ? words : log ? `${day} · ${words}` : `${words} · ${day}`;
  return <View ref={ref} tabIndex={Platform.OS === 'web' ? -1 : undefined}><SubpageHeading kicker={kicker} title={mealName(place.meal)} onBack={onBack} /></View>;
}

export function MealLoading() {
  return (
    <View testID="meal-loading" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
      {[56, 190, 110].map((height, index) => <Skeleton key={index} height={height} radius="list" />)}
    </View>
  );
}

/** The page until its meal is there: what it is about, the way back, and that it loads, or in its place what went wrong. */
export function MealFrame({ headingRef, place, children = <MealLoading /> }: { headingRef?: Ref<View>; place: Address; children?: ReactNode }) {
  return <DesignScreen><MealHeading ref={headingRef} place={place} onBack={useBackToMeals()} />{children}</DesignScreen>;
}

import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';

import { useDesign } from '@/design/variant';
import { NutritionScreen } from '@/features/nutrition/nutrition-screen';
import { NutritionScreenV2 } from '@/features/nutrition/v2/NutritionScreenV2';
import { LOGGED_MEALS } from '../../../../shared/meal-log';

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * `?view=plan` opens the plan, `?day=2026-12-26` a day of the last seven. Without them it is today, also after midnight.
 * `?meal=Dinner` opens that meal of today, whatever else is there. Once it was shown, or something else was chosen, it leaves the address.
 */
function NutritionPages() {
  const params = useLocalSearchParams<{ view?: string | string[]; day?: string | string[]; meal?: string | string[] }>();
  const router = useRouter();
  const askedMeal = LOGGED_MEALS.find((meal) => meal === first(params.meal)) ?? null;
  const choose = (chosen: { view?: 'plan'; day?: string }) => router.setParams(askedMeal ? { meal: undefined, ...chosen } : chosen);
  return (
    <NutritionScreenV2
      view={!askedMeal && first(params.view) === 'plan' ? 'plan' : 'today'}
      onView={(view) => choose({ view: view === 'plan' ? view : undefined })}
      day={askedMeal ? null : first(params.day) ?? null}
      onDay={(day) => choose({ day: day ?? undefined })}
      askedMeal={askedMeal}
      onMealShown={useCallback(() => router.setParams({ meal: undefined, view: undefined, day: undefined }), [router])}
    />
  );
}

export default function NutritionRoute() {
  return useDesign('nutrition') === 'v2' ? <NutritionPages /> : <NutritionScreen />;
}

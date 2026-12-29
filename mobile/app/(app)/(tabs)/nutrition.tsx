import { useLocalSearchParams, useRouter } from 'expo-router';

import { useDesign } from '@/design/variant';
import { NutritionScreen } from '@/features/nutrition/nutrition-screen';
import { NutritionScreenV2 } from '@/features/nutrition/v2/NutritionScreenV2';

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** `?view=plan` opens the plan, `?day=2026-12-26` a day of the last seven. Without them it is today, also after midnight. */
function NutritionPages() {
  const params = useLocalSearchParams<{ view?: string | string[]; day?: string | string[] }>();
  const router = useRouter();
  return (
    <NutritionScreenV2
      view={first(params.view) === 'plan' ? 'plan' : 'today'}
      onView={(view) => router.setParams({ view: view === 'plan' ? view : undefined })}
      day={first(params.day) ?? null}
      onDay={(day) => router.setParams({ day: day ?? undefined })}
    />
  );
}

export default function NutritionRoute() {
  return useDesign('nutrition') === 'v2' ? <NutritionPages /> : <NutritionScreen />;
}

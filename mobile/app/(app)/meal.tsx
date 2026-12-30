import { Redirect } from 'expo-router';

import { useKnownDesign } from '@/design/variant';
import { MealScreen } from '@/features/meals/v2/MealPage';

/** /(app)/meal?day=…&meal=…: to log a meal, or to look at a logged one. The old design has no such page. */
export default function MealRoute() {
  const design = useKnownDesign('nutrition');
  if (design === null) return null;
  return design === 'v2' ? <MealScreen /> : <Redirect href="/(app)/(tabs)/nutrition" />;
}

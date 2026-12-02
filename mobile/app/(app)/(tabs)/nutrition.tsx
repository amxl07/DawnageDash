import { useDesign } from '@/design/variant';
import { NutritionScreen } from '@/features/nutrition/nutrition-screen';
import { NutritionScreenV2 } from '@/features/nutrition/v2/NutritionScreenV2';

export default function NutritionRoute() {
  return useDesign('nutrition') === 'v2' ? <NutritionScreenV2 /> : <NutritionScreen />;
}

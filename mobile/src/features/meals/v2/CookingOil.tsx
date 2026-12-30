import { View } from 'react-native';

import { Surface, Text } from '@/design';
import { CardTitle, LINE } from '@/features/running/v2/parts';
import { cookingOil, eatenAmounts } from '../../../../../shared/meal-log';
import { amountLabel } from '../../../../../shared/nutrition/describe';
import { stepQuantity } from '../../../../../shared/nutrition/units';
import type { MealForm } from '../meal-form';
import { Choices, Stepper } from './AmountControls';
import { SIDE } from './LoggedMealCard';
import { kcalWords } from './meal-words';

type Oil = Pick<MealForm, 'oil' | 'noOil'>;
const NONE = 'None';
const MORE = 'More';
/** "More" is more than the largest spoon beside it. */
const LEAST = 1.5;

/** The choice that this oil is. An amount that isn't one of the two spoons is "More". */
function chosenOf({ oil, noOil }: Oil): string | null {
  if (!oil) return noOil ? NONE : null;
  return oil.quantity === 1 ? amountLabel(oil) : MORE;
}

/** The oil a meal was cooked in, which people forget. Nothing is chosen for them, and "None" is an answer too. */
export function CookingOil({ oil, noOil, onChange }: Oil & { onChange: (next: Oil) => void }) {
  const chosen = chosenOf({ oil, noOil });
  const calories = oil ? eatenAmounts([oil]).calories : 0;
  const choose = (option: string) => {
    if (option === chosen) return;
    if (option === NONE) onChange({ oil: null, noOil: true });
    else onChange({ oil: option === MORE ? cookingOil('tbsp', 2) : cookingOil(option === '1 tsp' ? 'tsp' : 'tbsp', 1), noOil: false });
  };
  const step = (direction: 1 | -1): (() => void) | null => {
    const next = stepQuantity(oil!, direction);
    return next === oil!.quantity || next < LEAST ? null : () => onChange({ oil: { ...oil!, quantity: next }, noOil: false });
  };
  return (
    <Surface variant="raised" radius="list" style={{ padding: SIDE, marginBottom: 12, gap: 10 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', columnGap: 10 }}>
        <CardTitle>Cooking oil</CardTitle>
        {chosen ? <Text tone="muted" accessibilityLiveRegion="polite" style={LINE}>{`+${kcalWords(calories)}`}</Text> : null}
      </View>
      <Choices fill label="Cooking oil" options={[NONE, '1 tsp', '1 tbsp', MORE]} chosen={chosen} onChoose={choose} />
      {chosen === MORE ? <View style={{ alignItems: 'center' }}><Stepper amount={amountLabel(oil!)} about="oil" less={step(-1)} more={step(1)} /></View> : null}
    </Surface>
  );
}

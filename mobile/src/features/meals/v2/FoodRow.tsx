import { useState, type Ref } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { Icon, Text, useDesignTheme } from '@/design';
import { fieldFont } from '@/design/fieldFont';
import { LINE, RunButton } from '@/features/running/v2/parts';
import { designRadius, designType } from '@/theme/tokens';
import { eatenAmounts, isTyped, type EatenFood, type TypedFood } from '../../../../../shared/meal-log';
import { amountLabel, weightLabel } from '../../../../../shared/nutrition/describe';
import type { Food, MealItem } from '../../../../../shared/nutrition/types';
import { convertQuantity, itemUnitOptions, parseQuantity, refusedQuantity, stepQuantity } from '../../../../../shared/nutrition/units';
import { Choices, Stepper } from './AmountControls';
import { SIDE } from './LoggedMealCard';
import { amountsWords, kcalWords } from './meal-words';

export type FoodRowProps = {
  /** The food in the food list, for its units. Without it the food has its own unit, and grams. */
  listed: Food | undefined;
  isFirst: boolean; isOpen: boolean;
  onOpen: () => void; onChange: (food: EatenFood) => void; onRemove: () => void;
  /** A food that was typed in has no amount: its numbers are changed where they were typed. */
  onEdit: () => void;
  /** Its "Remove" and its "Change", for the reader who comes back to them. */
  removeRef?: Ref<View>; editRef?: Ref<View>;
};

/** One food of a meal that is being logged. */
export function FoodRow({ food, isFirst, onRemove, removeRef, ...row }: FoodRowProps & { food: EatenFood }) {
  const { colors } = useDesignTheme();
  const name = isTyped(food) ? food.name : food.food_name;
  return (
    <View style={{ borderTopWidth: isFirst ? 0 : 1, borderTopColor: colors.line, marginHorizontal: SIDE, paddingBottom: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
        <Text variant="button" style={{ ...LINE, flex: 1, paddingTop: 12 }}>{name}</Text>
        <Pressable ref={removeRef} onPress={onRemove} accessibilityRole="button" accessibilityLabel={`Remove ${name}`}
          style={({ pressed }) => ({ width: 44, height: 44, marginRight: -13, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
          <Icon name="close" size={17} color={colors.muted} />
        </Pressable>
      </View>
      {isTyped(food) ? <TypedNumbers food={food} onEdit={row.onEdit} editRef={row.editRef} /> : <Amount item={food} {...row} />}
    </View>
  );
}

function TypedNumbers({ food, onEdit, editRef }: { food: TypedFood } & Pick<FoodRowProps, 'onEdit' | 'editRef'>) {
  const protein = amountsWords({ calories: null, protein: food.protein });
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12 }}>
      <View style={{ marginLeft: -7 }}><RunButton ref={editRef} label="Change" about={food.name} onPress={onEdit} /></View>
      <Numbers above={protein} calories={food.calories} />
    </View>
  );
}

function Numbers({ above, calories }: { above: string | null; calories: number }) {
  return (
    <View style={{ marginLeft: 'auto', alignItems: 'flex-end' }}>
      {above ? <Text tone="muted">{above}</Text> : null}
      <Text variant="button" style={LINE}>{kcalWords(calories)}</Text>
    </View>
  );
}

function Amount({ item, listed, isOpen, onOpen, onChange }: Pick<FoodRowProps, 'listed' | 'isOpen' | 'onOpen' | 'onChange'> & { item: MealItem }) {
  const less = stepQuantity(item, -1);
  const more = stepQuantity(item, 1);
  /** What is in the field while it isn't simply the amount: "1," is on its way to be 1.5. */
  const [typed, setTyped] = useState<string | null>(null);
  const change = (next: MealItem) => { setTyped(null); onChange(next); };
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <Stepper amount={amountLabel(item)} about={item.food_name} open={{ isOpen, onPress: () => { setTyped(null); onOpen(); } }}
          less={less < item.quantity ? () => change({ ...item, quantity: less }) : null} more={more > item.quantity ? () => change({ ...item, quantity: more }) : null} />
        <Numbers above={weightLabel(item)} calories={eatenAmounts([item]).calories ?? 0} />
      </View>
      {isOpen ? <TypedAmount item={item} listed={listed} typed={typed} onType={setTyped} onChange={onChange} onUnit={change} /> : null}
    </>
  );
}

/** The number, and the units of the food. What can't be an amount changes nothing: the last good one stays. */
function TypedAmount({ item, listed, typed, onType, onChange, onUnit }: {
  item: MealItem; listed: Food | undefined; typed: string | null; onType: (text: string | null) => void; onChange: (item: MealItem) => void; onUnit: (item: MealItem) => void;
}) {
  const { colors, shadow } = useDesignTheme();
  const units = itemUnitOptions(item, listed);
  const refused = typed === null ? null : refusedQuantity(typed, true);
  const type = (text: string) => {
    onType(text);
    const quantity = parseQuantity(text);
    if (quantity !== null) onChange({ ...item, quantity });
  };
  return (
    <View style={{ gap: 9, marginTop: 10 }}>
      <TextInput value={typed ?? String(Math.round(item.quantity * 100) / 100)} onChangeText={type} onBlur={() => onType(null)} accessibilityLabel={`Amount in ${item.unit_plural ?? item.unit}`}
        keyboardType="decimal-pad" selectTextOnFocus maxLength={8} maxFontSizeMultiplier={1.6}
        style={fieldFont([designType.input, { minHeight: 48, borderRadius: designRadius.chip, backgroundColor: colors.sunken, boxShadow: shadow.inset, paddingHorizontal: 14, fontSize: 16, lineHeight: undefined, color: colors.ink }])} />
      {refused ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={LINE}>{refused}</Text> : null}
      {/* Two units may have the same name in a list that someone wrote; itemUnitOptions keeps the first. */}
      <Choices label={`Unit of ${item.food_name}`} options={units.map((unit) => unit.label)} chosen={item.unit} onChoose={(label) => onUnit(convertQuantity(item, units.find((unit) => unit.label === label)!))} />
    </View>
  );
}

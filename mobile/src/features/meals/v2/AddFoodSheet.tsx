import { BottomSheetFlatList, BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { useEffect, useMemo, useState, type Ref, type RefObject } from 'react';
import { Pressable, View } from 'react-native';

import { DesignSheet, Icon, Text, useDesignTheme } from '@/design';
import { fieldFont } from '@/design/fieldFont';
import { LINE, RunButton } from '@/features/running/v2/parts';
import { designRadius, designType } from '@/theme/tokens';
import { isTyped, type DayPlan, type EatenFood } from '../../../../../shared/meal-log';
import { amountLabel } from '../../../../../shared/nutrition/describe';
import { itemNutrients } from '../../../../../shared/nutrition/compute';
import { chosenFood, firstChoices, idOf, ownChoices, searchChoices, typedName } from '../food-choices';
import type { useFoodList } from '../useFoodList';
import type { ShownMeal } from '../useMeals';
import { kcalWords } from './meal-words';

export type AddFoodSheetProps = {
  visible: boolean; onClose: () => void;
  /** The button that opened it, and the one in it that opens "Type in a food": there the reader goes on when a sheet is closed. */
  from?: RefObject<View | null>; typeRef?: Ref<View>;
  /** Whose foods come first: the planned meal's, then those of the logged ones. `there`: what the meal has already. */
  plan: DayPlan['meals'][number] | null; logs: ShownMeal[]; there: EatenFood[];
  list: ReturnType<typeof useFoodList>;
  onAdd: (food: EatenFood) => void;
  /** To type in a food that isn't on the list; it starts with the name that was searched for. */
  onType: (name: string) => void;
};
const SEARCH = 'Search foods';
/** After the last letter: a search through the whole list for each one would make a cheap phone slow to type on. */
const PAUSE = 150;

/** Finds a food and adds it with one tap. Its amount is changed in the meal. */
export function AddFoodSheet({ visible, onClose, from, ...props }: AddFoodSheetProps) {
  // What is in the sheet begins anew with each opening: a closed sheet has no content.
  return <DesignSheet list visible={visible} onClose={onClose} returnFocusRef={from} title="Add food"><Foods {...props} /></DesignSheet>;
}

function Foods({ typeRef, plan, logs, there, list, onAdd, onType }: Omit<AddFoodSheetProps, 'visible' | 'onClose' | 'from'>) {
  const [text, setText] = useState('');
  const [searched, setSearched] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSearched(text), PAUSE);
    return () => clearTimeout(timer);
  }, [text]);
  const isSearch = text.trim() !== '' && searched.trim() !== '';

  // A number that the list doesn't have would count as 0 in the meal.
  const foods = useMemo(() => list.foods.filter(({ missing }) => !missing), [list.foods]);
  const own = useMemo(() => ownChoices(plan, logs), [plan, logs]);
  const offers = useMemo(() => {
    const choices = isSearch ? searchChoices(searched, foods, own) : firstChoices(plan, logs, there);
    return choices.map((choice) => chosenFood(choice, isSearch ? searched : '', foods));
  }, [isSearch, searched, foods, own, plan, logs, there]);

  const nothing = !isSearch ? 'Search for what you ate.' : list.state === 'ready' ? `No food found for “${searched.trim()}”.` : list.state === 'loading' ? 'The food list is still loading.' : null;
  return (
    <>
      <SearchField value={text} onChange={setText} />
      <View style={{ alignItems: 'flex-start', marginHorizontal: 13, marginTop: -4 }}>
        <RunButton ref={typeRef} label="Not on the list? Type it in" onPress={() => onType(typedName(text))} />
      </View>
      <BottomSheetFlatList
        data={offers} keyExtractor={({ food }) => idOf(food)} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 20 }}
        ListHeaderComponent={list.state === 'missing' ? <Missing onRetry={list.retry} /> : null}
        ListEmptyComponent={nothing ? <Text tone="muted" accessibilityLiveRegion="polite" style={{ ...LINE, marginHorizontal: 20, marginTop: 10 }}>{nothing}</Text> : null}
        renderItem={({ item }) => <Offer {...item} onPress={() => onAdd(item.food)} />}
      />
    </>
  );
}

function SearchField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { colors, shadow } = useDesignTheme();
  return (
    <View style={{ marginHorizontal: 20, justifyContent: 'center' }}>
      <BottomSheetTextInput value={value} onChangeText={onChange} placeholder={SEARCH} placeholderTextColor={colors.muted} accessibilityLabel={SEARCH}
        autoCorrect={false} autoCapitalize="none" returnKeyType="search" maxLength={120} maxFontSizeMultiplier={1.6}
        style={fieldFont([designType.input, { minHeight: 50, borderRadius: designRadius.input, paddingLeft: 41, paddingRight: 14, backgroundColor: colors.sunken, boxShadow: shadow.inset, fontSize: 15, lineHeight: undefined, color: colors.ink }])} />
      <View style={{ position: 'absolute', left: 14, pointerEvents: 'none' }}><Icon name="search" size={18} color={colors.muted} /></View>
    </View>
  );
}

function Missing({ onRetry }: { onRetry: () => void }) {
  return (
    <View style={{ marginHorizontal: 20, marginTop: 6 }}>
      <Text accessibilityLiveRegion="polite" style={LINE}>The food list isn’t on this phone yet. Connect once to get it.</Text>
      <View style={{ alignItems: 'flex-start', marginLeft: -7 }}><RunButton label="Try again" about="food list" onPress={onRetry} /></View>
    </View>
  );
}

function Offer({ food, note, onPress }: { food: EatenFood; note: string | null; onPress: () => void }) {
  const { colors } = useDesignTheme();
  const name = isTyped(food) ? food.name : food.food_name;
  const amount = isTyped(food) ? null : amountLabel(food);
  const calories = kcalWords(isTyped(food) ? food.calories : itemNutrients(food).calories);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`Add ${[name, amount, calories].filter(Boolean).join(', ')}`} accessibilityHint={note ?? undefined}
      style={({ pressed }) => ({ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 20, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: colors.line, opacity: pressed ? 0.7 : 1 })}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={LINE}>{name}</Text>
        {amount ? <Text tone="muted">{amount}</Text> : null}
        {note ? <Text tone="muted">{note}</Text> : null}
      </View>
      <Text variant="button" style={LINE}>{calories}</Text>
      <Icon name="plus" size={18} color={colors.brandInk} />
    </Pressable>
  );
}

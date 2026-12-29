import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, View } from 'react-native';

import { Icon, Surface, Text, useDesignTheme } from '@/design';
import { LINE, RunButton } from '@/features/running/v2/parts';
import { focusHeader } from '@/lib/focusHeader';
import { isTyped, type DayPlan, type EatenFood } from '../../../../../shared/meal-log';
import { idOf } from '../food-choices';
import { useFoodList } from '../useFoodList';
import type { ShownMeal } from '../useMeals';
import { AddFoodSheet } from './AddFoodSheet';
import { FoodRow } from './FoodRow';
import { SIDE } from './LoggedMealCard';
import { TypedFoodSheet, type TypedStart } from './TypedFoodSheet';

const nameOf = (food: EatenFood) => (isTyped(food) ? food.name : food.food_name);
const say = (words: string) => AccessibilityInfo.announceForAccessibility(words);
/** `at`: the place of the food in the meal that is changed; null for a new one. */
type Typing = { key: number; visible: boolean; start: TypedStart; at: number | null };

/** The foods of the meal, and the ways to add one. `plan` and `logs` say which foods are offered first. */
export function EditorFoods({ foods, plan, logs, onChange }: { foods: EatenFood[]; plan: DayPlan['meals'][number] | null; logs: ShownMeal[]; onChange: (update: (foods: EatenFood[]) => EatenFood[]) => void }) {
  const { colors } = useDesignTheme();
  const list = useFoodList(true);
  const listed = useMemo(() => new Map(list.foods.map((food) => [food.id, food])), [list.foods]);
  const [open, setOpen] = useState<number | null>(null);
  const [removed, setRemoved] = useState<{ food: EatenFood; at: number } | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [typing, setTyping] = useState<Typing>({ key: 0, visible: false, start: { name: '' }, at: null });

  // Where the reader goes on: at the button that opened a sheet, and at the food that came back.
  const addButton = useRef<View>(null);
  const typedFrom = useRef<View>(null);
  const [undone, setUndone] = useState<{ at: number } | null>(null);
  const undoneFood = useRef<View>(null);
  useEffect(() => { if (undone) focusHeader(undoneFood.current); }, [undone]);

  const type = (start: TypedStart, at: number | null) => setTyping(({ key }) => ({ key: key + 1, visible: true, start, at }));
  const stopTyping = () => setTyping((now) => ({ ...now, visible: false }));
  const put = (at: number, food: EatenFood) => onChange((now) => now.map((each, index) => (index === at ? food : each)));
  const add = (food: EatenFood) => {
    onChange((now) => [...now, food]);
    setIsAdding(false);
    say(`${nameOf(food)} added`);
  };
  const remove = (at: number) => {
    setRemoved({ food: foods[at], at });
    setOpen(null);
    onChange((now) => now.filter((_, index) => index !== at));
    say(`${nameOf(foods[at])} removed`);
  };
  const undo = ({ food, at }: { food: EatenFood; at: number }) => {
    setRemoved(null);
    setOpen(null);
    setUndone({ at });
    onChange((now) => [...now.slice(0, at), food, ...now.slice(at)]);
  };
  const gone = (at: number) => (removed?.at === at ? <Removed key="removed" name={nameOf(removed.food)} isFirst={at === 0} onUndo={() => undo(removed)} /> : null);

  return (
    <Surface variant="raised" radius="list" style={{ marginBottom: 12 }}>
      {foods.map((food, at) => [
        gone(at),
        <FoodRow
          key={`${at}-${idOf(food)}`} food={food} listed={listed.get(idOf(food))} isFirst={at === 0 && removed?.at !== 0} isOpen={open === at}
          onOpen={() => setOpen(open === at ? null : at)} onChange={(next) => put(at, next)} onRemove={() => remove(at)} onEdit={() => { if (isTyped(food)) type({ food }, at); }}
          removeRef={undone?.at === at ? undoneFood : undefined} editRef={typing.at === at ? typedFrom : undefined}
        />,
      ])}
      {gone(foods.length)}
      {foods.length || removed ? null : <Text tone="muted" style={{ ...LINE, marginHorizontal: SIDE, paddingVertical: 14 }}>No foods yet</Text>}
      <Pressable ref={addButton} onPress={() => setIsAdding(true)} accessibilityRole="button" accessibilityLabel="Add food"
        style={({ pressed }) => ({ minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: SIDE, borderTopWidth: 1, borderTopColor: colors.line, opacity: pressed ? 0.6 : 1 })}>
        <Icon name="plus" size={17} color={colors.brandInk} />
        <Text variant="button" tone="brandInk">Add food</Text>
      </Pressable>
      <AddFoodSheet from={addButton} typeRef={isAdding && typing.at === null ? typedFrom : undefined} visible={isAdding} onClose={() => setIsAdding(false)} plan={plan} logs={logs} there={foods} list={list} onAdd={add} onType={(name) => type({ name }, null)} />
      <TypedFoodSheet key={typing.key} from={typedFrom} visible={typing.visible} start={typing.start} onClose={stopTyping} onSave={(food) => {
        stopTyping();
        if (typing.at === null) add(food); else put(typing.at, food);
      }} />
    </Surface>
  );
}

/** In the place of a food that was taken out, until another one is. The button that was tapped is gone, so the reader goes on here. */
function Removed({ name, isFirst, onUndo }: { name: string; isFirst: boolean; onUndo: () => void }) {
  const { colors } = useDesignTheme();
  const row = useRef<View>(null);
  useEffect(() => { focusHeader(row.current); }, []);
  return (
    <View ref={row} tabIndex={-1} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 8, marginHorizontal: SIDE, paddingVertical: 4, borderTopWidth: isFirst ? 0 : 1, borderTopColor: colors.line }}>
      <Text tone="muted" style={{ ...LINE, flexShrink: 1 }}>{`${name} removed`}</Text>
      <View style={{ marginRight: -7, marginLeft: 'auto' }}><RunButton label="Undo" about={name} onPress={onUndo} /></View>
    </View>
  );
}

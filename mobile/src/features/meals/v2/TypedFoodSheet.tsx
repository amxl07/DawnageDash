import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { useRef, useState, type ComponentRef, type RefObject } from 'react';
import { AccessibilityInfo, useWindowDimensions, View } from 'react-native';

import { DesignSheet, PillButton, Text, useDesignTheme } from '@/design';
import { fieldFont } from '@/design/fieldFont';
import { LINE } from '@/features/running/v2/parts';
import { designRadius, designType } from '@/theme/tokens';
import type { TypedFood } from '../../../../../shared/meal-log';
import { changedWithin, cutTo, limitWhenFull, NAME_MAX, readTypedFood, type TypedFields, type TypedProblems } from '../meal-form';

/** A new food with this name, or one of the meal to change. */
export type TypedStart = { name: string } | { food: TypedFood };
type Field = keyof TypedFields;
const FIELDS: Field[] = ['name', 'calories', 'protein', 'carbs', 'fats'];
const MACROS: [Field, string][] = [['protein', 'Protein'], ['carbs', 'Carbs'], ['fats', 'Fat']];

function fieldsOf(start: TypedStart): TypedFields {
  if (!('food' in start)) return { name: cutTo(NAME_MAX, start.name), calories: '', protein: '', carbs: '', fats: '' };
  const { name, ...numbers } = start.food;
  const words = (value: number | null) => (value === null ? '' : String(value));
  return { name, calories: words(numbers.calories), protein: words(numbers.protein), carbs: words(numbers.carbs), fats: words(numbers.fats) };
}

/** A food that isn't on the list: its name, its calories, and what else they know of it. A new `key` for each opening. `from`: the button that opened it. */
export function TypedFoodSheet({ from, visible, start, onClose, onSave }: { from?: RefObject<View | null>; visible: boolean; start: TypedStart; onClose: () => void; onSave: (food: TypedFood) => void }) {
  const { colors, shadow } = useDesignTheme();
  const isLarge = useWindowDimensions().fontScale >= 1.3;
  const [fields, setFields] = useState(() => fieldsOf(start));
  const [problems, setProblems] = useState<TypedProblems>({});
  const inputs = useRef<Partial<Record<Field, ComponentRef<typeof BottomSheetTextInput> | null>>>({});

  const save = () => {
    const read = readTypedFood(fields);
    if (read.ok) { onSave(read.food); return; }
    setProblems(read.problems);
    AccessibilityInfo.announceForAccessibility([...new Set(Object.values(read.problems))].join(' '));
    inputs.current[FIELDS.find((field) => read.problems[field])!]?.focus();
  };
  const input = (field: Field, label: string, unit?: string) => (
    <View style={{ justifyContent: 'center' }}>
      <BottomSheetTextInput
        ref={(node) => { inputs.current[field] = node; }}
        value={fields[field]}
        onChangeText={(text) => { setFields({ ...fields, [field]: unit ? text : changedWithin(NAME_MAX, fields.name, text) }); setProblems({ ...problems, [field]: undefined }); }}
        accessibilityLabel={label} keyboardType={unit ? 'decimal-pad' : 'default'} maxLength={unit ? 7 : limitWhenFull(NAME_MAX, fields.name)} maxFontSizeMultiplier={1.6}
        style={fieldFont([designType.input, {
          minWidth: 0, minHeight: 52, borderRadius: designRadius.input, borderWidth: 1, borderColor: problems[field] ? colors.ink : 'transparent', backgroundColor: colors.sunken, boxShadow: shadow.inset,
          paddingLeft: 14, paddingRight: unit ? 14 + unit.length * 10 : 14, fontSize: 16, lineHeight: undefined, color: colors.ink,
        }])}
      />
      {unit ? <Text tone="muted" maxFontSizeMultiplier={1.2} style={{ position: 'absolute', right: 13, pointerEvents: 'none' }}>{unit}</Text> : null}
    </View>
  );
  const problem = (...of: Field[]) => [...new Set(of.flatMap((field) => problems[field] ?? []))].map((words) => (
    <Text key={words} accessibilityRole="alert" style={{ ...LINE, marginTop: 6, marginHorizontal: 3 }}>{words}</Text>
  ));
  return (
    <DesignSheet over visible={visible} onClose={onClose} returnFocusRef={from} title="Type in a food">
      <Label words="Name" />{input('name', 'Name')}{problem('name')}
      <Label words="Calories" />{input('calories', 'Calories', 'kcal')}{problem('calories')}
      {/* With large text "Protein" is wider than a third of a small phone. */}
      <View style={isLarge ? null : { flexDirection: 'row', gap: 9 }}>
        {MACROS.map(([field, label]) => <View key={field} style={isLarge ? null : { flex: 1, minWidth: 0 }}><Label words={label} />{input(field, `${label}, optional`, 'g')}</View>)}
      </View>
      {problem('protein', 'carbs', 'fats')}
      <Text tone="muted" style={{ marginTop: 8, marginHorizontal: 3 }}>Leave protein, carbs and fat empty if you don’t know them.</Text>
      <View style={{ marginTop: 20 }}><PillButton variant="brand" label={'food' in start ? 'Save' : 'Add food'} onPress={save} /></View>
    </DesignSheet>
  );
}

/** The field says it itself, too. */
const Label = ({ words }: { words: string }) => <Text variant="button" accessible={false} style={{ marginTop: 14, marginHorizontal: 3, marginBottom: 7 }}>{words}</Text>;

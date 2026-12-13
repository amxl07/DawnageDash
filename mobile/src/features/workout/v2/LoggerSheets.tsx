import { BottomSheetTextInput } from '@gorhom/bottom-sheet';
import { useEffect, useState } from 'react';
import { Pressable, Switch, View } from 'react-native';

import { DesignSheet, Icon, PillButton, Surface, Text, useDesignTheme, type IconName } from '@/design';
import { formatNumber } from '@/design/NumberStepper';
import type { PlanExercise } from '@/hooks/usePlans';
import { calculatePlates } from '@/lib/plate-calculator';
import { designPlates, designRadius, designType } from '@/theme/tokens';
import { fieldFont } from '@/design/fieldFont';

function Row({ title, detail, icon = 'arrow', leading, onPress, divider, testID }: {
  title: string; detail?: string; icon?: IconName; leading?: string; onPress: () => void; divider: boolean; testID?: string;
}) {
  const { colors } = useDesignTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={detail ? `${title}, ${detail}` : title} testID={testID}
      style={({ pressed }) => ({ minHeight: 61, flexDirection: 'row', alignItems: 'center', gap: 11, borderTopWidth: divider ? 1 : 0, borderTopColor: colors.line, opacity: pressed ? 0.7 : 1 })}>
      {leading !== undefined ? (
        <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.sunken }}>
          <Text variant="bodyStrong">{leading}</Text>
        </View>
      ) : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="bodyStrong">{title}</Text>
        {detail ? <Text tone="muted">{detail}</Text> : null}
      </View>
      <Icon name={icon} size={18} />
    </Pressable>
  );
}

function Copy({ children }: { children: string }) {
  return <Text tone="muted" style={{ marginTop: -4, marginBottom: 18 }}>{children}</Text>;
}

/** Inventory §1.7 "Overview": jump to an exercise, add one, rename the session or change its plan day, finish. */
export function OverviewSheet({ visible, exercises, activeIndex, title, days, selectedDay, onClose, onSelect, onAdd, onTitle, onDay, onFinish }: {
  visible: boolean;
  exercises: { name: string; done: number; total: number }[];
  activeIndex: number;
  title: string;
  days: { dayNumber: number; label: string }[];
  selectedDay: number | null;
  onClose: () => void;
  onSelect: (index: number) => void;
  onAdd: () => void;
  onTitle: (title: string) => void;
  onDay: (dayNumber: number) => void;
  onFinish: (() => void) | null;
}) {
  const { colors, shadow } = useDesignTheme();
  return (
    <DesignSheet visible={visible} onClose={onClose} title="Workout overview">
      <View>
        {exercises.map((exercise, index) => (
          <Row key={`${index}:${exercise.name}`} title={exercise.name} detail={`${exercise.done}/${exercise.total} sets${index === activeIndex ? ' · now' : ''}`}
            leading={String(index + 1)} divider={index > 0} onPress={() => { onSelect(index); onClose(); }} />
        ))}
      </View>
      <View style={{ marginTop: 12, gap: 10 }}>
        <PillButton label="＋ Add an exercise" variant="secondary" onPress={onAdd} testID="workout-add-exercise" />
        {onFinish ? <PillButton label="Finish workout" variant="secondary" onPress={onFinish} /> : null}
      </View>
      <Text variant="kicker" tone="muted" style={{ marginTop: 24, marginBottom: 8 }}>Session</Text>
      <BottomSheetTextInput value={title} onChangeText={onTitle} accessibilityLabel="Workout title" placeholder="Workout title" placeholderTextColor={colors.muted}
        style={fieldFont({ ...designType.input, color: colors.ink, minHeight: 48, borderRadius: designRadius.input, backgroundColor: colors.sunken, boxShadow: shadow.inset, paddingHorizontal: 16 })} />
      {days.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }} accessibilityRole="radiogroup" accessibilityLabel="Plan day">
          {days.map((day) => {
            const selected = day.dayNumber === selectedDay;
            return (
              <Pressable key={day.dayNumber} onPress={() => onDay(day.dayNumber)} accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={day.label}
                style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: designRadius.pill, justifyContent: 'center', backgroundColor: selected ? colors.ink : colors.sunken }}>
                <Text style={{ color: selected ? colors.canvas : colors.ink }}>{day.label}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </DesignSheet>
  );
}

/** Inventory §1.7 "Add": the name field with plan and history suggestions (Ruling 6, no fixed list). */
export function AddExerciseSheet({ visible, name, suggestions, onName, onAdd, onClose }: {
  visible: boolean; name: string; suggestions: string[]; onName: (name: string) => void; onAdd: (name?: string) => void; onClose: () => void;
}) {
  const { colors, shadow } = useDesignTheme();
  const typed = name.trim().toLowerCase();
  const matches = [...new Set(suggestions)].filter((option) => !typed || option.toLowerCase().includes(typed)).slice(0, 6);
  return (
    <DesignSheet visible={visible} onClose={onClose} title="Add an exercise">
      <Copy>Add extra work to today’s session.</Copy>
      <BottomSheetTextInput value={name} onChangeText={onName} accessibilityLabel="Exercise name" placeholder="Exercise name" placeholderTextColor={colors.muted}
        returnKeyType="done" onSubmitEditing={() => onAdd()}
        style={fieldFont({ ...designType.input, color: colors.ink, minHeight: 48, borderRadius: designRadius.input, backgroundColor: colors.sunken, boxShadow: shadow.inset, paddingHorizontal: 16 })} />
      <View style={{ marginTop: 8 }}>
        {matches.map((option, index) => <Row key={option} title={option} icon="plus" divider={index > 0} onPress={() => onAdd(option)} />)}
      </View>
      <View style={{ marginTop: 14 }}>
        <PillButton label="Add exercise" disabled={!name.trim()} onPress={() => onAdd()} testID="workout-add-confirm" />
      </View>
    </DesignSheet>
  );
}

/** Inventory §1.7 "Notes" (Ruling 6: only when the plan has notes). */
export function NotesSheet({ notes, onClose }: { notes: string | null; onClose: () => void }) {
  return (
    <DesignSheet visible={notes !== null} onClose={onClose} title="Coach notes">
      <Text style={{ marginBottom: 22 }}>{notes ?? ''}</Text>
      <PillButton label="Got it" onPress={onClose} />
    </DesignSheet>
  );
}

const PLATE_PAIRS = [25, 20, 15, 10, 5, 2.5, 1.25];
const BARS = [20, 15, 10] as const;
const plateHeight = (kg: number) => (kg >= 25 ? 82 : kg >= 20 ? 75 : kg >= 15 ? 68 : kg >= 10 ? 62 : kg >= 5 ? 48 : kg >= 2.5 ? 38 : 30);
const kgText = (kg: number) => formatNumber(kg, 2, 0);

/** Inventory §1.7 "Plate calculator" over the v1 maths: target, bar, one side of the bar, ±2.5, "Use this load". */
export function PlatesSheet({ visible, initialKg, onUse, onClose }: { visible: boolean; initialKg: number; onUse: (kg: number) => void; onClose: () => void }) {
  const { colors } = useDesignTheme();
  const [target, setTarget] = useState(initialKg);
  const [bar, setBar] = useState<number>(20);
  useEffect(() => { if (visible) { setTarget(initialKg); setBar(20); } }, [visible, initialKg]);
  let plates: number[] = [];
  let remainder = 0;
  let error: string | null = null;
  try {
    const result = calculatePlates(target, bar, PLATE_PAIRS);
    plates = result.platesPerSide;
    remainder = result.remainderKg;
  } catch {
    error = `Choose a load of at least ${bar} kg, the bar.`;
  }
  const perSide = plates.reduce((sum, plate) => sum + plate, 0);
  const small = (label: string, onPress: () => void, selected = false, accessibilityLabel = label) => (
    <Pressable key={label} onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ selected }}
      style={{ flex: 1, minHeight: 44, borderRadius: designRadius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: selected ? colors.ink : colors.sunken }}>
      <Text style={{ color: selected ? colors.canvas : colors.ink }}>{label}</Text>
    </Pressable>
  );
  return (
    <DesignSheet visible={visible} onClose={onClose} title="Plate calculator">
      <Surface variant="sunken" radius="tile" style={{ minHeight: 82, paddingHorizontal: 18, justifyContent: 'center' }}>
        <Text tone="muted">Target load</Text>
        <Text variant="value" style={{ fontSize: 27, lineHeight: 33 }} accessibilityLiveRegion="polite">{`${kgText(target)} kg`}</Text>
      </Surface>
      <View style={{ flexDirection: 'row', gap: 8, marginVertical: 12 }}>
        {BARS.map((kg) => small(`${kg} kg bar`, () => setBar(kg), bar === kg))}
      </View>
      <View accessible accessibilityLabel={plates.length ? `One side of the bar: ${plates.map(kgText).join(', ')} kg` : 'No plates'}
        style={{ height: 105, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 }}>
        <View style={{ width: 30, height: 7, backgroundColor: colors.muted }} />
        <View style={{ width: 8, height: 48, borderRadius: 4, backgroundColor: colors.ink }} />
        {plates.map((plate, index) => {
          const color = designPlates[plate] ?? { fill: plate > 10 ? colors.ink : colors.muted, ink: colors.canvas };
          return (
            <View key={index} style={{ width: 15, height: plateHeight(plate), borderRadius: 4, backgroundColor: color.fill, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
              <Text style={{ color: color.ink, fontSize: 9, lineHeight: 11, width: 40, textAlign: 'center', transform: [{ rotate: '-90deg' }] }} numberOfLines={1}>{kgText(plate)}</Text>
            </View>
          );
        })}
        <View style={{ width: 55, height: 7, backgroundColor: colors.muted }} />
      </View>
      <Text tone={error ? 'danger' : 'muted'} style={{ textAlign: 'center', marginBottom: 12 }}>
        {error ?? `${kgText(perSide)} kg per side${remainder > 0 ? ` · ${kgText(remainder)} kg can’t be loaded` : ''}`}
      </Text>
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
        {small('−2.5', () => setTarget((kg) => Math.max(0, kg - 2.5)), false, 'Lower the load by 2.5 kg')}
        {small('+2.5', () => setTarget((kg) => Math.min(1000, kg + 2.5)), false, 'Raise the load by 2.5 kg')}
      </View>
      <PillButton label="Use this load" disabled={error !== null} onPress={() => onUse(target)} />
    </DesignSheet>
  );
}

/** Inventory §1.7 "Options": the rest auto-start switch and Replace (Ruling 6: no "Remove exercise"). */
export function OptionsSheet({ visible, autoStart, restError, canReplace, onAutoStart, onReplace, onClose }: {
  visible: boolean; autoStart: boolean; restError: string | null; canReplace: boolean;
  onAutoStart: (on: boolean) => void; onReplace: () => void; onClose: () => void;
}) {
  const { colors } = useDesignTheme();
  return (
    <DesignSheet visible={visible} onClose={onClose} title="Exercise options">
      <View style={{ minHeight: 70, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">Auto-start rest</Text>
          <Text tone="muted">Start the timer after each set</Text>
        </View>
        <Switch value={autoStart} onValueChange={onAutoStart} accessibilityLabel="Auto-start rest"
          trackColor={{ false: colors.line, true: colors.ink }} thumbColor={colors.raised} />
      </View>
      {restError ? <Text tone="danger">{restError}</Text> : null}
      {canReplace ? <Row title="Replace exercise" divider onPress={onReplace} /> : null}
    </DesignSheet>
  );
}

/** Inventory §1.7 "Replace": the plan's own substitutions (Ruling 6). */
export function ReplaceSheet({ visible, options, onChoose, onClose }: { visible: boolean; options: PlanExercise[]; onChoose: (option: PlanExercise) => void; onClose: () => void }) {
  return (
    <DesignSheet visible={visible} onClose={onClose} title="Replace exercise">
      <Copy>Choose a coach-approved alternative.</Copy>
      {options.map((option, index) => <Row key={`${index}:${option.name}`} title={option.name} divider={index > 0} onPress={() => { onClose(); onChoose(option); }} />)}
    </DesignSheet>
  );
}

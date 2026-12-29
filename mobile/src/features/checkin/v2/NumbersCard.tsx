import { Pressable, View } from 'react-native';

import { Icon, PillButton, Surface, Text, useDesignTheme } from '@/design';
import type { FormState } from '../model';
import { CHECK_IN_NUMBERS, type NumberRow } from './checkin-questions';
import { formatNumber } from '@/design/NumberStepper';

/**
 * "Your numbers" (inventory §1.4 step 7) with sleep hours as the second row (decision 4) and the macros behind
 * "Add macros" (decision 5). A row shows its answer, or last time's value as a hint. Nothing is filled until
 * the client chooses a value or "All same as last time"; only a day whose meals are all logged brings its
 * calories and macros along, and a row says so.
 */
export function NumbersCard({ form, last, fromMeals, mealsOffer = null, showMacros, onShowMacros, onOpen, onSameAsLast, onContinue }: {
  form: FormState;
  last: Partial<Record<NumberRow['id'], number | null>>;
  /** The rows whose number is the one of the day's logged meals. */
  fromMeals?: ReadonlySet<string>;
  /** What the logged meals say so far, to be used with a tap. */
  mealsOffer?: { label: string; onPress: () => void } | null;
  showMacros: boolean;
  onShowMacros: () => void;
  onOpen: (id: NumberRow['id']) => void;
  onSameAsLast: (() => void) | null;
  onContinue: () => void;
}) {
  const { colors } = useDesignTheme();
  const macrosShown = showMacros || CHECK_IN_NUMBERS.some((row) => row.macro && form[row.id] !== null);
  const rows = CHECK_IN_NUMBERS.filter((row) => !row.macro || macrosShown);
  return (
    <Surface variant="raised" style={{ padding: 22, paddingTop: 28 }}>
      <Text variant="kicker" tone="brandInk">Your numbers</Text>
      <Text variant="question" accessibilityRole="header" style={{ marginTop: 12, marginBottom: 8 }}>Your numbers</Text>
      <Text tone="muted" style={{ marginBottom: 20 }}>Review today’s numbers. Tap any row to adjust it.</Text>
      <Surface variant="sunken" style={{ borderRadius: 21, paddingVertical: 4, paddingHorizontal: 14 }}>
        {rows.map((row, index) => {
          const value = form[row.id];
          const previous = last[row.id];
          const isFromMeals = fromMeals?.has(row.id) ?? false;
          const shown = value === null ? null : `${formatNumber(value, row.decimals)} ${row.unit}`;
          return (
            <Pressable key={row.id} onPress={() => onOpen(row.id)} accessibilityRole="button"
              accessibilityLabel={`${row.label}${row.macro ? ', optional' : ''}: ${shown ?? 'not answered'}${isFromMeals ? ', from your meals' : ''}${previous != null ? `. Last time ${formatNumber(previous, row.decimals)} ${row.unit}` : ''}`}
              style={{ minHeight: 68, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: index ? 1 : 0, borderTopColor: colors.line }}>
              {/* With large text the value gives way too, so the row's name isn't broken in the middle of a word. */}
              <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: '50%' }}>
                <Text variant="list">{row.macro ? `${row.label} (optional)` : row.label}</Text>
                {isFromMeals ? <Text>From your meals</Text> : null}
                <Text tone="muted">{previous != null ? `Last time · ${formatNumber(previous, row.decimals)} ${row.unit}` : 'No earlier value'}</Text>
              </View>
              <Text variant="bodyStrong" tone={value === null ? 'muted' : 'ink'} style={{ flexShrink: 1, textAlign: 'right' }}>{shown ?? 'Add'}</Text>
              <Icon name="arrow" size={17} />
            </Pressable>
          );
        })}
      </Surface>
      {!macrosShown ? (
        <Pressable onPress={onShowMacros} accessibilityRole="button" style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 }}>
          <Icon name="plus" size={17} color={colors.brandInk} />
          <Text variant="bodyStrong" tone="brandInk">Add macros</Text>
        </Pressable>
      ) : null}
      {mealsOffer ? (
        <Pressable onPress={mealsOffer.onPress} accessibilityRole="button" style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name="food" size={17} color={colors.brandInk} />
          <Text variant="bodyStrong" tone="brandInk" style={{ flex: 1 }}>{mealsOffer.label}</Text>
        </Pressable>
      ) : null}
      {onSameAsLast ? (
        <Pressable onPress={onSameAsLast} accessibilityRole="button" style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name="clock" size={17} color={colors.brandInk} />
          <Text variant="bodyStrong" tone="brandInk">All same as last time</Text>
        </Pressable>
      ) : null}
      <View style={{ marginTop: 12 }}><PillButton label="Continue" onPress={onContinue} testID="checkin-next" /></View>
    </Surface>
  );
}

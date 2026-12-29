import { Pressable, View, useWindowDimensions } from 'react-native';

import { pressedOnWeb, Text, useDesignScreenInsets, useDesignTheme } from '@/design';
import { format } from '@/lib/date-fns';
import { calendarDaysEnding, parseLocalDate } from '@/lib/dates';
import { designRadius } from '@/theme/tokens';

/** The days that can be opened, today included. */
export const DAYS_SHOWN = 7;
const TOUCH = 44;
const PADDING = 4;

const labelOf = (date: string, today: boolean, complete: boolean) => `${format(parseLocalDate(date), 'EEEE d MMMM')}${today ? ', today' : ''}${complete ? ', all meals logged' : ''}`;

/** The last seven days, today last. `complete`: the days whose meals are all logged; they have a dot. */
export function DayStrip({ today, day, complete, onChoose }: { today: string; day: string; complete: ReadonlySet<string>; onChoose: (day: string) => void }) {
  const { colors, shadow } = useDesignTheme();
  const { width } = useWindowDimensions();
  const { paddingHorizontal: gutter } = useDesignScreenInsets(true);
  // Seven days of 44 don't fit between the margins of a 320 px phone. There the strip goes a little beyond them, to both sides.
  const beyond = Math.max(0, (DAYS_SHOWN * TOUCH + 2 * PADDING - (width - 2 * gutter)) / 2);
  return (
    <View testID="day-strip" style={{ flexDirection: 'row', padding: PADDING, marginHorizontal: -beyond, marginBottom: 12, borderRadius: designRadius.tile, backgroundColor: colors.sunken, boxShadow: shadow.inset }}>
      {calendarDaysEnding(today, DAYS_SHOWN).map((date) => {
        const selected = date === day;
        const isComplete = complete.has(date);
        return (
          <Pressable
            key={date}
            onPress={() => onChoose(date)}
            accessibilityRole="button"
            accessibilityLabel={labelOf(date, date === today, isComplete)}
            accessibilityState={{ selected }}
            {...pressedOnWeb(selected)}
            style={({ pressed }) => ({ flex: 1, minHeight: 52, borderRadius: designRadius.tile - PADDING, alignItems: 'center', justifyContent: 'center', paddingBottom: 6, paddingTop: 4, backgroundColor: selected ? colors.raised : 'transparent', boxShadow: selected ? shadow.raised : undefined, opacity: pressed ? 0.7 : 1 })}
          >
            <Text tone={selected || date === today ? 'ink' : 'muted'} numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ lineHeight: 17 }}>{format(parseLocalDate(date), 'EEE')}</Text>
            <Text variant="button" tone={selected || date === today ? 'ink' : 'muted'} numberOfLines={1} maxFontSizeMultiplier={1.3}>{format(parseLocalDate(date), 'd')}</Text>
            {isComplete ? <View testID="day-complete" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', bottom: 3, width: 4, height: 4, borderRadius: 2, backgroundColor: colors.success }} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

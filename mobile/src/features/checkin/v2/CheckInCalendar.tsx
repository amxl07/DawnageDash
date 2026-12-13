import { addMonths, format, getDaysInMonth } from '@/lib/date-fns';
import { Pressable, View } from 'react-native';

import { Icon, Surface, Text, useDesignTheme } from '@/design';
import { parseLocalDate } from '@/lib/dates';

export type CalendarMark = 'done' | 'queued' | 'blocked';
export type CheckInCalendarProps = {
  /** YYYY-MM */
  month: string;
  today: string;
  /** The earliest month that can be shown, YYYY-MM. */
  minMonth: string;
  marked: Record<string, CalendarMark>;
  onMonth: (month: string) => void;
  onSelect: (date: string) => void;
};

const MARK_LABEL: Record<CalendarMark, string> = { done: 'checked in', queued: 'saved on this device', blocked: 'needs attention' };

/** The prototype's history calendar (inventory §1.5), with real months and 44 pt day cells. */
export function CheckInCalendar({ month, today, minMonth, marked, onMonth, onSelect }: CheckInCalendarProps) {
  const { colors } = useDesignTheme();
  const first = parseLocalDate(`${month}-01`);
  const current = today.slice(0, 7);
  const offset = (first.getDay() + 6) % 7;
  const days = Array.from({ length: getDaysInMonth(first) }, (_, index) => format(new Date(first.getFullYear(), first.getMonth(), index + 1), 'yyyy-MM-dd'));
  const cells: (string | null)[] = [...Array<null>(offset).fill(null), ...days];
  while (cells.length % 7) cells.push(null);
  const step = (delta: number) => onMonth(format(addMonths(first, delta), 'yyyy-MM'));
  const arrow = (label: string, delta: number, disabled: boolean) => (
    <Pressable onPress={() => step(delta)} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }}
      style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.3 : 1, transform: delta < 0 ? [{ rotate: '180deg' }] : undefined }}>
      <Icon name="arrow" size={20} />
    </Pressable>
  );
  return (
    // Seven touching cells across the card: ≥ 44 pt each down to a 360 dp screen (20 pt gutters, 4 pt card padding).
    <Surface variant="raised" style={{ paddingVertical: 17, paddingHorizontal: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 13 }}>
        {arrow('Previous month', -1, month <= minMonth)}
        <Text variant="bodyStrong" accessibilityRole="header" style={{ flex: 1, textAlign: 'center' }}>{format(first, 'MMMM yyyy')}</Text>
        {arrow('Next month', 1, month >= current)}
      </View>
      <View style={{ flexDirection: 'row', marginTop: 4 }}>
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((letter, index) => (
          <Text key={index} tone="muted" accessibilityElementsHidden importantForAccessibility="no" style={{ flex: 1, textAlign: 'center', lineHeight: 24 }}>{letter}</Text>
        ))}
      </View>
      {Array.from({ length: cells.length / 7 }, (_, row) => (
        <View key={row} style={{ flexDirection: 'row', marginTop: 2 }}>
          {cells.slice(row * 7, row * 7 + 7).map((date, index) => {
            if (!date) return <View key={index} style={{ flex: 1 }} />;
            const mark = marked[date];
            const isToday = date === today;
            const future = date > today;
            const fill = isToday ? colors.brandFill : mark === 'done' || mark === 'queued' ? colors.ink : 'transparent';
            const ink = isToday ? colors.onBrandFill : mark === 'done' || mark === 'queued' ? colors.canvas : colors.muted;
            const state = mark ? MARK_LABEL[mark] : future ? 'upcoming' : isToday ? 'today' : 'no check-in';
            return (
              <Pressable key={date} onPress={() => onSelect(date)} disabled={future} accessibilityRole="button"
                accessibilityLabel={`${format(parseLocalDate(date), 'EEEE d MMMM')}, ${state}`} accessibilityState={{ disabled: future }}
                style={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', opacity: future ? 0.4 : 1 }}>
                <View style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: fill,
                  borderWidth: mark === 'blocked' ? 2 : 0, borderColor: colors.brand }}>
                  <Text style={{ color: ink }}>{Number(date.slice(8))}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </Surface>
  );
}

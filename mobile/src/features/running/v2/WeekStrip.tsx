import { View } from 'react-native';

import { Icon, Surface, Text, useDesignTheme } from '@/design';
import { runDate, WEEKDAYS } from '../../../../../shared/running-plan';
import type { RunItem } from '../running-model';
import { STATE_WORDS } from './RunCard';

/** Monday to Sunday, with a shoe on the days of the runs. It is read out as one sentence. */
export function WeekStrip({ firstMonday, week, items, today, name }: { firstMonday: string; week: number; items: RunItem[]; today: string; name: string }) {
  const { colors } = useDesignTheme();
  const said = items.map((item) => `${WEEKDAYS[item.run.day - 1]}, ${STATE_WORDS[item.state].label.toLowerCase()}.`).join(' ');
  return (
    <Surface variant="sunken" accessible accessibilityLabel={items.length ? `Runs in ${name}: ${said}` : `No runs in ${name}`} style={{ flexDirection: 'row', gap: 3, padding: 7, borderRadius: 24, marginBottom: 12 }}>
      {WEEKDAYS.map((day, index) => {
        const cell = (
          <View style={{ alignItems: 'center', gap: 5, paddingTop: 8, paddingBottom: 7 }}>
            <Text tone="muted" maxFontSizeMultiplier={1.3}>{day.slice(0, 3)}</Text>
            <View style={{ height: 22, justifyContent: 'center' }}>
              {items.some((item) => item.run.day === index + 1)
                ? <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' }}><Icon name="run" size={14} color={colors.brandInk} /></View>
                : <Text tone="muted" maxFontSizeMultiplier={1.3}>–</Text>}
            </View>
          </View>
        );
        return <View key={day} style={{ flex: 1 }}>{runDate(firstMonday, week, index + 1) === today ? <Surface variant="raised" style={{ borderRadius: 17 }}>{cell}</Surface> : cell}</View>;
      })}
    </Surface>
  );
}

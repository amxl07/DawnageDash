import { View } from 'react-native';

import { Text, useDesignTheme } from '@/design';
import { paceText } from '../../../../../shared/running-plan';
import { CardTitle, LINE, RunCardSurface } from './parts';

const pace = (seconds: number) => paceText(1, seconds) ?? '';

/** The Zone 2 pace week by week: a higher bar is a faster week. It praises only when the newest week is faster than the first. */
export function FasterCard({ paces }: { paces: { week: number; secondsPerKm: number }[] }) {
  const { colors } = useDesignTheme();
  const first = paces[0];
  const newest = paces.at(-1);
  if (!first || !newest || paces.length < 2) return null;
  const all = paces.map((each) => each.secondsPerKm);
  const [fastest, slowest] = [Math.min(...all), Math.max(...all)];
  const change = `${pace(first.secondsPerKm).replace(' /km', '')} → ${pace(newest.secondsPerKm)}`;
  const faster = newest.secondsPerKm < first.secondsPerKm;
  return (
    <RunCardSurface>
      <CardTitle>{faster ? 'Same effort, faster' : 'Your Zone 2 pace'}</CardTitle>
      <Text tone="muted" style={{ ...LINE, marginTop: 4 }}>{faster ? `Your Zone 2 pace: ${change}` : change}</Text>
      <View accessible accessibilityRole="image" accessibilityLabel={`Zone 2 pace by week. ${paces.map((each) => `Week ${each.week}: ${pace(each.secondsPerKm)}.`).join(' ')}`}>
        <View style={{ height: 64, flexDirection: 'row', alignItems: 'flex-end', gap: 5, marginTop: 12 }}>
          {paces.map((each) => (
            <View key={each.week} style={{ flex: 1, maxWidth: 34, borderRadius: 7, height: 26 + Math.round(((slowest - each.secondsPerKm) / (slowest - fastest || 1)) * 38), backgroundColor: each === newest ? colors.brand : colors.line }} />
          ))}
        </View>
        <Text tone="muted" style={{ marginTop: 6 }}>{`Week ${first.week} to week ${newest.week}`}</Text>
      </View>
    </RunCardSurface>
  );
}

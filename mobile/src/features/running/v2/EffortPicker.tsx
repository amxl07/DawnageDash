import { Pressable, View } from 'react-native';

import { Text, useDesignTheme } from '@/design';
import { designRadius } from '@/theme/tokens';
import { effortFeel } from '../running-model';
import { RunChip } from './parts';

const ROWS = [[1, 2, 3, 4, 5], [6, 7, 8, 9, 10]];
const wordOf = (effort: number) => effortFeel(effort).split(':')[0].toLowerCase();

/** Effort from 1 to 10 in two rows of five, so that every button is large enough on a small phone. The target has a dot, and is named below. */
export function EffortPicker({ value, target, onChange }: { value: number | null; target: number | null; onChange: (effort: number) => void }) {
  const { colors, shadow } = useDesignTheme();
  return (
    <View>
      <View accessibilityRole="radiogroup" accessibilityLabel="How hard was it?" style={{ gap: 8 }}>
        {ROWS.map((row) => (
          <View key={row[0]} testID="effort-row" style={{ flexDirection: 'row', gap: 8 }}>
            {row.map((effort) => {
              const checked = effort === value;
              return (
                <Pressable
                  key={effort}
                  onPress={() => onChange(effort)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked }}
                  accessibilityLabel={`${effort}, ${wordOf(effort)}${effort === target ? ', your target' : ''}`}
                  style={{ flex: 1, minHeight: 46, borderRadius: designRadius.pill, borderWidth: 2, borderColor: checked ? colors.brandInk : 'transparent', backgroundColor: checked ? colors.soft : colors.sunken, boxShadow: checked ? undefined : shadow.inset, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Text variant="button" tone={checked ? 'brandInk' : 'ink'}>{String(effort)}</Text>
                  {effort === target ? <View style={{ position: 'absolute', bottom: 5, width: 5, height: 5, borderRadius: 3, backgroundColor: colors.brandInk }} /> : null}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginTop: 8 }}>
        <Text tone="muted">Comfortable</Text>
        {target === null ? null : <RunChip label={`Target ${target}`} tone="brand" />}
        <Text tone="muted">Max effort</Text>
      </View>
    </View>
  );
}

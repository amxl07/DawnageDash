import { Pressable, View } from 'react-native';

import { designRadius } from '@/theme/tokens';
import { pressedOnWeb } from './pressedOnWeb';
import { Text } from './Text';
import { useDesignTheme } from './theme';

/** The prototype's .segmented control. Each option says its label and whether it is selected. */
export function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (value: T) => void;
}) {
  const { colors, shadow } = useDesignTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ minHeight: 48, padding: 5, borderRadius: designRadius.pill, backgroundColor: colors.sunken, boxShadow: shadow.inset, flexDirection: 'row', marginBottom: 20 }}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => { if (!selected) onChange(option.value); }}
            accessibilityRole="button"
            accessibilityLabel={option.label}
            accessibilityState={{ selected }}
            {...pressedOnWeb(selected)}
            hitSlop={5}
            style={{ flex: 1, minHeight: 38, borderRadius: designRadius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: selected ? colors.raised : 'transparent', boxShadow: selected ? shadow.raised : undefined }}
          >
            <Text variant={selected ? 'bodyStrong' : 'body'} tone={selected ? 'ink' : 'muted'}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

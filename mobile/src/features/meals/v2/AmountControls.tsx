import { Pressable, View } from 'react-native';

import { Icon, Text, useDesignTheme, type IconName } from '@/design';
import { designRadius } from '@/theme/tokens';

/** − and + around an amount. `less` and `more` are null where it can't go any further; `open` when a tap on the amount shows more about it. */
export function Stepper({ amount, about, less, more, open }: {
  amount: string; about: string; less: (() => void) | null; more: (() => void) | null; open?: { isOpen: boolean; onPress: () => void };
}) {
  const { colors, shadow } = useDesignTheme();
  const words = <Text variant="button" style={{ textAlign: 'center', textDecorationLine: open ? 'underline' : 'none', textDecorationColor: colors.muted }}>{amount}</Text>;
  const step = (icon: IconName, label: string, onPress: (() => void) | null) => (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={`${label} ${about}`} accessibilityState={{ disabled: !onPress }}
      style={({ pressed }) => ({ width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', opacity: onPress ? (pressed ? 0.6 : 1) : 0.35 })}>
      <Icon name={icon} size={17} />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'stretch', flexShrink: 1, borderRadius: designRadius.pill, backgroundColor: colors.sunken, boxShadow: shadow.inset }}>
      {step('minus', 'Less', less)}
      {open ? (
        <Pressable onPress={open.onPress} accessibilityRole="button" accessibilityLabel={`Amount of ${about}: ${amount}`} accessibilityLiveRegion="polite" accessibilityState={{ expanded: open.isOpen }} aria-expanded={open.isOpen}
          style={({ pressed }) => ({ minWidth: 60, minHeight: 44, flexShrink: 1, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>{words}</Pressable>
      ) : <View accessibilityLiveRegion="polite" style={{ minWidth: 60, flexShrink: 1, justifyContent: 'center' }}>{words}</View>}
      {step('plus', 'More', more)}
    </View>
  );
}

/** Pills of which one is chosen, or none yet. They share a line where they fit in one. */
export function Choices({ label, options, chosen, onChoose, fill = false }: { label: string; options: string[]; chosen: string | null; onChoose: (option: string) => void; fill?: boolean }) {
  const { colors, shadow } = useDesignTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
      {options.map((option) => {
        const checked = option === chosen;
        return (
          <Pressable key={option} onPress={() => onChoose(option)} accessibilityRole="radio" accessibilityLabel={option} aria-checked={checked}
            style={({ pressed }) => ({
              flexGrow: fill ? 1 : 0, minHeight: 44, minWidth: 52, alignItems: 'center', justifyContent: 'center', paddingHorizontal: fill ? 8 : 14, borderRadius: designRadius.pill, opacity: pressed ? 0.7 : 1,
              borderWidth: 1, borderColor: checked ? colors.brandInk : 'transparent', backgroundColor: checked ? colors.soft : colors.sunken, boxShadow: checked ? undefined : shadow.inset,
            })}>
            <Text variant="button" tone={checked ? 'brandInk' : 'ink'}>{option}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

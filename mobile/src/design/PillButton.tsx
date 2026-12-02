import { Pressable } from 'react-native';

import { useMotion } from '@/theme';
import { designRadius } from '@/theme/tokens';
import { Text, type TextTone } from './Text';
import { useDesignTheme } from './theme';

export type PillButtonVariant = 'primary' | 'secondary' | 'brand';

/** Pill button. Brand buttons carry small white text, so they sit on brandFill, never on brand (decision 10). */
export function PillButton({ label, onPress, variant = 'primary', disabled = false, testID }: {
  label: string; onPress: () => void; variant?: PillButtonVariant; disabled?: boolean; testID?: string;
}) {
  const { colors, shadow } = useDesignTheme();
  const { reduced } = useMotion();
  const look = {
    primary: { backgroundColor: colors.ink, height: 52, tone: 'ink' as TextTone, labelColor: colors.canvas },
    secondary: { backgroundColor: colors.raised, height: 50, tone: 'ink' as TextTone, labelColor: colors.ink, boxShadow: shadow.raised },
    brand: { backgroundColor: colors.brandFill, height: 52, tone: 'onBrandFill' as TextTone, labelColor: colors.onBrandFill },
  }[variant];
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        height: look.height,
        borderRadius: designRadius.pill,
        paddingHorizontal: 24,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: look.backgroundColor,
        boxShadow: 'boxShadow' in look ? look.boxShadow : undefined,
        opacity: disabled ? 0.4 : 1,
        transform: [{ scale: pressed && !reduced ? 0.98 : 1 }],
      })}
    >
      <Text variant="button" tone={look.tone} style={{ color: look.labelColor }}>{label}</Text>
    </Pressable>
  );
}

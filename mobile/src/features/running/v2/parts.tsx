import type { ReactNode, Ref } from 'react';
import { Pressable, View } from 'react-native';

import { Icon, Surface, Text, useDesignTheme, type IconName } from '@/design';
import { CoachAvatar } from '@/features/coach/CoachAvatar';
import { designRadius } from '@/theme/tokens';

/** The running screens are read outdoors: their lines are a step larger than the kit's, as in the owner's design. */
export const LINE = { fontSize: 14, lineHeight: 20 } as const;
const CARD = { paddingVertical: 14, paddingHorizontal: 16 } as const;

export function RunChip({ label, tone = 'muted', icon }: { label: string; tone?: 'muted' | 'brand' | 'success' | 'danger'; icon?: IconName }) {
  const { colors } = useDesignTheme();
  const color = { muted: colors.muted, brand: colors.brandInk, success: colors.success, danger: colors.danger }[tone];
  return (
    <View style={{ minHeight: 24, borderRadius: designRadius.pill, backgroundColor: tone === 'brand' ? colors.soft : colors.sunken, flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 3, paddingHorizontal: 9 }}>
      {icon ? <Icon name={icon} size={14} color={color} /> : null}
      <Text variant="bodyStrong" style={{ color }}>{label}</Text>
    </View>
  );
}

/** `about` tells apart the buttons that look the same on several cards: "Log run, Run 2 · Thursday". */
export function RunButton({ ref, label, about, onPress, large = false, testID }: { ref?: Ref<View>; label: string; about?: string; onPress: () => void; large?: boolean; testID?: string }) {
  const { colors } = useDesignTheme();
  return (
    <Pressable
      ref={ref}
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={about ? `${label}, ${about}` : label}
      hitSlop={2}
      style={({ pressed }) => ({ minHeight: 44, minWidth: 44, borderRadius: designRadius.pill, backgroundColor: large ? colors.brandFill : 'transparent', alignItems: 'center', justifyContent: 'center', paddingHorizontal: large ? 18 : 7, opacity: pressed ? 0.7 : 1 })}
    >
      <Text variant="button" tone={large ? 'onBrandFill' : 'brandInk'}>{label}</Text>
    </Pressable>
  );
}

export function RunCardSurface({ children }: { children: ReactNode }) {
  return <Surface variant="raised" radius="list" style={{ ...CARD, marginBottom: 12 }}>{children}</Surface>;
}

export function CardTitle({ children }: { children: string }) {
  return <Text variant="button" accessibilityRole="header" style={{ fontSize: 15, lineHeight: 20, flexShrink: 1 }}>{children}</Text>;
}

/** The coach's note on a week or a run, or their reply. */
export function FromCoach({ kicker, body }: { kicker: string; body: string }) {
  return (
    <Surface variant="raised" radius="list" style={{ ...CARD, flexDirection: 'row', gap: 12, alignItems: 'flex-start', marginBottom: 12 }}>
      <CoachAvatar size="small" opens />
      <View style={{ flex: 1, gap: 4 }}>
        <Text variant="kicker" tone="brandInk">{kicker}</Text>
        <Text style={LINE}>{body}</Text>
      </View>
    </Surface>
  );
}

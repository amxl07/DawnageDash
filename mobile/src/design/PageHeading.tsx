import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { designRadius } from '@/theme/tokens';
import { Icon } from './Icon';
import { Text } from './Text';
import { useDesignTheme } from './theme';

/** The prototype's .page-heading: an eyebrow, the headline, and an optional accessory on the right. */
export function PageHeading({ kicker, title, accessory }: { kicker?: string; title: string; accessory?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 23 }}>
      <View style={{ flexShrink: 1, minWidth: 0 }}>
        {kicker ? <Text variant="label" tone="muted">{kicker}</Text> : null}
        <Text variant="headline" accessibilityRole="header">{title}</Text>
      </View>
      {accessory}
    </View>
  );
}

/** The prototype's .history-heading: back, an uppercase eyebrow and the title. */
export function SubpageHeading({ kicker, title, onBack }: { kicker: string; title: string; onBack: () => void }) {
  const { colors, shadow } = useDesignTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 20 }}>
      <Pressable
        onPress={onBack}
        accessibilityRole="button"
        accessibilityLabel="Back"
        hitSlop={4}
        style={({ pressed }) => ({ width: 44, height: 44, borderRadius: designRadius.pill, backgroundColor: colors.raised, boxShadow: shadow.raised, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}
      >
        <View style={{ transform: [{ rotate: '180deg' }] }}><Icon name="arrow" size={19} color={colors.ink} /></View>
      </Pressable>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="kicker" tone="muted">{kicker}</Text>
        <Text variant="title" accessibilityRole="header">{title}</Text>
      </View>
    </View>
  );
}

export function SectionTitle({ title }: { title: string }) {
  return <Text variant="section" accessibilityRole="header" style={{ marginTop: 31, marginBottom: 13 }}>{title}</Text>;
}

import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { designRadius } from '@/theme/tokens';
import { Icon, type IconName } from './Icon';
import { Surface } from './Surface';
import { Text } from './Text';
import { useDesignTheme } from './theme';

/** The prototype's .list-group: rows on one raised card. */
export function ListGroup({ children }: { children: ReactNode }) {
  return <Surface variant="raised" radius="list" style={{ overflow: 'hidden' }}>{children}</Surface>;
}

/** A list-group row: icon well, title and subtitle, chevron. */
export function ListRow({ title, subtitle, icon, onPress, divider = false, disabled = false, busy = false, testID, accessibilityLabel }: {
  title: string; subtitle?: string; icon?: IconName; onPress: () => void; divider?: boolean; disabled?: boolean; busy?: boolean; testID?: string; accessibilityLabel?: string;
}) {
  const { colors } = useDesignTheme();
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled || busy}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? (subtitle ? `${title}, ${subtitle}` : title)}
      accessibilityState={{ disabled: disabled || busy, busy }}
      style={({ pressed }) => ({
        minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 15,
        borderTopWidth: divider ? 1 : 0, borderTopColor: colors.line, opacity: disabled || busy ? 0.6 : pressed ? 0.7 : 1,
      })}
    >
      {icon ? (
        <View style={{ width: 40, height: 40, borderRadius: designRadius.pill, backgroundColor: colors.sunken, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icon} size={20} color={colors.ink} />
        </View>
      ) : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="list">{title}</Text>
        {subtitle ? <Text variant="body" tone="muted" style={{ marginTop: 4 }}>{subtitle}</Text> : null}
      </View>
      <Icon name="arrow" size={22} color={colors.ink} />
    </Pressable>
  );
}

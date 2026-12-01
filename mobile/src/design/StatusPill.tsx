import { View } from 'react-native';

import { designRadius } from '@/theme/tokens';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';
import { useDesignTheme } from './theme';

/** The prototype's .status pill, e.g. "Coach assigned". */
export function StatusPill({ label, icon = 'check', tone = 'brand' }: { label: string; icon?: IconName; tone?: 'brand' | 'muted' }) {
  const { colors, shadow } = useDesignTheme();
  const color = tone === 'brand' ? colors.brandInk : colors.muted;
  return (
    <View style={{ minHeight: 32, borderRadius: designRadius.pill, backgroundColor: colors.raised, boxShadow: shadow.raised, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 13, paddingVertical: 5, alignSelf: 'flex-start' }}>
      <Icon name={icon} size={13} color={color} />
      <Text variant="body" style={{ color }}>{label}</Text>
    </View>
  );
}

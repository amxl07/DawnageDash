import { CloudOff } from '@/components/icons/lucide';
import { View } from 'react-native';

import { OFFLINE_MESSAGE } from '@/lib/offline-state';
import { iconSize, radius, spacing, useTheme } from '@/theme';
import { Text } from './Text';

/**
 * The offline strip inside a stack screen's own layout (logger, check-in, settings…), so it takes space
 * instead of covering the close button or a header control. Tab screens use the floating root strip.
 */
export function InlineOfflineNotice() {
  const { colors } = useTheme();
  return (
    <View
      testID="inline-offline-notice"
      role="alert"
      accessibilityLiveRegion="polite"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.xs,
        borderRadius: radius.pill,
        paddingHorizontal: spacing.md,
        paddingVertical: spacing.sm,
        marginBottom: spacing.md,
        backgroundColor: colors.elevated,
        borderWidth: 1,
        borderColor: colors.border,
      }}
    >
      <CloudOff size={iconSize.sm} color={colors.gold} strokeWidth={2} accessible={false} />
      <Text variant="bodySm" style={{ flexShrink: 1 }}>{OFFLINE_MESSAGE}</Text>
    </View>
  );
}

import { useNetInfo } from '@react-native-community/netinfo';
import { CloudOff } from 'lucide-react-native';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { iconSize, radius, spacing, useTheme } from '@/theme';
import { Text } from './ui';

/** Where the v2 strip sits: below the logo header while it shows (Task 3 fills this in). */
export function setOfflineNoticeTop(_top: number | null): void {}

const MESSAGE = "You're offline. Connect to the internet to sign in and keep using Dawnage.";

/**
 * The app is online-first: whenever the phone has no internet (including Wi-Fi without internet),
 * every screen, sign-in included, shows this until the connection is back. Unknown state shows nothing.
 */
export function OfflineNotice() {
  const { isConnected, isInternetReachable } = useNetInfo();
  const { top } = useSafeAreaInsets();
  const { colors } = useTheme();
  if (isConnected !== false && isInternetReachable !== false) return null;

  return (
    <View
      pointerEvents="none"
      role="alert"
      accessibilityLiveRegion="polite"
      style={{ position: 'absolute', top: top + spacing.xs, left: spacing.md, right: spacing.md, alignItems: 'center' }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.xs,
          borderRadius: radius.pill,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.sm,
          backgroundColor: colors.elevated,
          borderWidth: 1,
          borderColor: colors.border,
        }}
      >
        <CloudOff size={iconSize.sm} color={colors.gold} strokeWidth={2} accessible={false} />
        <Text variant="bodySm" style={{ flexShrink: 1 }}>{MESSAGE}</Text>
      </View>
    </View>
  );
}

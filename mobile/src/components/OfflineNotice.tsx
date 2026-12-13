import { useNetInfo } from '@react-native-community/netinfo';
import { CloudOff } from '@/components/icons/lucide';
import { useEffect, useSyncExternalStore } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, Text as DesignText, useDesignTheme } from '@/design';
import { useAuth } from '@/contexts/AuthContext';
import { useDesign } from '@/design/variant';
import { OFFLINE_MESSAGE, OFFLINE_SIGN_IN_MESSAGE, setAppOffline, useInlineOfflineOwners } from '@/lib/offline-state';
import { iconSize, radius, spacing, useTheme } from '@/theme';
import { designRadius } from '@/theme/tokens';
import { Text } from './ui';

// The v2 logo header reports its bottom edge while it shows, so the strip sits below it, not over the logo.
let headerBottom: number | null = null;
const listeners = new Set<() => void>();
export function setOfflineNoticeTop(top: number | null): void {
  if (top === headerBottom) return;
  headerBottom = top;
  listeners.forEach((listener) => listener());
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const readTop = () => headerBottom;

/**
 * Online-first with a gym-ready pack: whenever the phone has no internet (including Wi-Fi without
 * internet) this strip says so until the connection is back. Unknown state shows nothing. It floats on
 * tab screens and sign-in; stack screens show it in their own layout instead (InlineOfflineNotice).
 */
export function OfflineNotice() {
  const { isConnected, isInternetReachable } = useNetInfo();
  const offline = isConnected === false || isInternetReachable === false;
  const { session } = useAuth();
  const inlineOwners = useInlineOfflineOwners();
  const shell = useDesign('shell');
  useEffect(() => { setAppOffline(offline); }, [offline]);
  if (!offline || inlineOwners > 0) return null;
  const message = session ? OFFLINE_MESSAGE : OFFLINE_SIGN_IN_MESSAGE;
  return shell === 'v2' && session ? <DesignOfflineNotice message={message} /> : <ClassicOfflineNotice message={message} />;
}

/** The prototype's .offline-global strip. */
function DesignOfflineNotice({ message }: { message: string }) {
  const { top } = useSafeAreaInsets();
  const headerTop = useSyncExternalStore(subscribe, readTop);
  const { colors } = useDesignTheme();
  return (
    <View
      testID="offline-notice"
      pointerEvents="none"
      role="alert"
      accessibilityLiveRegion="polite"
      style={{ position: 'absolute', top: headerTop ?? top + 8, left: 20, right: 20, zIndex: 12 }}
    >
      <View
        testID="offline-notice-pill"
        style={{ minHeight: 36, borderRadius: designRadius.pill, backgroundColor: colors.ink, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingVertical: 6, paddingHorizontal: 13 }}
      >
        <Icon name="clock" size={15} color={colors.canvas} />
        <DesignText variant="body" style={{ color: colors.canvas, flexShrink: 1 }}>{message}</DesignText>
      </View>
    </View>
  );
}

function ClassicOfflineNotice({ message }: { message: string }) {
  const { top } = useSafeAreaInsets();
  const { colors } = useTheme();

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
        <Text variant="bodySm" style={{ flexShrink: 1 }}>{message}</Text>
      </View>
    </View>
  );
}

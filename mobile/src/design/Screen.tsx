import { useScrollToTop } from 'expo-router/react-navigation';
import { useRef, useState, type ReactNode, type RefObject } from 'react';
import { RefreshControl, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PAGE_END, useFloatingTabBarClearance } from '@/components/navigation/NavigationChrome';
import { OFFLINE_MESSAGE, useInlineOfflineNotice } from '@/lib/offline-state';
import { getResponsiveMode } from '@/theme';
import { designRadius, designShadow, designSpacing } from '@/theme/tokens';
import { Icon } from './Icon';
import { Text } from './Text';
import { useDesignTheme } from './theme';

/** Padding for a v2 screen. Tab roots sit under the logo header and clear the floating bar; subpages own the safe areas. */
export function useDesignScreenInsets(root: boolean, footerHeight = 0): { paddingTop: number; paddingBottom: number; paddingHorizontal: number } {
  const clearance = useFloatingTabBarClearance();
  const safe = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const paddingHorizontal = getResponsiveMode(width, fontScale) === 'compact' ? designSpacing.gutterCompact : designSpacing.gutter;
  return root
    ? { paddingTop: 4, paddingBottom: clearance ?? PAGE_END, paddingHorizontal }
    : { paddingTop: safe.top + 16, paddingBottom: safe.bottom + PAGE_END + footerHeight, paddingHorizontal };
}

/** The v2 offline strip inside a subpage's own layout, so it never covers a control. */
function InlineOffline() {
  const { colors } = useDesignTheme();
  return (
    <View testID="inline-offline-notice" role="alert" accessibilityLiveRegion="polite" style={{ minHeight: 36, borderRadius: designRadius.pill, backgroundColor: colors.ink, flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 6, paddingHorizontal: 13, marginBottom: 14 }}>
      <Icon name="clock" size={15} color={colors.canvas} />
      <Text variant="body" style={{ color: colors.canvas, flexShrink: 1 }}>{OFFLINE_MESSAGE}</Text>
    </View>
  );
}

/** What of a page is on the screen: how far it is scrolled, and the height of the screen's part of it, with what a bar or a footer covers. */
export type SeenPart = { y: number; height: number };

export function DesignScreen({ children, root = false, footer, refreshing = false, onRefresh, testID, scrollRef: external, seen }: {
  children: ReactNode; root?: boolean; footer?: ReactNode; refreshing?: boolean; onRefresh?: () => void; testID?: string;
  /** A screen's own ref, when its logic scrolls (e.g. to an error summary). */
  scrollRef?: RefObject<ScrollView | null>;
  /** Kept up to date for a screen that has to know where its page is before it scrolls. While another page covers it, it is what it was. */
  seen?: RefObject<SeenPart>;
}) {
  const { colors } = useDesignTheme();
  const safe = useSafeAreaInsets();
  const own = useRef<ScrollView>(null);
  const scrollRef = external ?? own;
  useScrollToTop(scrollRef);
  const [footerHeight, setFooterHeight] = useState(0);
  const insets = useDesignScreenInsets(root, footer ? footerHeight : 0);
  const offline = useInlineOfflineNotice(!root);
  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ScrollView
        ref={scrollRef}
        testID={testID}
        style={{ flex: 1 }}
        contentContainerStyle={insets}
        keyboardShouldPersistTaps="handled"
        // iOS keeps a focused field above the keyboard; Android resizes the window (Expo's default).
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
        onLayout={seen ? ({ nativeEvent }) => { if (nativeEvent.layout.height) seen.current.height = nativeEvent.layout.height; } : undefined}
        onScroll={seen ? ({ nativeEvent }) => { if (nativeEvent.layoutMeasurement.height) seen.current.y = nativeEvent.contentOffset.y; } : undefined}
        scrollEventThrottle={seen ? 16 : undefined}
        refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.muted} /> : undefined}
      >
        {offline ? <InlineOffline /> : null}
        {children}
      </ScrollView>
      {footer ? (
        <View
          onLayout={(event) => setFooterHeight(event.nativeEvent.layout.height)}
          style={{ position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: colors.canvas, boxShadow: designShadow.sheet, paddingTop: 14, paddingHorizontal: insets.paddingHorizontal, paddingBottom: safe.bottom + 16 }}
        >
          {footer}
        </View>
      ) : null}
    </View>
  );
}

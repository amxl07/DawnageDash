import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, View, useWindowDimensions, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FloatingTabBarContext, PAGE_END } from '@/components/navigation/NavigationChrome';
import { useCheckInTabStatus } from '@/components/navigation/useCheckInTabStatus';
import { Icon, Text, useDesignTheme, type IconName } from '@/design';
import { getResponsiveMode, useMotion } from '@/theme';
import { designMotion, designRadius, designShadow } from '@/theme/tokens';
import { AppHeader } from './AppHeader';

/**
 * Redesign v2 shell (tab bar spec, decision 2): expo-router JS tabs with a custom floating capsule.
 * Everything tab-bar related lives in this file, so going back to NativeTabs is a one-file change.
 */

const TABS: { name: string; label: string; icon: IconName; testID: string }[] = [
  { name: 'index', label: 'Home', icon: 'home', testID: 'tab-home' },
  { name: 'check-in', label: 'Check In', icon: 'check', testID: 'tab-checkin' },
  { name: 'plans', label: 'Training', icon: 'training', testID: 'tab-training' },
  { name: 'nutrition', label: 'Nutrition', icon: 'food', testID: 'tab-nutrition' },
  { name: 'more', label: 'You', icon: 'user', testID: 'tab-you' },
];

/**
 * Capsule size and position; `clearance` is how far tab roots pad their bottom. Large text, or a screen under
 * 360 wide where the icon-plus-pill row cannot fit, labels every tab and gives each an equal share.
 */
export function tabBarMetrics(fontScale: number, safeBottom: number, width: number) {
  const labelAll = getResponsiveMode(width, fontScale) === 'compact';
  const height = labelAll ? 76 : 64;
  const bottom = Math.max(safeBottom - 8, 16);
  return { height, side: labelAll ? 12 : 20, bottom, clearance: height + bottom + PAGE_END, labelAll };
}

function useKeyboardVisible(): boolean {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const [show, hide] = Platform.OS === 'ios' ? ['keyboardWillShow', 'keyboardWillHide'] as const : ['keyboardDidShow', 'keyboardDidHide'] as const;
    const subscriptions = [Keyboard.addListener(show, () => setVisible(true)), Keyboard.addListener(hide, () => setVisible(false))];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, []);
  return visible;
}

export function DesignTabBar({ state, navigation }: BottomTabBarProps) {
  const { colors } = useDesignTheme();
  const { reduced } = useMotion();
  const { fontScale, width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { needsCheckIn } = useCheckInTabStatus();
  const keyboardVisible = useKeyboardVisible();
  if (keyboardVisible) return null;

  const metrics = tabBarMetrics(fontScale, insets.bottom, width);
  const transition = reduced ? undefined : {
    // satisfies keeps the literal names Reanimated's type needs (string[] only passes where Expo's web types are loaded).
    transitionProperty: ['minWidth', 'backgroundColor'] satisfies (keyof ViewStyle)[],
    transitionDuration: designMotion.duration.rise,
    transitionTimingFunction: designMotion.easing,
  };

  return (
    <View
      accessibilityRole="tablist"
      style={{
        position: 'absolute', left: metrics.side, right: metrics.side, bottom: metrics.bottom, height: metrics.height,
        borderRadius: designRadius.pill, backgroundColor: colors.tab, boxShadow: designShadow.tabBar,
        flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', padding: 7,
      }}
    >
      {state.routes.map((route, index) => {
        const tab = TABS.find((item) => item.name === route.name);
        if (!tab) return null;
        const focused = state.index === index;
        const dot = tab.name === 'check-in' && needsCheckIn && !focused;
        const showLabel = focused || metrics.labelAll;
        const spoken = dot ? `${tab.label}, due today` : tab.label;
        // iOS ignores the tab role (React Navigation does the same): a button that says its position.
        const ios = Platform.OS === 'ios';
        const onPress = () => {
          const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
        };
        return (
          <Pressable
            key={route.key}
            testID={tab.testID}
            accessibilityRole={ios ? 'button' : 'tab'}
            accessibilityState={{ selected: focused }}
            accessibilityLabel={ios ? `${spoken}, tab, ${index + 1} of ${state.routes.length}` : spoken}
            onPress={onPress}
            onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
            style={({ pressed }) => ({ flex: metrics.labelAll ? 1 : undefined, flexShrink: 1, transform: pressed && !reduced ? [{ scale: 0.98 }] : undefined })}
          >
            <Animated.View
              style={[{
                height: metrics.labelAll ? metrics.height - 14 : 50,
                minWidth: focused && !metrics.labelAll ? 104 : 49,
                paddingHorizontal: metrics.labelAll ? 4 : 13,
                borderRadius: designRadius.pill,
                backgroundColor: focused ? colors.tabActive : 'transparent',
                boxShadow: focused ? designShadow.activeTab : undefined,
                flexDirection: metrics.labelAll ? 'column' : 'row',
                alignItems: 'center', justifyContent: 'center', gap: metrics.labelAll ? 2 : 7,
              }, transition]}
            >
              <View>
                <Icon name={tab.icon} color={focused ? colors.brand : colors.tabInk} />
                {/* A 6pt coral dot with a white ring: coral alone is under 3:1 on the light capsule. */}
                {dot ? <View testID="tab-checkin-dot" style={{ position: 'absolute', right: -5.5, top: -4.5, width: 9, height: 9, borderRadius: 4.5, backgroundColor: colors.brand, borderWidth: 1.5, borderColor: colors.tabInk }} /> : null}
              </View>
              {showLabel ? (
                <Text
                  variant="bodyStrong"
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  style={{ color: focused ? colors.tabActiveInk : colors.tabInk }}
                >
                  {tab.label}
                </Text>
              ) : null}
            </Animated.View>
          </Pressable>
        );
      })}
    </View>
  );
}

export function DesignTabs() {
  const { fontScale, width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { colors } = useDesignTheme();
  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <AppHeader />
      <FloatingTabBarContext value={tabBarMetrics(fontScale, insets.bottom, width).clearance}>
        <Tabs screenOptions={{ headerShown: false, animation: 'none' }} tabBar={(props) => <DesignTabBar {...props} />}>
          {TABS.map((tab) => <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.label }} />)}
        </Tabs>
      </FloatingTabBarContext>
    </View>
  );
}

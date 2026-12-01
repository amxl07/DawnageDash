import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, View, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FloatingTabBarContext } from '@/components/navigation/NavigationChrome';
import { useCheckInTabStatus } from '@/components/navigation/useCheckInTabStatus';
import { Icon, Text, useDesignTheme, type IconName } from '@/design';
import { useMotion } from '@/theme';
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

/** Capsule size and position; `clearance` is how far tab roots pad their bottom. */
export function tabBarMetrics(fontScale: number, safeBottom: number) {
  const labelAll = fontScale >= 1.3;
  const height = labelAll ? 76 : 64;
  const bottom = Math.max(safeBottom - 8, 16);
  return { height, side: labelAll ? 12 : 20, bottom, clearance: height + bottom + 32, labelAll };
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
  const { fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { needsCheckIn } = useCheckInTabStatus();
  const keyboardVisible = useKeyboardVisible();
  if (keyboardVisible) return null;

  const metrics = tabBarMetrics(fontScale, insets.bottom);
  const transition = reduced ? undefined : {
    transitionProperty: ['minWidth', 'backgroundColor'],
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
        const onPress = () => {
          const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
        };
        return (
          <Pressable
            key={route.key}
            testID={tab.testID}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={dot ? `${tab.label}, due today` : tab.label}
            onPress={onPress}
            onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
            style={({ pressed }) => ({ flex: metrics.labelAll ? 1 : undefined, transform: pressed && !reduced ? [{ scale: 0.98 }] : undefined })}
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
                {dot ? <View testID="tab-checkin-dot" style={{ position: 'absolute', right: -4, top: -3, width: 6, height: 6, borderRadius: 3, backgroundColor: colors.brand }} /> : null}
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
  const { fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { colors } = useDesignTheme();
  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <AppHeader />
      <FloatingTabBarContext value={tabBarMetrics(fontScale, insets.bottom).clearance}>
        <Tabs screenOptions={{ headerShown: false, animation: 'none' }} tabBar={(props) => <DesignTabBar {...props} />}>
          {TABS.map((tab) => <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.label }} />)}
        </Tabs>
      </FloatingTabBarContext>
    </View>
  );
}

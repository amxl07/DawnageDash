import { useIsFocused } from 'expo-router/react-navigation';
import { useEffect } from 'react';
import { Image, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { setOfflineNoticeTop } from '@/components/OfflineNotice';
import { useDesignTheme } from '@/design';

export const HEADER_HEIGHT = 72;
const LOGO_HEIGHT = 20;
const LOGO_WIDTH = (LOGO_HEIGHT * 872) / 120; // source files are 872×120
const BLACK_LOGO = require('../../../../assets/images/dawnage-logo-black.png');
const WHITE_LOGO = require('../../../../assets/images/dawnage-logo-white.png');

/** The prototype's top bar (.topbar, index.css line 320): the logo on the canvas, fading into the content below. */
export function AppHeader() {
  const { colors, isDark } = useDesignTheme();
  const { top } = useSafeAreaInsets();
  const focused = useIsFocused();
  const bottomEdge = HEADER_HEIGHT + top;

  useEffect(() => {
    setOfflineNoticeTop(focused ? bottomEdge : null);
    return () => setOfflineNoticeTop(null);
  }, [bottomEdge, focused]);

  return (
    <View
      testID="app-header"
      style={{ height: bottomEdge, paddingTop: 16 + top, paddingHorizontal: 20, paddingBottom: 8, backgroundColor: colors.canvas, flexDirection: 'row', alignItems: 'center', zIndex: 5 }}
    >
      <Image source={isDark ? WHITE_LOGO : BLACK_LOGO} accessibilityRole="image" accessibilityLabel="Dawnage" resizeMode="contain" style={{ height: LOGO_HEIGHT, width: LOGO_WIDTH }} />
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: bottomEdge, height: 24 }}>
        <Svg width="100%" height="100%">
          <Defs>
            <LinearGradient id="header-fade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={colors.canvas} stopOpacity={1} />
              <Stop offset="1" stopColor={colors.canvas} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#header-fade)" />
        </Svg>
      </View>
    </View>
  );
}

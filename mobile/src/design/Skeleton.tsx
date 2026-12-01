import { View } from 'react-native';
import Animated from 'react-native-reanimated';

import { designRadius } from '@/theme/tokens';
import { useDesignLoop } from './loops';
import { useDesignTheme } from './theme';

/** A loading placeholder with the shimmer loop; a still block under Reduce Motion. */
export function Skeleton({ height, radius = 'card' }: { height: number; radius?: keyof typeof designRadius }) {
  const { colors } = useDesignTheme();
  const shimmer = useDesignLoop('shimmer');
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ height, borderRadius: designRadius[radius], backgroundColor: colors.sunken, overflow: 'hidden', marginBottom: 12 }}>
      {'animationName' in shimmer ? <Animated.View style={[{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: colors.raised, opacity: 0.35 }, shimmer]} /> : null}
    </View>
  );
}

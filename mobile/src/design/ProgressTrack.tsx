import Animated from 'react-native-reanimated';
import { View } from 'react-native';

import { useMotion } from '@/theme';
import { designMotion, designRadius } from '@/theme/tokens';
import { useDesignTheme } from './theme';

/** Sunken track with a raised fill; the fill width eases over 250ms (still under Reduce Motion). */
export function ProgressTrack({ value, accessibilityLabel }: { value: number; accessibilityLabel: string }) {
  const { colors, shadow } = useDesignTheme();
  const { reduced } = useMotion();
  const percent = Math.round(Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0)) * 100);
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: percent }}
      style={{ height: 10, borderRadius: designRadius.pill, backgroundColor: colors.progressTrack, boxShadow: shadow.inset, overflow: 'hidden' }}
    >
      <Animated.View
        testID="progress-fill"
        style={{
          width: `${percent}%`,
          height: '100%',
          borderRadius: designRadius.pill,
          backgroundColor: colors.raised,
          ...(reduced ? {} : {
            transitionProperty: 'width',
            transitionDuration: designMotion.duration.progress,
            transitionTimingFunction: designMotion.easing,
          }),
        }}
      />
    </View>
  );
}

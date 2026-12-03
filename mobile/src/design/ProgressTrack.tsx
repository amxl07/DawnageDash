import Animated from 'react-native-reanimated';
import { View } from 'react-native';

import { useMotion } from '@/theme';
import { designMotion, designRadius } from '@/theme/tokens';
import { useDesignTheme } from './theme';

/** Prototype heights: 5px for step bars (check-in, weekly, assessment section, setup, logger), 8px inside a card (resume, assessment overview). */
const HEIGHT = { step: 5, card: 8 } as const;

/** Sunken track with an ink fill; the fill width eases over 250ms (still under Reduce Motion). */
export function ProgressTrack({ value, accessibilityLabel, size = 'step' }: { value: number; accessibilityLabel: string; size?: keyof typeof HEIGHT }) {
  const { colors, shadow } = useDesignTheme();
  const { reduced } = useMotion();
  const percent = Math.round(Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0)) * 100);
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: percent }}
      style={{ height: HEIGHT[size], borderRadius: designRadius.pill, backgroundColor: colors.sunken, boxShadow: shadow.inset, overflow: 'hidden' }}
    >
      <Animated.View
        testID="progress-fill"
        style={{
          width: `${percent}%`,
          height: '100%',
          borderRadius: designRadius.pill,
          backgroundColor: colors.ink,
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

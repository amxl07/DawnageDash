import type { ViewStyle } from 'react-native';

import { useMotion } from '@/theme';
import { designMotion } from '@/theme/tokens';

export type DesignLoop = keyof typeof designMotion.loops;

const keyframes = {
  breathe: { '0%': { transform: [{ scale: 1 }] }, '50%': { transform: [{ scale: 1.04 }] }, '100%': { transform: [{ scale: 1 }] } },
  restPulse: { '0%': { transform: [{ scale: 1 }] }, '50%': { transform: [{ scale: 1.015 }] }, '100%': { transform: [{ scale: 1 }] } },
  shimmer: { from: { transform: [{ translateX: '-100%' }] }, to: { transform: [{ translateX: '100%' }] } },
} as const;

/** Reanimated CSS animation for a design loop; a still frame (no animation) under Reduce Motion. */
export function useDesignLoop(kind: DesignLoop): ViewStyle {
  const { reduced } = useMotion();
  if (reduced) return {};
  return {
    animationName: keyframes[kind],
    animationDuration: designMotion.loops[kind].duration,
    animationIterationCount: 'infinite',
    animationTimingFunction: 'ease-in-out',
  } as unknown as ViewStyle;
}

import { useMemo } from 'react';

import { useTheme } from '@/theme';
import { designPalettes, type DesignColors } from '@/theme/colors';
import { designShadow } from '@/theme/tokens';

export type DesignTheme = { colors: DesignColors; isDark: boolean; shadow: { raised: string; inset: string } };

/** Redesign v2 colours and surface recipes for the active scheme. */
export function useDesignTheme(): DesignTheme {
  const { isDark } = useTheme();
  return useMemo(() => ({
    colors: isDark ? designPalettes.dark : designPalettes.light,
    isDark,
    shadow: { raised: designShadow.raised(isDark), inset: designShadow.inset(isDark) },
  }), [isDark]);
}

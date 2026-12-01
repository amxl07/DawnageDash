import { View } from 'react-native';

import { designFonts } from '@/theme/tokens';
import { Text } from './Text';
import { useDesignTheme } from './theme';

/** The first letter of a name, or a dash so the avatar is never empty. */
export function initial(name: string | null | undefined): string {
  const first = name?.trim()[0];
  return first ? first.toUpperCase() : '—';
}

/** The prototype's .coach-avatar-small (38) and .large-avatar (82). Decorative: the name is said next to it. */
export function Avatar({ name, size }: { name: string | null; size: 'small' | 'large' }) {
  const { colors } = useDesignTheme();
  const box = size === 'large' ? 82 : 38;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: box, height: box, borderRadius: box / 2, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}>
      <Text variant={size === 'large' ? 'value' : 'bodyStrong'} style={{ color: colors.canvas, fontFamily: designFonts.semiBold }}>{initial(name)}</Text>
    </View>
  );
}

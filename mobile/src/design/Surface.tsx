import { View, type ViewProps } from 'react-native';

import { designRadius } from '@/theme/tokens';
import { useDesignTheme } from './theme';

/** Raised card or sunken (inset) well — the prototype's two surface recipes. */
export function Surface({ variant, radius = 'card', style, ...rest }: ViewProps & { variant: 'raised' | 'sunken'; radius?: keyof typeof designRadius }) {
  const { colors, shadow } = useDesignTheme();
  return (
    <View
      {...rest}
      style={[{ backgroundColor: colors[variant], borderRadius: designRadius[radius], boxShadow: shadow[variant === 'raised' ? 'raised' : 'inset'] }, style]}
    />
  );
}

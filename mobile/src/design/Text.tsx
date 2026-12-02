import { Text as RNText, type TextProps } from 'react-native';

import { designType, type DesignTypeVariant } from '@/theme/tokens';
import { useDesignTheme } from './theme';

export type TextTone = 'ink' | 'muted' | 'brandInk' | 'onBrandFill' | 'danger';

/** Sora text. Honours the OS text size up to 1.6x (decision 9). */
export function Text({ variant = 'body', tone = 'ink', style, maxFontSizeMultiplier = 1.6, ...rest }: TextProps & { variant?: DesignTypeVariant; tone?: TextTone }) {
  const { colors } = useDesignTheme();
  return <RNText {...rest} maxFontSizeMultiplier={maxFontSizeMultiplier} style={[designType[variant], { color: colors[tone] }, style]} />;
}

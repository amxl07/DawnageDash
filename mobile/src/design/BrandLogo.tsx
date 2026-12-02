import { Image } from 'react-native';

import { useDesignTheme } from './theme';

const BLACK_LOGO = require('../../assets/images/dawnage-logo-black.png');
const WHITE_LOGO = require('../../assets/images/dawnage-logo-white.png');

/** The Dawnage wordmark for the current theme. Source files are 872×120. */
export function BrandLogo({ height = 20 }: { height?: number }) {
  const { isDark } = useDesignTheme();
  return <Image source={isDark ? WHITE_LOGO : BLACK_LOGO} accessibilityRole="image" accessibilityLabel="Dawnage" resizeMode="contain" style={{ height, width: (height * 872) / 120 }} />;
}

import { Platform, StyleSheet, type StyleProp, type TextStyle } from 'react-native';

/**
 * iOS Safari, and the Home Screen web app, zooms the page into any focused field whose text is under
 * 16 px and stays zoomed. The web app never disables zoom (no maximum-scale), so on iOS web every field
 * shows its text at 16 px or more; the field's box keeps the design's size. Android, desktop browsers
 * and the native apps keep the design's text size (inputs are 11–14 px in the design).
 */
export const MIN_FIELD_FONT = 16;

type NavigatorLike = { userAgent: string; platform?: string; maxTouchPoints?: number };

export function isIOSWeb(nav: NavigatorLike | undefined = typeof navigator === 'undefined' ? undefined : navigator, os: string = Platform.OS): boolean {
  if (os !== 'web' || !nav) return false;
  // iPadOS reports itself as a Mac; touch points give it away.
  return /iPad|iPhone|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1);
}

const IOS_WEB = isIOSWeb();

/** Wrap every text field's style with this. */
export function fieldFont(style: StyleProp<TextStyle>, iosWeb: boolean = IOS_WEB): StyleProp<TextStyle> {
  if (!iosWeb) return style;
  const size = StyleSheet.flatten(style)?.fontSize;
  return size !== undefined && size >= MIN_FIELD_FONT ? style : [style, { fontSize: MIN_FIELD_FONT }];
}

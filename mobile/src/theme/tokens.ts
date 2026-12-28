/** Spacing, radius, sizing, type and motion tokens. Documented in DESIGN.md (keep in sync). */
import { Platform, type TextStyle } from 'react-native';

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  base: 16,
  content: 20,
  lg: 24,
  section: 28,
  xl: 32,
  spacious: 40,
  '2xl': 48,
} as const;

export const radius = {
  sm: 8,
  input: 12,
  md: 12,
  button: 14,
  card: 24,
  sheet: 28,
  pill: 999,
} as const;

export const iconSize = { sm: 16, md: 20, lg: 24, xl: 32 } as const;

/** Minimum interactive target. Reach it with padding first, hitSlop second. */
export const HIT_SLOP_MIN = Platform.select({ android: 48, default: 44 }) ?? 44;

/** Tabular figures: any number that animates, aligns in a column, or sits in a
 *  table. Android support is inconsistent — always pair with a fixed minWidth. */
export const tabularNums: TextStyle = { fontVariant: ['tabular-nums'] };

export const fonts = {
  interRegular: 'Inter_400Regular',
  interMedium: 'Inter_500Medium',
  interSemiBold: 'Inter_600SemiBold',
} as const;

/**
 * iOS and the web app use the system font (in an iPhone browser that is the iPhone app's own San Francisco,
 * and web skips downloading Inter's 1 MB); Android uses Inter.
 */
const uiFont = {
  regular: Platform.select({ ios: undefined, web: undefined, default: fonts.interRegular }),
  medium: Platform.select({ ios: undefined, web: undefined, default: fonts.interMedium }),
  semiBold: Platform.select({ ios: undefined, web: undefined, default: fonts.interSemiBold }),
} as const;

/** Type scale. Nothing a user must read drops below 14. */
export const type = {
  display: { fontFamily: uiFont.semiBold, fontWeight: '600', fontSize: 34, lineHeight: 40, letterSpacing: -0.6 },
  metric: { fontFamily: uiFont.semiBold, fontWeight: '600', fontSize: 44, lineHeight: 50, letterSpacing: -0.6 },
  h1: { fontFamily: uiFont.semiBold, fontWeight: '600', fontSize: 28, lineHeight: 34, letterSpacing: -0.4 },
  h2: { fontFamily: uiFont.semiBold, fontWeight: '600', fontSize: 21, lineHeight: 27, letterSpacing: -0.2 },
  body: { fontFamily: uiFont.regular, fontWeight: '400', fontSize: 17, lineHeight: 24 },
  bodySm: { fontFamily: uiFont.regular, fontWeight: '400', fontSize: 15, lineHeight: 21 },
  label: {
    fontFamily: uiFont.medium,
    fontWeight: '500',
    fontSize: 16,
    lineHeight: 22,
  },
  caption: {
    fontFamily: uiFont.regular,
    fontWeight: '400',
    fontSize: 14,
    lineHeight: 20,
  },
  overline: {
    fontFamily: uiFont.medium,
    fontWeight: '500',
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.5,
    textTransform: 'uppercase' as const,
  },
} satisfies Record<string, TextStyle>;

/**
 * Motion. Consume via useMotion() — it collapses these when the OS
 * "Reduce Motion" setting is on, so screens never repeat the check.
 */
export const motion = {
  duration: { micro: 120, feedback: 160, enter: 200, exit: 160, value: 260, celebration: 500 },
  /** Cubic-bezier control points; feed to Easing.bezier(...). */
  easing: {
    standard: [0.23, 1, 0.32, 1] as const,
    exit: [0.4, 0, 1, 1] as const,
  },
  spring: {
    sheet: { damping: 20, stiffness: 90 },
    press: { duration: 120, dampingRatio: 1 },
  },
  pressScale: 0.97,
} as const;

/**
 * Elevation. Dark separates surfaces by lifting their colour (shadows are
 * invisible on near-black). Light works like iOS grouped lists: white on
 * #F2F2F7 does the separating, so the card shadow is a faint neutral lift.
 */
export const shadow = {
  card: (isDark: boolean) =>
    isDark
      ? {}
      : Platform.select({
          ios: {
            shadowColor: '#000000',
            shadowOpacity: 0.04,
            shadowRadius: 10,
            shadowOffset: { width: 0, height: 2 },
          },
          android: { elevation: 1 },
          web: { boxShadow: '0px 2px 10px rgba(0,0,0,0.04)' },
          default: {},
        }),
  sheet: (isDark: boolean) =>
    isDark
      ? {}
      : Platform.select({
          ios: {
            shadowColor: '#000000',
            shadowOpacity: 0.1,
            shadowRadius: 24,
            shadowOffset: { width: 0, height: 8 },
          },
          android: { elevation: 8 },
          web: { boxShadow: '0px 8px 32px rgba(0,0,0,0.1)' },
          default: {},
        }),
} as const;

/**
 * Redesign v2 (Figma Make prototype). Sora, one family per weight: fontWeight is never set, because
 * Android synthesises a weight over a custom family. Sizes, shadows and motion copy
 * design-reference/figma-make/src/index.css; see DESIGN.md "Redesign v2".
 */
export const designFonts = {
  regular: 'Sora_400Regular',
  medium: 'Sora_500Medium',
  semiBold: 'Sora_600SemiBold',
  bold: 'Sora_700Bold',
} as const;

const sora = (fontFamily: string, fontSize: number, lineHeight: number, letterSpacing = 0): TextStyle => ({
  fontFamily,
  fontSize,
  lineHeight,
  letterSpacing,
  fontVariant: ['tabular-nums'],
});

export const designType = {
  greeting: sora(designFonts.medium, 38, 41, -1.2),
  headline: sora(designFonts.medium, 31, 36, -0.7),
  question: sora(designFonts.medium, 28, 34, -0.6),
  title: sora(designFonts.medium, 25, 30, -0.5),
  value: sora(designFonts.medium, 23, 28, -0.5),
  section: sora(designFonts.medium, 21, 28, -0.3),
  button: sora(designFonts.semiBold, 14, 18),
  list: sora(designFonts.bold, 13, 18),
  input: sora(designFonts.regular, 13, 18),
  body: sora(designFonts.regular, 12, 18),
  bodyStrong: sora(designFonts.semiBold, 12, 18),
  kicker: { ...sora(designFonts.bold, 12, 18, 0.8), textTransform: 'uppercase' },
  /** Page-heading eyebrow and small labels ("Assigned by Riya", "Daily target"). */
  label: sora(designFonts.medium, 12, 18, 0.6),
  note: sora(designFonts.regular, 11, 18),
} satisfies Record<string, TextStyle>;

export type DesignTypeVariant = keyof typeof designType;

/** React Native boxShadow strings (New Architecture). Inset wells need Android 10 (minSdkVersion 29). */
export const designShadow = {
  raised: (dark: boolean) =>
    dark ? '0 12px 30px rgba(0,0,0,0.32), 0 1px 2px rgba(0,0,0,0.4)' : '0 10px 28px rgba(0,0,0,0.07), 0 1px 2px rgba(0,0,0,0.04)',
  inset: (dark: boolean) =>
    dark
      ? 'inset 0 3px 8px rgba(0,0,0,0.55), inset 0 -1px 0 rgba(255,255,255,0.05)'
      : 'inset 0 2px 6px rgba(0,0,0,0.07), inset 0 -1px 0 rgba(255,255,255,0.55)',
  tabBar: '0 14px 34px rgba(0,0,0,0.22)',
  sheet: '0 14px 34px rgba(0,0,0,0.22)',
  activeTab: '0 3px 10px rgba(0,0,0,0.18)',
  brandButton: '0 6px 16px rgba(220,100,68,0.27)',
} as const;

/** Plate colours for the v2 plate calculator (inventory §1.7): 20 kg brand, 10 kg green, 5 kg yellow; other sizes are neutral. */
export const designPlates: Record<number, { fill: string; ink: string }> = {
  20: { fill: '#dc6444', ink: '#ffffff' },
  10: { fill: '#1b6b40', ink: '#ffffff' },
  5: { fill: '#e2b84b', ink: '#0a0a0a' },
};

export const designRadius = { chip: 16, input: 20, tile: 22, list: 24, card: 26, sheet: 32, pill: 999 } as const;

export const designSpacing = { gutter: 20, gutterCompact: 16, card: 18, gap: 12, sectionTop: 31, sectionBottom: 13 } as const;

/** Durations in ms. Every loop runs through useMotion() and holds a still frame under Reduce Motion. */
export const designMotion = {
  duration: { press: 120, rise: 200, sheet: 240, questionIn: 280, completePop: 450, progress: 250 },
  easing: 'ease', // CSS ease = cubic-bezier(0.25, 0.1, 0.25, 1); Reanimated's native CSS accepts only predefined names
  loops: {
    breathe: { duration: 2400 }, // glow on the brand action button; tune on a device
    restPulse: { duration: 1200 }, // scale 1 -> 1.015 -> 1
    shimmer: { duration: 1300 }, // translateX -100% -> 100%
  },
} as const;

/** The black photo viewer and photo captions (inventory §1.12); the same in light and dark. */
export const designPhoto = {
  viewer: '#0b0b0b',
  stage: '#171717',
  control: '#222222',
  caption: '#aaaaaa',
  onPhoto: '#ffffff',
  shade: 'rgba(0,0,0,0.78)',
  busy: 'rgba(0,0,0,0.48)',
  /** Behind the words on the coach's photo, from their first line to the bottom: they are read on a white photo too. */
  fade: 'rgba(0,0,0,0.68)',
  fadeEnd: 'rgba(0,0,0,0.9)',
} as const;

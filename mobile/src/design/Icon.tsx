import type { ReactNode } from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { useDesignTheme } from './theme';

/** The prototype's 29 stroke icons, the running plan's shoe (`run`) and the coach's `seal`, `chat` and `copy`, and the `heart` of a liked meal; geometry copied from design-reference/figma-make, figma-make-running, figma-make-coach and figma-make-meals. */
const paths = {
  home: <><Rect x="3" y="3" width="7" height="7" rx="2" /><Rect x="14" y="3" width="7" height="7" rx="2" /><Rect x="3" y="14" width="7" height="7" rx="2" /><Rect x="14" y="14" width="7" height="7" rx="2" /></>,
  check: <><Circle cx="12" cy="12" r="9" /><Path d="m8 12 2.6 2.6L16.5 9" /></>,
  training: <Path d="M6 7v10M18 7v10M3 9v6M21 9v6M6 12h12" />,
  food: <Path d="M7 3v8M4 3v5a3 3 0 0 0 6 0V3M7 11v10M16 3v18M16 3c3 1 4 4 4 7h-4" />,
  user: <><Circle cx="12" cy="8" r="4" /><Path d="M4.5 21a7.5 7.5 0 0 1 15 0" /></>,
  bolt: <Path d="m13 2-8 12h7l-1 8 8-12h-7z" />,
  scale: <><Path d="M5 7h14l1 14H4L5 7Z" /><Path d="M9 7a3 3 0 0 1 6 0M12 11v3" /></>,
  water: <Path d="M12 2S5 10 5 15a7 7 0 0 0 14 0c0-5-7-13-7-13Z" />,
  steps: <><Path d="M8 13c-2 1-4 .4-5-1.5S3 7 5.5 6 10 8 10 10s-.5 2-2 3ZM16 18c2 1 4 .4 5-1.5s0-4.5-2.5-5.5-4.5 2-4.5 4 .5 2 2 3Z" /><Path d="M7 6V3M11 6l1-3M17 11V8M21 12l1-2" /></>,
  arrow: <Path d="m9 18 6-6-6-6" />,
  calendar: <><Rect x="3" y="5" width="18" height="16" rx="3" /><Path d="M8 3v4M16 3v4M3 10h18" /></>,
  clock: <><Circle cx="12" cy="12" r="9" /><Path d="M12 7v5l3 2" /></>,
  sun: <><Circle cx="12" cy="12" r="4" /><Path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  moon: <Path d="M20 15.5A9 9 0 0 1 8.5 4 9 9 0 1 0 20 15.5Z" />,
  plus: <Path d="M12 5v14M5 12h14" />,
  minus: <Path d="M5 12h14" />,
  flame: <Path d="M13 2s1 4-2 7c-2-2-3-3-3-3s-4 4-4 9a8 8 0 0 0 16 0c0-5-3-8-7-13Z" />,
  camera: <><Rect x="3" y="6" width="18" height="14" rx="3" /><Circle cx="12" cy="13" r="4" /><Path d="m8 6 1.5-2h5L16 6" /></>,
  chart: <Path d="M4 19V9M10 19V5M16 19v-7M22 19V2" />,
  bell: <><Path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><Path d="M10 21h4" /></>,
  clipboard: <><Rect x="5" y="4" width="14" height="17" rx="2" /><Path d="M9 4V2h6v2M9 10h6M9 14h6" /></>,
  close: <Path d="m6 6 12 12M18 6 6 18" />,
  list: <><Path d="M9 6h11M9 12h11M9 18h11" /><Circle cx="4" cy="6" r="1" /><Circle cx="4" cy="12" r="1" /><Circle cx="4" cy="18" r="1" /></>,
  play: <Path d="m8 5 11 7-11 7z" />,
  calculator: <><Rect x="4" y="2" width="16" height="20" rx="2" /><Path d="M8 6h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M8 19h.01M12 19h.01M16 19h.01" /></>,
  undo: <><Path d="M9 7 4 12l5 5" /><Path d="M20 17a8 8 0 0 0-16-5" /></>,
  eye: <><Path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" /><Circle cx="12" cy="12" r="2.5" /></>,
  eyeOff: <><Path d="m3 3 18 18" /><Path d="M10.5 6.2A10.8 10.8 0 0 1 12 6c6.5 0 10 6 10 6a16 16 0 0 1-2.1 2.8M6.6 6.6C3.6 8.4 2 12 2 12s3.5 6 10 6c1.7 0 3.2-.4 4.5-1" /><Path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></>,
  search: <><Circle cx="11" cy="11" r="7" /><Path d="m20 20-4-4" /></>,
  download: <Path d="M12 3v12M7 10l5 5 5-5M5 21h14" />,
  run: <><Path d="M3 14 6 7c.5-1 1.5-1 2-.3l2.8 3.8 2.4-1.5 3 3.7 4 1.1c1 .3 1.8 1 1.8 2.2v2H3z" /><Path d="M3 15h19M11 11l-1 1m4-1-1 1m3.5.5-.8.8" /></>,
  seal: <><Path d="m12 2.8 2.6 2 3.3.2 1 3.2 2.6 2-1 3.2 0 3.3-3.1 1.1-2 2.7-3.3-.9-3.3.9-2-2.7-3.1-1.1v-3.3l-1-3.2 2.6-2 1-3.2 3.3-.2z" /><Path d="m8.5 11.8 2.4 2.4 4.7-4.8" /></>,
  chat: <Path d="M21 11.6a8.6 8.6 0 0 1-8.7 8.6H4l1.3-3.6a8.3 8.3 0 0 1-1.7-5C3.6 7 7.5 3.2 12.3 3.2s8.7 3.8 8.7 8.4Z" />,
  copy: <><Rect x="8" y="8" width="12" height="12" rx="2" /><Path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>,
  heart: <Path d="M12 20.5 4 12a5 5 0 0 1 8-6 5 5 0 0 1 8 6Z" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof paths;
export const ICON_NAMES = Object.keys(paths) as IconName[];

/** Decorative by default; give the surrounding control the accessible name. */
export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color?: string }) {
  const { colors } = useDesignTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color ?? colors.ink} strokeWidth={2}
      strokeLinecap="round" strokeLinejoin="round" accessible={false}>
      {paths[name]}
    </Svg>
  );
}

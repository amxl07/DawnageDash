import type { DesignVersion } from '@/design/variant';
import { dark, designPalettes, light } from '@/theme/colors';

/** Widget colours (Phase 7 Ruling 5): the design palette in v2 builds, v1's theme otherwise. */
export function widgetPalettes(design: DesignVersion) {
  if (design === 'v2') {
    const pick = (c: typeof designPalettes.light) => ({ foreground: c.ink, muted: c.muted, accent: c.brandInk, background: c.raised });
    return { light: pick(designPalettes.light), dark: pick(designPalettes.dark) };
  }
  const pick = (c: typeof light) => ({ foreground: c.foreground, muted: c.mutedForeground, accent: c.primary, background: c.card });
  return { light: pick(light), dark: pick(dark) };
}

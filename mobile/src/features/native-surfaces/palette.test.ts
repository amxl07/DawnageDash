import { designPalettes, light } from '@/theme/colors';
import { widgetPalettes } from './palette';

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));

test('widgets follow the build design', () => {
  expect(widgetPalettes('v2').light).toEqual({ foreground: designPalettes.light.ink, muted: designPalettes.light.muted, accent: designPalettes.light.brandInk, background: designPalettes.light.raised });
  expect(widgetPalettes('v2').dark.background).toBe(designPalettes.dark.raised);
  expect(widgetPalettes('v1').light).toEqual({ foreground: light.foreground, muted: light.mutedForeground, accent: light.primary, background: light.card });
});

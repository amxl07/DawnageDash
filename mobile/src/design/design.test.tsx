import { StyleSheet, Text as RNText, View } from 'react-native';
import { act, create } from 'react-test-renderer';

import { designPalettes } from '@/theme/colors';
import { designFonts, designShadow } from '@/theme/tokens';
import { ICON_NAMES, Icon, PillButton, ProgressTrack, Surface, Text, useDesignLoop } from './index';

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined },
}));
let mockReduced = false;
jest.mock('@/theme', () => ({
  ...jest.requireActual('@/theme'),
  useTheme: () => ({ isDark: false }),
  useMotion: () => ({ reduced: mockReduced, enabled: !mockReduced }),
}));
beforeEach(() => { mockReduced = false; });

const render = (element: React.ReactElement) => {
  let renderer!: ReturnType<typeof create>;
  act(() => { renderer = create(element); });
  return renderer;
};
// The Pressable itself: the instance holding the style function (jest-expo wraps the Pressable type).
const pressable = (tree: ReturnType<typeof create>) => tree.root.findAll((n) => typeof n.props.style === 'function')[0];
const flat = (node: { props: { style?: unknown } }) => StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;

it('design Text keeps font scaling with a 1.6 cap', () => {
  const tree = render(<Text>Hi</Text>);
  const text = tree.root.findByType(RNText);
  expect(text.props.maxFontSizeMultiplier).toBe(1.6);
  expect(text.props.allowFontScaling).not.toBe(false);
  expect(flat(text)).toMatchObject({ fontFamily: designFonts.regular, fontSize: 12, color: designPalettes.light.ink });
});

it('Surface uses the inset recipe for sunken and the raised recipe for raised', () => {
  const sunken = render(<Surface variant="sunken" testID="s" />).root.findByType(View);
  expect(flat(sunken)).toMatchObject({ backgroundColor: designPalettes.light.sunken, boxShadow: designShadow.inset(false) });
  const raised = render(<Surface variant="raised" testID="r" />).root.findByType(View);
  expect(flat(raised)).toMatchObject({ backgroundColor: designPalettes.light.raised, boxShadow: designShadow.raised(false) });
});

it('PillButton fires onPress and not when disabled', () => {
  const onPress = jest.fn();
  const tree = render(<PillButton label="Save" onPress={onPress} />);
  act(() => pressable(tree).props.onPress());
  expect(onPress).toHaveBeenCalledTimes(1);
  const disabled = pressable(render(<PillButton label="Save" onPress={onPress} disabled />));
  expect(disabled.props.disabled).toBe(true);
  expect(disabled.props.accessibilityState).toMatchObject({ disabled: true });
});

it('brand PillButton puts white text on the darker coral', () => {
  const tree = render(<PillButton label="Start" onPress={() => undefined} variant="brand" testID="b" />);
  const button = pressable(tree);
  expect(flat({ props: { style: button.props.style({ pressed: false }) } })).toMatchObject({ backgroundColor: designPalettes.light.brandFill });
  expect(flat(tree.root.findByType(RNText))).toMatchObject({ color: designPalettes.light.onBrandFill });
});

it('Icon renders every one of the 35 names (the prototype 29, download, the running plan’s shoe, three of the coach’s profile, and the heart of a liked meal)', () => {
  expect(ICON_NAMES).toHaveLength(35);
  for (const name of ICON_NAMES) {
    const tree = render(<Icon name={name} />);
    expect([name, tree.toJSON()]).not.toEqual([name, null]);
  }
});

it('ProgressTrack clamps value and has no transition when motion is reduced', () => {
  const fill = (node: ReturnType<typeof create>) => node.root.findByProps({ testID: 'progress-fill' });
  const moving = render(<ProgressTrack value={1.4} accessibilityLabel="Week" />);
  expect(flat(fill(moving))).toMatchObject({ width: '100%', transitionProperty: 'width', transitionDuration: 250 });
  expect(moving.root.findAllByType(View).find((v) => v.props.accessibilityRole === 'progressbar')?.props.accessibilityValue)
    .toEqual({ min: 0, max: 100, now: 100 });
  mockReduced = true;
  const still = render(<ProgressTrack value={-1} accessibilityLabel="Week" />);
  expect(flat(fill(still)).width).toBe('0%');
  expect(flat(fill(still)).transitionProperty).toBeUndefined();
});

it('ProgressTrack fills with ink on a 5px step track, 8px for a card', () => {
  const parts = (node: ReturnType<typeof create>) => ({
    track: flat(node.root.findAllByType(View).find((v) => v.props.accessibilityRole === 'progressbar')!),
    fill: flat(node.root.findByProps({ testID: 'progress-fill' })),
  });
  const step = parts(render(<ProgressTrack value={0.5} accessibilityLabel="Step 1 of 2" />));
  expect(step.track.height).toBe(5);
  expect(step.fill.backgroundColor).toBe(designPalettes.light.ink);
  expect(parts(render(<ProgressTrack value={0.5} size="card" accessibilityLabel="3 of 8 answered" />)).track.height).toBe(8);
});

it('useDesignLoop returns a still frame under Reduce Motion', () => {
  let style: Record<string, unknown> = {};
  function Probe() { style = useDesignLoop('restPulse') as Record<string, unknown>; return null; }
  render(<Probe />);
  expect(style).toMatchObject({ animationIterationCount: 'infinite', animationDuration: 1200 });
  mockReduced = true;
  render(<Probe />);
  expect(style.animationName).toBeUndefined();
});

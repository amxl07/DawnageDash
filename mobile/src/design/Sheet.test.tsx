import { BackHandler, StyleSheet, Text as RNText, type HardwareBackPressEvent, type ViewStyle } from 'react-native';
import { act, create } from 'react-test-renderer';

import { designPalettes } from '@/theme/colors';
import { designType } from '@/theme/tokens';
import { DesignSheet } from './Sheet';

let mockProps: Record<string, unknown> = {};
jest.mock('@gorhom/bottom-sheet', () => {
  const React = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const Modal = React.forwardRef(({ children, handleComponent: Handle, ...props }: Record<string, any>, ref: any) => {
    mockProps = props;
    React.useImperativeHandle(ref, () => ({ present: jest.fn(), dismiss: jest.fn() }));
    return React.createElement(View, null, Handle ? React.createElement(Handle, {}) : null, children);
  });
  Modal.displayName = 'MockModal';
  return {
    BottomSheetModal: Modal,
    BottomSheetBackdrop: View,
    BottomSheetScrollView: View,
    useBottomSheetTimingConfigs: (config: unknown) => config,
  };
});
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
let mockReduced = false;
let mockDark = false;
jest.mock('@/theme', () => ({
  ...jest.requireActual('@/theme'),
  useTheme: () => ({ isDark: mockDark }),
  useMotion: () => ({ reduced: mockReduced, enabled: !mockReduced }),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));

const render = (onClose = jest.fn()) => {
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<DesignSheet visible onClose={onClose} kicker="Exercise details" title="Back squat"><RNText>Body</RNText></DesignSheet>); });
  return tree;
};
beforeEach(() => { mockReduced = false; mockDark = false; });

it('shows the kicker, the title as a header and a close button named after it', () => {
  const tree = render();
  expect(tree.root.findAll((node) => node.props.accessibilityRole === 'header' && node.props.children === 'Back squat').length).toBeGreaterThan(0);
  expect(tree.root.findAll((node) => node.props.children === 'Exercise details').length).toBeGreaterThan(0);
  const close = tree.root.findAll((node) => node.props.accessibilityLabel === 'Close Back squat' && typeof node.props.onPress === 'function');
  expect(close.length).toBeGreaterThan(0);
  expect(tree.root.findAll((node) => node.props.children === 'Body').length).toBeGreaterThan(0);
});

it('the kicker is coral, like the prototype\'s sheet eyebrows', () => {
  const kicker = render().root.findAll((node) => String(node.type) === 'Text' && node.props.children === 'Exercise details')[0];
  expect((StyleSheet.flatten(kicker.props.style) as { color?: string }).color).toBe(designPalettes.light.brandInk);
});

it('a title can be as small as a kicker, on the ground of the page', () => {
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<DesignSheet visible onClose={jest.fn()} title="Your coach" smallTitle ground="canvas"><RNText>Body</RNText></DesignSheet>); });
  const title = tree.root.findAll((node) => String(node.type) === 'Text' && node.props.accessibilityRole === 'header')[0];
  expect(title.props.children).toBe('Your coach');
  expect(StyleSheet.flatten(title.props.style)).toMatchObject({ fontSize: designType.kicker.fontSize, textTransform: 'uppercase', color: designPalettes.light.muted });
  expect(mockProps.backgroundStyle).toMatchObject({ backgroundColor: designPalettes.light.canvas });
  render();
  expect(mockProps.backgroundStyle).toMatchObject({ backgroundColor: designPalettes.light.raised });
});

it.each(['light', 'dark'] as const)('what is behind it gets darker, never lighter (%s)', (scheme) => {
  mockDark = scheme === 'dark';
  const { ink, scrim } = designPalettes[scheme];
  const veil = () => {
    const { style, opacity } = (mockProps.backdropComponent as (props: object) => { props: { style: ViewStyle[]; opacity: number } })({ style: {} }).props;
    return [StyleSheet.flatten(style).backgroundColor, opacity];
  };
  render();
  expect(veil()).toEqual(scheme === 'dark' ? [scrim, 1] : [ink, 0.4]);
  act(() => { create(<DesignSheet visible onClose={jest.fn()} title="Your coach" ground="canvas"><RNText>Body</RNText></DesignSheet>); });
  expect(veil()).toEqual([scrim, 1]);
});

it('takes the place of an open sheet, or stands over it', () => {
  render();
  expect(mockProps.stackBehavior).toBe('switch');
  act(() => { create(<DesignSheet visible onClose={jest.fn()} title="Certificate" over><RNText>Body</RNText></DesignSheet>); });
  expect(mockProps.stackBehavior).toBe('push');
});

it('the close button calls onClose', () => {
  const onClose = jest.fn();
  const tree = render(onClose);
  act(() => tree.root.findAll((node) => node.props.accessibilityLabel === 'Close Back squat' && typeof node.props.onPress === 'function')[0].props.onPress());
  expect(onClose).toHaveBeenCalled();
});

it('opens over 240 ms, and instantly under Reduce Motion, and closes by drag or a tap outside', () => {
  render();
  expect(mockProps.animationConfigs).toMatchObject({ duration: 240 });
  expect(mockProps.enablePanDownToClose).toBe(true);
  mockReduced = true;
  render();
  expect(mockProps.animationConfigs).toMatchObject({ duration: 0 });
});

it('Android’s back asks to close as well while something isn’t saved', () => {
  let back: Parameters<typeof BackHandler.addEventListener>[1] | undefined;
  const listen = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => { back = handler; return { remove: jest.fn() }; });
  const onClose = jest.fn();
  act(() => { create(<DesignSheet visible dismissible={false} onClose={onClose} title="Log run"><RNText>Body</RNText></DesignSheet>); });
  expect(back?.({} as HardwareBackPressEvent)).toBe(true);
  expect(onClose).toHaveBeenCalledTimes(1);
  listen.mockRestore();
});

import { Keyboard, StyleSheet } from 'react-native';
import * as ReactNative from 'react-native';
import { act, create, type ReactTestInstance } from 'react-test-renderer';

import type { BottomTabBarProps } from 'expo-router/js-tabs';

import { DesignTabBar, tabBarMetrics } from './DesignTabs';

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
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
let mockDue = false;
jest.mock('@/components/navigation/useCheckInTabStatus', () => ({ useCheckInTabStatus: () => ({ needsCheckIn: mockDue, label: '' }) }));
jest.mock('expo-router/js-tabs', () => ({ Tabs: Object.assign(() => null, { Screen: () => null }) }));
jest.mock('./AppHeader', () => ({ AppHeader: () => null }));

const ROUTES = ['index', 'check-in', 'plans', 'nutrition', 'more'];
const keyboard: Record<string, () => void> = {};
let fontScale = 1;

function props(focused: string) {
  const routes = ROUTES.map((name) => ({ key: `${name}-key`, name, params: undefined }));
  const navigation = { emit: jest.fn(() => ({ defaultPrevented: false })), navigate: jest.fn() };
  return { state: { index: ROUTES.indexOf(focused), routes }, navigation, descriptors: {}, insets: { top: 0, bottom: 34, left: 0, right: 0 } };
}

function mount(focused = 'index') {
  const p = props(focused);
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<DesignTabBar {...(p as unknown as BottomTabBarProps)} />); });
  return { tree, navigation: p.navigation };
}

const tab = (tree: ReturnType<typeof create>, testID: string) =>
  tree.root.findAll((node) => node.props.testID === testID && typeof node.props.onPress === 'function')[0];
const flat = (node: ReactTestInstance, pressed = false) =>
  StyleSheet.flatten(typeof node.props.style === 'function' ? node.props.style({ pressed }) : node.props.style) ?? {};

beforeEach(() => {
  mockReduced = false; mockDue = false; fontScale = 1;
  jest.spyOn(ReactNative, 'useWindowDimensions').mockImplementation(() => ({ width: 375, height: 812, scale: 3, fontScale }));
  jest.spyOn(Keyboard, 'addListener').mockImplementation(((event: string, listener: () => void) => {
    keyboard[event] = listener;
    return { remove: jest.fn() };
  }) as never);
});
afterEach(() => jest.restoreAllMocks());

it('tabBarMetrics follows the spec', () => {
  expect(tabBarMetrics(1, 34)).toEqual({ height: 64, side: 20, bottom: 26, clearance: 122, labelAll: false });
  expect(tabBarMetrics(1, 0).bottom).toBe(16);
  expect(tabBarMetrics(1.3, 34)).toMatchObject({ height: 76, side: 12, labelAll: true, clearance: 134 });
});

it('exposes a tablist of five tabs with the spec labels and testIDs', () => {
  const { tree } = mount('plans');
  expect(tree.root.findAll((node) => node.props.accessibilityRole === 'tablist').length).toBeGreaterThan(0);
  const expected = [['tab-home', 'Home'], ['tab-checkin', 'Check In'], ['tab-training', 'Training'], ['tab-nutrition', 'Nutrition'], ['tab-you', 'You']];
  for (const [id, label] of expected) {
    const node = tab(tree, id);
    expect([id, node.props.accessibilityRole, node.props.accessibilityLabel]).toEqual([id, 'tab', label]);
    expect([id, node.props.accessibilityState?.selected]).toEqual([id, id === 'tab-training']);
  }
});

it('shows the check-in dot and the due label only when Check In is due and not focused', () => {
  mockDue = true;
  const home = mount('index').tree;
  expect(tab(home, 'tab-checkin').props.accessibilityLabel).toBe('Check In, due today');
  expect(home.root.findAll((node) => node.props.testID === 'tab-checkin-dot').length).toBeGreaterThan(0);
  const checkIn = mount('check-in').tree;
  expect(tab(checkIn, 'tab-checkin').props.accessibilityLabel).toBe('Check In');
  expect(checkIn.root.findAll((node) => node.props.testID === 'tab-checkin-dot')).toHaveLength(0);
});

it('emits tabPress and only navigates when the tab is not focused', () => {
  const { tree, navigation } = mount('index');
  act(() => tab(tree, 'tab-training').props.onPress());
  expect(navigation.emit).toHaveBeenCalledWith({ type: 'tabPress', target: 'plans-key', canPreventDefault: true });
  expect(navigation.navigate).toHaveBeenCalledWith('plans', undefined);
  navigation.navigate.mockClear();
  act(() => tab(tree, 'tab-home').props.onPress());
  expect(navigation.emit).toHaveBeenCalledWith({ type: 'tabPress', target: 'index-key', canPreventDefault: true });
  expect(navigation.navigate).not.toHaveBeenCalled();
});

it('labels every tab on one line at large text', () => {
  fontScale = 1.6;
  const { tree } = mount('index');
  for (const label of ['Home', 'Check In', 'Training', 'Nutrition', 'You']) {
    const text = tree.root.findAll((node) => node.props.children === label && node.props.numberOfLines === 1);
    expect([label, text.length > 0 && text[0].props.adjustsFontSizeToFit]).toEqual([label, true]);
  }
});

it('hides while the keyboard is open', () => {
  const { tree } = mount('index');
  const show = keyboard.keyboardWillShow ?? keyboard.keyboardDidShow;
  const hide = keyboard.keyboardWillHide ?? keyboard.keyboardDidHide;
  act(() => show());
  expect(tab(tree, 'tab-home')).toBeUndefined();
  act(() => hide());
  expect(tab(tree, 'tab-home')).toBeDefined();
});

it('does not animate under Reduce Motion', () => {
  mockReduced = true;
  const { tree } = mount('index');
  expect(tree.root.findAll((node) => node.props.style && 'transitionProperty' in flat(node))).toHaveLength(0);
  expect(flat(tab(tree, 'tab-training'), true).transform).toBeUndefined();
});

it('scales a pressed tab and animates the pill when motion is allowed', () => {
  const { tree } = mount('index');
  expect(flat(tab(tree, 'tab-training'), true).transform).toEqual([{ scale: 0.98 }]);
  expect(tree.root.findAll((node) => node.props.style && 'transitionProperty' in flat(node)).length).toBeGreaterThan(0);
});

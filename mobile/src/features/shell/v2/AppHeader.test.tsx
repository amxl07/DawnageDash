import { Image, StyleSheet } from 'react-native';
import { act, create } from 'react-test-renderer';

import { AppHeader } from './AppHeader';

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined },
}));
let mockDark = false;
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: mockDark }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
let mockFocused = true;
jest.mock('expo-router/react-navigation', () => ({ useIsFocused: () => mockFocused }));
const mockSetTop = jest.fn();
jest.mock('@/components/OfflineNotice', () => ({ setOfflineNoticeTop: (top: number | null) => mockSetTop(top) }));

const BLACK = require('../../../../assets/images/dawnage-logo-black.png');
const WHITE = require('../../../../assets/images/dawnage-logo-white.png');

function mount() {
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<AppHeader />); });
  return tree;
}

beforeEach(() => { mockDark = false; mockFocused = true; mockSetTop.mockClear(); });

it('shows the logo for the theme', () => {
  const light = mount().root.findByType(Image);
  expect(light.props.source).toBe(BLACK);
  expect(light.props.accessibilityLabel).toBe('Dawnage');
  expect(StyleSheet.flatten(light.props.style)).toMatchObject({ height: 20, width: (20 * 872) / 120 });
  mockDark = true;
  expect(mount().root.findByType(Image).props.source).toBe(WHITE);
});

it('clears the status bar', () => {
  const container = mount().root.findByProps({ testID: 'app-header' });
  expect(StyleSheet.flatten(container.props.style)).toMatchObject({ height: 119, paddingTop: 63, paddingHorizontal: 20, paddingBottom: 8 });
});

it('tells the offline strip where the header ends while focused', () => {
  const tree = mount();
  expect(mockSetTop).toHaveBeenLastCalledWith(119);
  act(() => tree.unmount());
  expect(mockSetTop).toHaveBeenLastCalledWith(null);
  mockSetTop.mockClear();
  mockFocused = false;
  mount();
  expect(mockSetTop).toHaveBeenLastCalledWith(null);
});

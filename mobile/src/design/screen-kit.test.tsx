import { ScrollView, StyleSheet } from 'react-native';
import { act, create, type ReactTestInstance } from 'react-test-renderer';

import { FloatingTabBarContext } from '@/components/navigation/NavigationChrome';
import { setAppOffline } from '@/lib/offline-state';
import { ICON_NAMES } from './Icon';
import { Avatar, DesignScreen, initial, ListGroup, ListRow, PageHeading, Segmented, Skeleton, StateCard } from './index';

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
jest.mock('expo-router/react-navigation', () => ({ useScrollToTop: () => undefined }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 375, height: 812, scale: 3, fontScale: 1 }),
}));

const render = (element: React.ReactElement) => {
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(element); });
  return tree;
};
const flat = (node: ReactTestInstance, key = 'style') => StyleSheet.flatten(node.props[key]) as Record<string, unknown>;
const texts = (tree: ReturnType<typeof create>) => tree.root.findAll((node) => typeof node.props.children === 'string').map((node) => node.props.children as string);

beforeEach(() => { mockReduced = false; act(() => setAppOffline(false)); });

it('DesignScreen pads a tab root by the floating bar clearance', () => {
  const tree = render(<FloatingTabBarContext value={122}><DesignScreen root>{null}</DesignScreen></FloatingTabBarContext>);
  expect(flat(tree.root.findByType(ScrollView), 'contentContainerStyle')).toMatchObject({ paddingBottom: 122, paddingTop: 4, paddingHorizontal: 20 });
});

it('DesignScreen pads a subpage by the safe areas', () => {
  const tree = render(<DesignScreen>{null}</DesignScreen>);
  expect(flat(tree.root.findByType(ScrollView), 'contentContainerStyle')).toMatchObject({ paddingTop: 63, paddingBottom: 66 });
});

it('DesignScreen tells a screen that scrolls by itself what of it is seen', () => {
  const seen = { current: { y: 0, height: 0 } };
  const list = render(<DesignScreen root seen={seen}>{null}</DesignScreen>).root.findByType(ScrollView);
  act(() => list.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 375, height: 700 } } }));
  act(() => list.props.onScroll({ nativeEvent: { contentOffset: { x: 0, y: 240 }, layoutMeasurement: { width: 390, height: 700 } } }));
  expect(seen.current).toEqual({ y: 240, height: 700 });
  // A browser gives a page that another one covers no height, and says that it is at its top. When it is back it is where it was.
  act(() => {
    list.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 0, height: 0 } } });
    list.props.onScroll({ nativeEvent: { contentOffset: { x: 0, y: 0 }, layoutMeasurement: { width: 0, height: 0 } } });
  });
  expect(seen.current).toEqual({ y: 240, height: 700 });
});

it('PageHeading marks the title as a header', () => {
  const tree = render(<PageHeading kicker="Assigned by Riya" title="Training" />);
  const title = tree.root.findAll((node) => node.props.children === 'Training' && node.props.accessibilityRole === 'header');
  expect(title.length).toBeGreaterThan(0);
  expect(texts(tree)).toContain('Assigned by Riya');
});

it('Segmented reports the selected option and calls onChange', () => {
  const onChange = jest.fn();
  const tree = render(<Segmented label="Training view" value="plan" onChange={onChange} options={[{ value: 'plan', label: 'Plan' }, { value: 'history', label: 'History' }]} />);
  const option = (label: string) => tree.root.findAll((node) => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function')[0];
  expect(option('Plan').props.accessibilityState).toEqual({ selected: true });
  expect(option('History').props.accessibilityState).toEqual({ selected: false });
  act(() => option('History').props.onPress());
  expect(onChange).toHaveBeenCalledWith('history');
});

it('ListRow is a button named by its title, at least 44 tall', () => {
  const onPress = jest.fn();
  const tree = render(<ListGroup><ListRow title="Measurements" subtitle="Body measurements and trends" icon="chart" onPress={onPress} /></ListGroup>);
  const row = tree.root.findAll((node) => node.props.accessibilityRole === 'button' && typeof node.props.onPress === 'function')[0];
  expect(row.props.accessibilityLabel).toBe('Measurements, Body measurements and trends');
  const style = typeof row.props.style === 'function' ? StyleSheet.flatten(row.props.style({ pressed: false })) : flat(row);
  expect(style.minHeight).toBeGreaterThanOrEqual(44);
  act(() => row.props.onPress());
  expect(onPress).toHaveBeenCalled();
});

it('StateCard shows its action only with a handler', () => {
  const withAction = render(<StateCard icon="training" title="Your plan couldn’t load." actionLabel="Try again" onAction={jest.fn()} />);
  expect(texts(withAction)).toContain('Try again');
  const without = render(<StateCard icon="training" title="Your plan comes next." actionLabel="Try again" />);
  expect(texts(without)).not.toContain('Try again');
});

it('StateCard turns a network error into the calm offline state, but keeps a local one', () => {
  act(() => setAppOffline(true));
  const network = render(<StateCard icon="training" title="Your plan couldn’t load." message="Retry to load it." actionLabel="Try again" onAction={jest.fn()} />);
  expect(texts(network)).toEqual(expect.arrayContaining(['Connect to see your history', 'Retry']));
  expect(texts(network)).not.toContain('Your plan couldn’t load.');
  const local = render(<StateCard kind="local" icon="clock" title="Saved workouts couldn’t be read." actionLabel="Reload" onAction={jest.fn()} />);
  expect(texts(local)).toContain('Saved workouts couldn’t be read.');
});

it('Skeleton holds still under Reduce Motion', () => {
  mockReduced = true;
  const tree = render(<Skeleton height={118} />);
  expect(tree.root.findAll((node) => node.props.style && 'animationName' in (StyleSheet.flatten(node.props.style) ?? {}))).toHaveLength(0);
  mockReduced = false;
  const moving = render(<Skeleton height={118} />);
  expect(moving.root.findAll((node) => node.props.style && 'animationName' in (StyleSheet.flatten(node.props.style) ?? {})).length).toBeGreaterThan(0);
});

it('Avatar shows the first letter, or a dash for no name', () => {
  expect(initial('asha Rao')).toBe('A');
  expect(initial('  ')).toBe('—');
  expect(initial(null)).toBe('—');
  const tree = render(<Avatar name="Riya Shah" size="large" />);
  expect([...new Set(texts(tree))]).toEqual(['R']);
  expect(tree.root.findAll((node) => node.props.accessibilityElementsHidden === true).length).toBeGreaterThan(0);
});

it('download is one of the icons', () => {
  expect(ICON_NAMES).toContain('download');
});

it('Segmented options reach the minimum touch size and the group is announced', () => {
  const tree = render(<Segmented label="Training view" value="plan" onChange={jest.fn()} options={[{ value: 'plan', label: 'Plan' }, { value: 'history', label: 'History' }]} />);
  const option = tree.root.findAll((node) => node.props.accessibilityLabel === 'Plan' && typeof node.props.onPress === 'function')[0];
  expect(38 + 2 * (option.props.hitSlop ?? 0)).toBeGreaterThanOrEqual(48);
  expect(tree.root.findAll((node) => node.props.accessibilityLabel === 'Training view' && node.props.accessibilityRole === 'radiogroup').length).toBeGreaterThan(0);
});

import { FlatList } from 'react-native';
import { act, create } from 'react-test-renderer';

import { HistoryList } from './HistoryList';

const mockPush = jest.fn();
const mockLoadMore = jest.fn();
let mockHistory: Record<string, unknown>;
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('expo-router/react-navigation', () => ({ useScrollToTop: () => undefined }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('@/lib/dates', () => ({ ...jest.requireActual('@/lib/dates'), localDateString: () => '2026-12-02' }));
jest.mock('../useWorkoutHistory', () => ({ useWorkoutHistory: () => mockHistory }));

const v2 = JSON.stringify({ version: 2, planDayNumber: 2, exercises: [{ name: 'Back squat', tracking: 'weight-reps', sets: [{ setNumber: 1, weight: '100', reps: '5', rpe: '', completed: true }] }] });
const baseHistory = { logs: [{ id: 'log-1', date: '2026-12-01', title: 'Day 2 — Lower', content: v2 }], total: 1, thisWeek: 1, isLoading: false, isError: false, refetch: jest.fn(), loadMore: mockLoadMore, localRecords: [], localError: null, queuedCount: 0, blockedCount: 0, reloadLocal: jest.fn() };
const render = () => {
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<HistoryList header={null} />); });
  return tree;
};
const texts = (tree: ReturnType<typeof create>) => [...new Set(tree.root.findAll((node) => typeof node.props.children === 'string').map((node) => node.props.children as string))];
const press = (tree: ReturnType<typeof create>, label: string) => act(() => tree.root.findAll((node) => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function')[0].props.onPress());

beforeEach(() => { jest.clearAllMocks(); mockHistory = { ...baseHistory }; jest.useFakeTimers(); jest.setSystemTime(new Date(2026, 11, 2, 12)); });
afterEach(() => jest.useRealTimers());

it('rows show date, title and sets with volume and open the summary', () => {
  const tree = render();
  expect(texts(tree)).toEqual(expect.arrayContaining(['This week', 'Tuesday, 1 December', 'Day 2 — Lower', '1 set · 500 kg volume']));
  press(tree, 'Day 2 — Lower, 1 December 2026, 1 set · 500 kg volume');
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/(app)/workout-summary', params: { logId: 'log-1' } });
});

it('saved-on-device workouts come first with their sync status and open the logger', () => {
  mockHistory = { ...baseHistory, localRecords: [{ id: 'u:2026-12-02', user_id: 'u', date: '2026-12-02', title: 'Gym session', content: v2, existingLogId: null, queuedAt: 1 }], queuedCount: 1 };
  const tree = render();
  const all = texts(tree);
  expect(all).toEqual(expect.arrayContaining(['Saved on this device', '1 waiting to sync', 'Gym session']));
  expect(all.indexOf('Saved on this device')).toBeLessThan(all.indexOf('This week'));
  press(tree, 'Open saved workout Gym session from 2026-12-02');
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/(app)/logger', params: { date: '2026-12-02', logId: '', outboxId: 'u:2026-12-02' } });
});

it('Log a workout opens the logger for today', () => {
  press(render(), 'Log a workout');
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/(app)/logger', params: { date: '2026-12-02' } });
});

it('loads more at the end of the list', () => {
  const tree = render();
  act(() => tree.root.findByType(FlatList).props.onEndReached());
  expect(mockLoadMore).toHaveBeenCalled();
});

it('the empty state offers Log a workout', () => {
  mockHistory = { ...baseHistory, logs: [], total: 0 };
  const tree = render();
  expect(texts(tree)).toContain('No workouts logged yet');
  expect(tree.root.findAll((node) => node.props.accessibilityLabel === 'Log a workout' && typeof node.props.onPress === 'function').length).toBeGreaterThan(0);
});

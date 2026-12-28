import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ScrollView } from 'react-native';

import { log, PLAN, plan, runId } from '@/features/running/runningFixture';
import type { Running, ShownLog } from '@/features/running/useRunning';
import type { HomeModel } from '../useHomeModel';
import { HomeScreenV2 } from './HomeScreenV2';

const mockPush = jest.fn();
const mockRefreshHome = jest.fn();
let mockRunning: Running;
const mockLoading = { state: 'loading' };
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('expo-router/react-navigation', () => ({ useScrollToTop: () => undefined }));
jest.mock('@/features/install/InstallCard', () => ({ InstallCard: () => null }));
jest.mock('../useCoachPlanNotice', () => ({ useCoachPlanNotice: () => ({ notice: null, dismiss: jest.fn() }) }));
jest.mock('@/features/running/useRunning', () => ({ useRunning: () => mockRunning }));
jest.mock('../useHomeModel', () => ({
  useHomeModel: (): Partial<HomeModel> => ({
    today: '2026-12-17', data: { profile: mockLoading, checkIns: { state: 'ready', data: [] }, plan: mockLoading, coach: mockLoading, assessment: mockLoading, loggedPlanDays: mockLoading, refreshing: false } as unknown as HomeModel['data'],
    profile: null, rows: [], assigned: [], pendingDays: [], trainingCurrent: false, program: { kind: 'unknown' } as HomeModel['program'], action: null, week: [], refresh: mockRefreshHome,
  }),
}));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('@/lib/offline-state', () => ({ useAppOffline: () => false, useInlineOfflineNotice: () => false }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

const shown = (week: number, place: number, change: Partial<ShownLog> = {}): ShownLog => ({ ...log(week, place), delivery: 'synced', ...change });
const open = (change: Partial<Running>) => {
  mockRunning = { state: 'ready', plan: plan(), earlier: [], logs: [shown(3, 1)], replies: new Map(), refresh: jest.fn(), ...change };
  return render(<HomeScreenV2 />);
};
beforeEach(() => jest.clearAllMocks());

it('has today’s run, and opens its page', async () => {
  await open({});
  expect(screen.getByText('Today’s run')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: 'Log run' }));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/(app)/run', params: { plan: PLAN, run: runId(3, 2) } });
});

it.each<[string, Partial<Running>]>([
  ['once it is logged', { logs: [shown(3, 2)] }],
  ['once it waits on the phone', { logs: [shown(3, 2, { delivery: 'queued' })] }],
  ['when the plan has ended', { plan: plan({ status: 'ended', ended_on: '2026-12-16' }) }],
  ['before the plan starts', { plan: plan({ first_monday: '2026-12-21' }) }],
  ['without a running plan', { state: 'none', plan: null }],
  ['while the runs are read: it may be logged already', { state: 'loading' }],
  ['when the runs couldn’t be read', { state: 'error' }],
])('has none %s', async (_when, change) => {
  await open(change);
  expect(screen.queryByText('Today’s run')).toBeNull();
});

it('pulling down reads the runs again too', async () => {
  await open({});
  const list = screen.getByTestId('home-screen') as unknown as { props: React.ComponentProps<typeof ScrollView> };
  await act(async () => { list.props.refreshControl!.props.onRefresh!(); });
  expect(mockRefreshHome).toHaveBeenCalledTimes(1);
  expect(mockRunning.refresh).toHaveBeenCalledTimes(1);
});

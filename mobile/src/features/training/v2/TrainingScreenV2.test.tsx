import { fireEvent, render, screen } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

import { plan } from '@/features/running/runningFixture';
import type { Running } from '@/features/running/useRunning';
import { TrainingScreenV2 } from './TrainingScreenV2';

let mockRunning: Running;
const mockViewProps: Record<string, unknown>[] = [];
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }), useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]) }));
jest.mock('expo-router/react-navigation', () => ({ useScrollToTop: () => undefined }));
jest.mock('@/hooks/useCoach', () => ({ useCoach: () => ({ data: { kind: 'assigned', coach: { full_name: 'Riya Shah' } } }) }));
jest.mock('@/features/running/useRunning', () => ({ useRunning: () => mockRunning }));
jest.mock('@/features/running/v2/RunningView', () => ({
  RunningView: (props: Record<string, unknown>) => { mockViewProps.push(props); return null; },
}));
jest.mock('@/features/training/useTrainingPlanModel', () => ({
  useTrainingPlanModel: () => ({ phase: 'ready', source: 'user', pointer: null, days: [], statusOf: () => 'unknown', focusedDay: undefined, provenance: { hasChanged: false, updatedAt: null }, notes: { training: null, cardio: null, steps: null }, errors: [], startDay: jest.fn(), sessionsThisWeek: () => ({ done: 2, planned: 4 }) }),
}));

const NONE: Running = { state: 'none', plan: null, earlier: [], logs: [], replies: new Map(), refresh: jest.fn() };
const READY: Running = { ...NONE, state: 'ready', plan: plan() };
const options = () => screen.getAllByRole('button').map((button) => button.props.accessibilityLabel as string);
const onViewChange = jest.fn();
const open = (running: Running, view: 'plan' | 'running' | 'history' = 'plan') => { mockRunning = running; return render(<TrainingScreenV2 initialView={view} onViewChange={onViewChange} />); };

let appChanged: (state: AppStateStatus) => void;
beforeEach(() => {
  mockViewProps.length = 0;
  onViewChange.mockClear();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => { appChanged = listener as typeof appChanged; return { remove: () => undefined } as ReturnType<typeof AppState.addEventListener>; });
});

it('without a plan Training is as before', async () => {
  await open(NONE);
  expect(options()).toEqual(['Plan', 'History']);
  const before = JSON.stringify(screen.toJSON());
  expect(screen.getByText('No sessions in this plan')).toBeOnTheScreen();
  // Also while it isn't known yet, or couldn't be read: nothing hints at a plan that may not exist.
  for (const state of ['loading', 'error'] as const) {
    await screen.unmount();
    await open({ ...NONE, state });
    expect(JSON.stringify(screen.toJSON())).toBe(before);
  }
});

it('with one it has three views', async () => {
  await open(READY);
  expect(options()).toEqual(['Strength', 'Running', 'History']);
  await fireEvent.press(screen.getByRole('button', { name: 'Running' }));
  expect(onViewChange).toHaveBeenCalledWith('running');
  expect(mockViewProps.at(-1)).toMatchObject({ running: READY, sessions: { done: 2, planned: 4 }, coachName: 'Riya Shah' });
  expect(screen.queryByText('No sessions in this plan')).toBeNull();
});

it('the address opens Running, and Strength without a plan', async () => {
  await open(READY, 'running');
  expect(mockViewProps).toHaveLength(1);
  await screen.unmount();
  await open(NONE, 'running');
  expect(mockViewProps).toHaveLength(1);
  expect(options()).toEqual(['Plan', 'History']);
  expect(screen.getByText('No sessions in this plan')).toBeOnTheScreen();
});

it.each(['loading', 'error'] as const)('while it is %s, Running stays for a client who asked for it, or whose plan is known', async (state) => {
  await open({ ...NONE, state }, 'running');
  expect(options()).toEqual(['Strength', 'Running', 'History']);
  expect(mockViewProps.at(-1)).toMatchObject({ running: { state } });
  await screen.unmount();
  await open({ ...READY, state });
  expect(options()).toEqual(['Strength', 'Running', 'History']);
});

it('looks for a running plan again when the client comes back, also when there was none', async () => {
  const refresh = jest.fn();
  await open({ ...NONE, refresh });
  expect(refresh).toHaveBeenCalledTimes(1);
  appChanged('background');
  expect(refresh).toHaveBeenCalledTimes(1);
  appChanged('active');
  expect(refresh).toHaveBeenCalledTimes(2);
});

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { useQuery } from '@tanstack/react-query';
import { Alert } from 'react-native';

import { saveWorkoutLog } from '@/lib/outbox';
import { LoggerScreenV2 } from './LoggerScreenV2';

const mockRouter = { back: jest.fn(), replace: jest.fn(), setParams: jest.fn(), push: jest.fn() };
const mockDispatch = jest.fn();
const mockSaveDraftNow = jest.fn(async (_data?: unknown) => true);
let mockLeave: ((event: { data: { action: unknown } }) => void) | null = null;
jest.mock('expo-router', () => ({ useRouter: () => mockRouter, useNavigation: () => ({ dispatch: mockDispatch }), useLocalSearchParams: () => ({}) }));
jest.mock('expo-router/react-navigation', () => ({
  useScrollToTop: () => {}, useIsFocused: () => true,
  usePreventRemove: (prevent: boolean, callback: any) => { mockLeave = prevent ? callback : null; },
}));
jest.mock('@tanstack/react-query', () => ({ useQuery: jest.fn(), useQueryClient: () => ({ invalidateQueries: jest.fn() }) }));
jest.mock('@react-native-community/netinfo', () => ({ addEventListener: () => () => {} }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/lib/outbox', () => ({ readOutbox: jest.fn(), retryWorkoutRecovery: jest.fn(), saveWorkoutLog: jest.fn(), associateWorkoutOutbox: jest.fn(), subscribeWorkoutDelivery: jest.fn(() => () => {}), flushOutbox: jest.fn(async () => 0) }));
jest.mock('@/hooks/useWorkoutDraft', () => ({
  useWorkoutDraft: () => ({ saveDraft: jest.fn(async () => true), saveDraftNow: mockSaveDraftNow, associateDraft: jest.fn(async () => true), clearDraft: jest.fn(async () => true), draftStatus: 'saved' }),
  readWorkoutDraft: jest.fn(),
}));
jest.mock('@/hooks/usePlans', () => ({
  useWorkoutPlan: () => ({ data: { days: [{ id: 'd1', day_number: 1, focus: 'Legs', exercises: [{ id: 'sq', name: 'Back squat', sets: 2, reps: '8', restSeconds: 90, warmupSets: 0, substitutions: [] }] }] }, isPending: false, isError: false, refetch: jest.fn() }),
  useUserProfile: () => ({ data: { active_workout_plan: '{"level":"Beginner"}', full_name: 'Asha Rao' }, isSuccess: true, isFetching: false, isError: false, refetch: jest.fn() }),
  parsePointer: (raw: string | null) => (raw ? JSON.parse(raw) : null),
}));
jest.mock('@/hooks/usePackData', () => ({ useLastSets: () => ({ data: undefined }) }));
jest.mock('@/features/native-surfaces/hooks', () => ({ useWorkoutActivity: () => ({ end: jest.fn(), resume: jest.fn(), replace: jest.fn() }) }));
jest.mock('@/components/logger/useRestTimer', () => {
  const timer = { running: false, paused: false, complete: false, remaining: 0, duration: 0, start: jest.fn(), reset: jest.fn(), toggle: jest.fn(), skip: jest.fn(), extend: jest.fn() };
  return { useRestTimer: () => timer, useRestTimerActions: () => timer };
});
jest.mock('@/features/workout/useRestPreference', () => ({ useRestPreference: () => ({ preference: { autoStart: false, seconds: null }, change: jest.fn(), error: null }) }));
jest.mock('@/components/logger/SwipeableSlide', () => ({ SwipeableSlide: ({ children }: any) => children }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('@/lib/offline-state', () => ({ useAppOffline: () => false, useInlineOfflineNotice: () => false }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
jest.mock('react-native-gesture-handler', () => {
  const chain: any = {};
  for (const key of ['runOnJS', 'enabled', 'activeOffsetX', 'failOffsetY', 'onEnd']) chain[key] = () => chain;
  return { Gesture: { Pan: () => chain }, GestureDetector: ({ children }: any) => children };
});
jest.mock('@gorhom/bottom-sheet', () => {
  const React = jest.requireActual('react');
  const { View, TextInput } = jest.requireActual('react-native');
  const Modal = React.forwardRef(function MockModal({ children }: any, ref: any) { React.useImperativeHandle(ref, () => ({ present: () => {}, dismiss: () => {} })); return React.createElement(View, null, children); });
  return { BottomSheetModal: Modal, BottomSheetBackdrop: View, BottomSheetScrollView: View, BottomSheetTextInput: TextInput, useBottomSheetTimingConfigs: (config: unknown) => config };
});

const DATE = '2026-09-15';
const STARTED = new Date(Date.now() - 20 * 60 * 1000).toISOString();
const set = (id: string) => ({ id, reps: '8', weight: '60', rpe: '', duration: '', kind: 'work', completed: false });
let records: unknown;
let local: unknown;
beforeEach(() => {
  jest.clearAllMocks();
  mockLeave = null;
  records = [];
  local = { draft: { workoutTitle: 'Day 1 — Legs', exercises: [{ id: 'sq', name: 'Back squat', tracking: 'weight-reps', sets: [set('s1'), set('s2')] }], selectedPlanId: '1', existingLogId: null, savedAt: 1, session: { startedAt: STARTED } }, queued: null };
  jest.mocked(useQuery).mockImplementation(({ queryKey }: any) => {
    const isRecords = queryKey[0] === 'workoutSessionRecords';
    const data = isRecords ? records : queryKey[0] === 'previousWorkoutData' ? { byName: {}, names: [] } : queryKey[0] === 'workoutBaseDraftFlag' ? false : queryKey[2] === 'pack-days' ? undefined : local;
    return { data, isError: false, isSuccess: data !== undefined, isFetching: false, refetch: jest.fn(async () => undefined) } as any;
  });
});

const sent = (call = 0) => JSON.parse(jest.mocked(saveWorkoutLog).mock.calls[call][0].content);

async function completeBothSets() {
  await fireEvent.press(await screen.findByTestId('logger-check-current'));
  await fireEvent.press(screen.getByRole('radio', { name: 'Hard' }));
  await fireEvent.press(screen.getByTestId('logger-check-current'));
}
async function toSummary() {
  await fireEvent.press(screen.getByTestId('logger-finish-visible'));
  await fireEvent.press(await screen.findByTestId('logger-review-continue'));
  await screen.findByText('How hard was today?');
}

it('logs a session offline with effort and duration', async () => {
  jest.mocked(saveWorkoutLog).mockResolvedValue({ status: 'offline', logId: null } as never);
  await render(<LoggerScreenV2 userId="u" date={DATE} logId={null} />);
  expect(await screen.findByRole('header', { name: 'Back squat' })).toBeTruthy();
  await completeBothSets();
  await toSummary();
  expect(screen.getByText('Strong work,\nAsha.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Save workout' }).props.accessibilityState.disabled).toBe(true);
  await fireEvent.press(screen.getByRole('radio', { name: '8' }));
  await fireEvent.press(screen.getByTestId('confirm-save-workout'));
  expect(await screen.findByText('Saved on this device')).toBeTruthy();
  const content = sent();
  expect(content).toEqual(expect.objectContaining({ startedAt: STARTED, finishedAt: expect.any(String), sessionEffort: 8 }));
  expect(content.durationSeconds).toBeGreaterThanOrEqual(1190);
  expect(content.durationSeconds).toBeLessThan(1300);
  expect(content.exercises[0].sets.map((row: any) => [row.completed, row.effort, typeof row.completedAt])).toEqual([[true, 'hard', 'string'], [true, undefined, 'string']]);
});

it('Skip stores no session effort', async () => {
  jest.mocked(saveWorkoutLog).mockResolvedValue({ status: 'offline', logId: null } as never);
  await render(<LoggerScreenV2 userId="u" date={DATE} logId={null} />);
  await completeBothSets();
  await toSummary();
  await fireEvent.press(screen.getByRole('radio', { name: '6' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Skip and save' }));
  await screen.findByText('Saved on this device');
  expect(sent()).not.toHaveProperty('sessionEffort');
});

it('recovers a blocked save as in v1', async () => {
  jest.mocked(saveWorkoutLog).mockResolvedValueOnce({ status: 'blocked', logId: null, failure: { kind: 'permission', retryable: false, code: 'http-403' } } as never);
  await render(<LoggerScreenV2 userId="u" date={DATE} logId={null} />);
  await completeBothSets();
  await toSummary();
  await fireEvent.press(screen.getByRole('button', { name: 'Skip and save' }));
  expect(await screen.findByText('Couldn’t sync workout')).toBeTruthy();
  expect(screen.getByText('Saved on this device. Review this workout and retry syncing.')).toBeTruthy();
  jest.mocked(saveWorkoutLog).mockResolvedValueOnce({ status: 'synced', logId: 'created' } as never);
  await fireEvent.press(screen.getByRole('button', { name: 'Retry save' }));
  await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith({ pathname: '/(app)/workout-summary', params: { logId: 'created' } }));
  expect(sent(1).finishedAt).toBe(sent(0).finishedAt);
});

it('the leave dialog keeps the draft', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await render(<LoggerScreenV2 userId="u" date={DATE} logId={null} />);
  await fireEvent.press(await screen.findByTestId('logger-check-current'));
  expect(mockLeave).not.toBeNull();
  await act(async () => { mockLeave?.({ data: { action: { type: 'GO_BACK' } } }); });
  expect(alert).toHaveBeenCalledWith('Leave this workout?', expect.any(String), expect.any(Array), expect.anything());
  const keep = (alert.mock.calls[0][2] as { text: string; onPress?: () => Promise<void> }[]).find((button) => button.text === 'Save draft & exit');
  await act(async () => { await keep?.onPress?.(); });
  expect(mockSaveDraftNow).toHaveBeenCalledWith(expect.objectContaining({ workoutTitle: 'Day 1 — Legs', session: { startedAt: STARTED } }));
  await waitFor(() => expect(mockDispatch).toHaveBeenCalledWith({ type: 'GO_BACK' }));
  alert.mockRestore();
});

it('editing a saved log keeps its times', async () => {
  const saved = { version: 2, startedAt: '2026-09-15T07:00:00.000Z', finishedAt: '2026-09-15T08:00:00.000Z', durationSeconds: 3600, planDayNumber: 1,
    exercises: [{ name: 'Back squat', tracking: 'weight-reps', sets: [{ reps: '8', weight: '60', rpe: '', completed: true, completedAt: '2026-09-15T07:10:00.000Z' }, { reps: '8', weight: '60', rpe: '', completed: false }] }] };
  records = [{ id: 'old', title: 'Day 1 — Legs', content: JSON.stringify(saved), date: DATE }];
  local = { draft: null, queued: null };
  jest.mocked(saveWorkoutLog).mockResolvedValue({ status: 'synced', logId: 'old' } as never);
  await render(<LoggerScreenV2 userId="u" date={DATE} logId="old" />);
  expect(screen.queryByLabelText(/Time so far/)).toBeTruthy();
  await fireEvent.press(await screen.findByTestId('logger-check-current'));
  await toSummary();
  await fireEvent.press(screen.getByRole('button', { name: 'Skip and save' }));
  await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
  expect(sent()).toEqual(expect.objectContaining({ startedAt: saved.startedAt, finishedAt: saved.finishedAt, durationSeconds: 3600 }));
  expect(sent().exercises[0].sets[0].completedAt).toBe('2026-09-15T07:10:00.000Z');
});

it('un-checking the last set within 650 ms cancels the move to the next exercise', async () => {
  local = { draft: { workoutTitle: 'Day 1 — Legs', exercises: [
    { id: 'sq', name: 'Back squat', tracking: 'weight-reps', sets: [set('s1')] },
    { id: 'rdl', name: 'Romanian deadlift', tracking: 'weight-reps', sets: [set('r1')] },
  ], selectedPlanId: '1', existingLogId: null, savedAt: 1, session: { startedAt: STARTED } }, queued: null };
  await render(<LoggerScreenV2 userId="u" date={DATE} logId={null} />);
  await fireEvent.press(await screen.findByTestId('logger-check-current'));
  await fireEvent.press(screen.getByRole('button', { name: 'Mark set 1 incomplete' }));
  await act(async () => { await new Promise((done) => setTimeout(done, 750)); });
  expect(screen.getByRole('header', { name: 'Back squat' })).toBeTruthy();
  await fireEvent.press(screen.getByTestId('logger-check-current'));
  await waitFor(() => expect(screen.getByRole('header', { name: 'Romanian deadlift' })).toBeTruthy());
});

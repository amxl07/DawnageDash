/* eslint-disable @typescript-eslint/no-require-imports */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { CheckInFlowV2 } from './CheckInFlowV2';
import { draftProgress } from './checkin-questions';

const TODAY = '2026-09-16';
const LAST = { date: '2026-09-15', morning_weight: 72.6, sleep_hours: 7.5, calorie_intake: 2100, water_liters: 2.4, daily_steps: 8500, protein: 140, carbs: 210, fats: 60,
  energy_level: 6, stress_level: 4, hunger_level: 3, digestion: 'none', workout_status: 'rest_day', workout_performance: null, nutrition_score: 6, notes: null };
let mockParams: Record<string, string> = {};
let mockRows: any[] = [];
let mockDrafts: Record<string, { form: any; step: number; savedAt: number }> = {};
let mockGuard: ((replay: () => void) => Promise<boolean>) | null = null;
const mockSave = jest.fn();
const mockRouter = { canGoBack: () => true, back: jest.fn(), replace: jest.fn(), navigate: jest.fn(), push: jest.fn(), setParams: jest.fn() };

jest.mock('expo-router', () => ({ useRouter: () => mockRouter, useLocalSearchParams: () => mockParams }));
jest.mock('expo-router/react-navigation', () => ({ useScrollToTop: () => {}, useNavigation: () => ({ dispatch: jest.fn() }), usePreventRemove: () => {}, useFocusEffect: (callback: () => void) => { require('react').useEffect(callback, [callback]); } }));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u' } }) }));
jest.mock('@/hooks/usePlans', () => ({ useUserProfile: () => ({ data: { package_start_date: '2026-09-01' }, isError: false }) }));
jest.mock('@/hooks/useDashboardData', () => ({
  useLatestCheckIn: () => ({ data: undefined }),
  useDailyCheckIns: () => ({ data: mockRows, isLoading: false, isError: false, refetch: jest.fn() }),
}));
jest.mock('@/hooks/useCheckInMutation', () => ({ useCheckInMutation: () => ({ mutateAsync: mockSave }), findPreviousCheckIn: (rows: any[], date: string) => rows?.filter((row) => row.date < date).sort((a, b) => b.date.localeCompare(a.date))[0] ?? null }));
jest.mock('@/hooks/useCheckInDraft', () => ({
  clearCheckInDraftIfUnchanged: jest.fn(async () => true),
  useCheckInDraft: (_user: string, date: string) => require('react').useMemo(() => ({
    loadDraft: async () => mockDrafts[date] ?? null,
    saveDraft: (form: any, step: number) => { mockDrafts[date] = { form: { ...form }, step, savedAt: Date.now() }; },
    saveDraftNow: async (form: any, step: number) => { mockDrafts[date] = { form: { ...form }, step, savedAt: Date.now() }; return true; },
    clearDraft: async () => { delete mockDrafts[date]; return true; },
    draftStatus: 'saved',
  }), [date]),
}));
jest.mock('@/features/health/v2/HealthImportV2', () => ({ HealthImportV2: () => null }));
jest.mock('../checkInOutbox', () => ({ readCheckInOutbox: async () => [], subscribeCheckInDelivery: () => () => {} }));
jest.mock('../checkInExitGuard', () => ({ registerCheckInExitGuard: (next: any) => { mockGuard = next; return () => { if (mockGuard === next) mockGuard = null; }; } }));
jest.mock('@/lib/dates', () => ({ ...jest.requireActual('@/lib/dates'), localDateString: (date?: Date) => date ? jest.requireActual('@/lib/dates').localDateString(date) : '2026-09-16' }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('@/lib/offline-state', () => ({ useAppOffline: () => false, useInlineOfflineNotice: () => false }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
jest.mock('react-native-gesture-handler', () => {
  const chain: any = {};
  for (const key of ['runOnJS', 'activeOffsetX', 'failOffsetY', 'onEnd']) chain[key] = () => chain;
  return { Gesture: { Pan: () => chain }, GestureDetector: ({ children }: any) => children };
});
jest.mock('@gorhom/bottom-sheet', () => {
  const React = jest.requireActual('react');
  const { View, TextInput } = jest.requireActual('react-native');
  const Modal = React.forwardRef(function MockModal({ children }: any, ref: any) { React.useImperativeHandle(ref, () => ({ present: () => {}, dismiss: () => {} })); return React.createElement(View, null, children); });
  return { BottomSheetModal: Modal, BottomSheetBackdrop: View, BottomSheetScrollView: View, BottomSheetTextInput: TextInput, useBottomSheetTimingConfigs: (config: unknown) => config };
});

async function choose(question: string, word: string) {
  await screen.findByText(question);
  await fireEvent.press(screen.getByRole('radio', { name: new RegExp(`^${word}(,|$)`) }));
}
async function answerDay(training = 'Rest day') {
  await choose('How is your energy?', 'Good');
  await choose('Where is your stress?', 'Low');
  await choose('How is your hunger?', 'Normal');
  await choose('How is your digestion?', 'Normal');
  await choose('Did you train today?', training);
  if (training === 'Done') await choose('How did it go?', 'Strong');
  await choose('How closely did you follow your plan?', 'On plan');
  await screen.findByText('Review today’s numbers. Tap any row to adjust it.');
}

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {}; mockRows = [LAST]; mockDrafts = {}; mockGuard = null;
  mockSave.mockResolvedValue({ status: 'synced' });
});

it('records a full day offline and shows Saved on this device', async () => {
  mockSave.mockResolvedValue({ status: 'offline' });
  await render(<CheckInFlowV2 />);
  await answerDay();
  await fireEvent.press(screen.getByRole('button', { name: 'All same as last time' }));
  await screen.findByText('That’s today.');
  await fireEvent.press(screen.getByTestId('checkin-save'));
  await screen.findByTestId('checkin-receipt');
  expect(mockSave).toHaveBeenCalledTimes(1);
  expect(mockSave.mock.calls[0][0]).toEqual(expect.objectContaining({ date: TODAY, energy_level: 7, stress_level: 2, notes: null, protein: 140, sleep_hours: 7.5, workout_performance: null }));
  expect(screen.getByText('Saved on this device. It sends when you’re back online.')).toBeTruthy();
});

it('restores a half-finished draft at the first unanswered question', async () => {
  const first = await render(<CheckInFlowV2 />);
  await choose('How is your energy?', 'Good');
  await choose('Where is your stress?', 'Low');
  await choose('How is your hunger?', 'Normal');
  await screen.findByText('How is your digestion?');
  await act(async () => { await mockGuard?.(() => {}); });
  await first.unmount();
  expect(draftProgress(mockDrafts[TODAY].form)).toEqual({ answered: 3, total: 7 });
  await render(<CheckInFlowV2 />);
  expect(await screen.findByText('How is your digestion?')).toBeTruthy();
  expect(screen.getByText('4 of 7')).toBeTruthy();
});

it('keeps an untouched older value', async () => {
  mockRows = [{ ...LAST, date: TODAY }];
  mockParams = { date: TODAY, edit: '1' };
  await render(<CheckInFlowV2 />);
  await fireEvent.press(await screen.findByRole('button', { name: /^Stress: Manageable/ }));
  await choose('Where is your stress?', 'High');
  await screen.findByText('That’s today.');
  await fireEvent.press(screen.getByTestId('checkin-save'));
  await waitFor(() => expect(mockSave).toHaveBeenCalled());
  expect(mockSave.mock.calls[0][0]).toEqual(expect.objectContaining({ energy_level: 6, stress_level: 9, hunger_level: 3 }));
});

it('drops How did it go? when training changes to Rest day', async () => {
  await render(<CheckInFlowV2 />);
  await answerDay('Done');
  await fireEvent.press(screen.getByRole('button', { name: 'All same as last time' }));
  await fireEvent.press(await screen.findByRole('button', { name: /^Training: Done/ }));
  await choose('Did you train today?', 'Rest day');
  await screen.findByText('That’s today.');
  expect(screen.queryByRole('button', { name: /^How it went/ })).toBeNull();
  await fireEvent.press(screen.getByTestId('checkin-save'));
  await waitFor(() => expect(mockSave).toHaveBeenCalled());
  expect(mockSave.mock.calls[0][0]).toEqual(expect.objectContaining({ workout_status: 'rest_day', workout_performance: null }));
});

it('shows the blocked reason and retries', async () => {
  mockSave.mockResolvedValueOnce({ status: 'blocked', failure: { kind: 'permission', retryable: false, code: '42501' } }).mockResolvedValueOnce({ status: 'synced' });
  await render(<CheckInFlowV2 />);
  await answerDay();
  await fireEvent.press(screen.getByRole('button', { name: 'All same as last time' }));
  await fireEvent.press(await screen.findByTestId('checkin-save'));
  expect(await screen.findByText(/This account does not currently have permission/)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Retry sync' }));
  await screen.findByTestId('checkin-receipt');
  expect(mockSave).toHaveBeenCalledTimes(2);
});

it('flushes the draft when leaving mid-way', async () => {
  await render(<CheckInFlowV2 />);
  await choose('How is your energy?', 'High');
  await choose('Where is your stress?', 'Elevated');
  const replay = jest.fn();
  await act(async () => { await mockGuard?.(replay); });
  expect(replay).toHaveBeenCalled();
  expect(mockDrafts[TODAY].form).toEqual(expect.objectContaining({ energyLevel: 9, stressLevel: 7 }));
});

it('opens the number sheet on a row and commits only on Use this value', async () => {
  await render(<CheckInFlowV2 />);
  await answerDay();
  await fireEvent.press(screen.getByRole('button', { name: /^Weight: not answered/ }));
  await fireEvent.press(screen.getByRole('button', { name: 'Increase Weight' }));
  expect(screen.getByRole('button', { name: /^Weight: not answered/ })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Use this value' }));
  expect(screen.getByRole('button', { name: /^Weight: 72\.7 kg/ })).toBeTruthy();
});

it('goes back to review from a chip without rewriting the older value', async () => {
  mockRows = [{ ...LAST, date: TODAY }];
  mockParams = { date: TODAY, edit: '1' };
  await render(<CheckInFlowV2 />);
  await fireEvent.press(await screen.findByRole('button', { name: /^Energy: Steady/ }));
  await screen.findByText('How is your energy?');
  await fireEvent.press(screen.getByRole('button', { name: 'Back to review' }));
  await screen.findByText('That’s today.');
  await fireEvent.press(screen.getByTestId('checkin-save'));
  await waitFor(() => expect(mockSave).toHaveBeenCalled());
  expect(mockSave.mock.calls[0][0]).toEqual(expect.objectContaining({ energy_level: 6, stress_level: 4, hunger_level: 3, nutrition_score: 6 }));
});

it('asks before Start again clears the draft', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  mockDrafts[TODAY] = { form: { ...require('../model').EMPTY_FORM, energyLevel: 7 }, step: 0, savedAt: Date.now() };
  await render(<CheckInFlowV2 />);
  await screen.findByText('Where is your stress?');
  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  await fireEvent.press(await screen.findByRole('button', { name: 'Start again' }));
  expect(alert).toHaveBeenCalledWith('Start again?', expect.any(String), expect.any(Array));
  expect(mockDrafts[TODAY]).toBeDefined();
  const confirm = (alert.mock.calls[0][2] as { text: string; onPress?: () => void }[]).find((button) => button.text === 'Start again');
  await act(async () => { confirm?.onPress?.(); });
  await waitFor(() => expect(mockDrafts[TODAY]).toBeUndefined());
  alert.mockRestore();
});

it('Back during the confirm stays where you went', async () => {
  await render(<CheckInFlowV2 />);
  await choose('How is your energy?', 'Good');
  await choose('Where is your stress?', 'Low');
  await screen.findByText('How is your hunger?');
  await fireEvent.press(screen.getByRole('radio', { name: /^Normal/ }));
  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  await act(async () => { await new Promise((done) => setTimeout(done, 500)); });
  expect(screen.getByText('Where is your stress?')).toBeTruthy();
});

it('a past day offers Return to today', async () => {
  mockParams = { date: '2026-09-14' };
  await render(<CheckInFlowV2 />);
  await screen.findByText('Recording a past day.');
  await fireEvent.press(screen.getByRole('button', { name: 'Return to today' }));
  await waitFor(() => expect(screen.queryByText('Recording a past day.')).toBeNull());
  expect(screen.getByText('Wednesday, 16 September')).toBeTruthy();
});

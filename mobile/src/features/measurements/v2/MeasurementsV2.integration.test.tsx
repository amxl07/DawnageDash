import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import type { BodyMeasurement } from '@/types/db';
import { latestCards, MeasurementsV2 } from './MeasurementsV2';
import { stepMeasurement } from './MeasurementSheetV2';

const mockMutateAsync = jest.fn();
const mockRefetch = jest.fn();
let mockRows: BodyMeasurement[] | undefined;
let mockLoading = false;
let mockError = false;
jest.mock('expo-router', () => ({ useRouter: () => ({ back: jest.fn() }) }));
jest.mock('expo-router/react-navigation', () => ({ useScrollToTop: () => {} }));
jest.mock('expo-haptics', () => ({ notificationAsync: jest.fn(), NotificationFeedbackType: { Success: 'success', Error: 'error' } }));
jest.mock('@/hooks/useMeasurements', () => ({
  useMeasurements: () => ({ data: mockRows, isLoading: mockLoading, isError: mockError, refetch: mockRefetch }),
  useMeasurementMutation: () => ({ mutateAsync: mockMutateAsync, isPending: false }),
}));
jest.mock('@/hooks/useDashboardData', () => ({ useDailyCheckIns: () => ({ data: [{ date: '2026-11-20', morning_weight: 73.4 }, { date: '2026-11-30', morning_weight: 72.4 }] }) }));
jest.mock('@/lib/dates', () => ({ ...jest.requireActual('@/lib/dates'), localDateString: () => '2026-12-02' }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('@/lib/offline-state', () => ({ useAppOffline: () => false, useInlineOfflineNotice: () => false }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
jest.mock('@gorhom/bottom-sheet', () => {
  const React = jest.requireActual('react');
  const { View, TextInput } = jest.requireActual('react-native');
  const Modal = React.forwardRef(function MockModal({ children }: any, ref: any) { React.useImperativeHandle(ref, () => ({ present: () => {}, dismiss: () => {} })); return React.createElement(View, null, children); });
  return { BottomSheetModal: Modal, BottomSheetBackdrop: View, BottomSheetScrollView: View, BottomSheetTextInput: TextInput, useBottomSheetTimingConfigs: (config: unknown) => config };
});

const entry = (id: string, date: string, values: Partial<Record<'chest' | 'waist' | 'hips' | 'thighs' | 'arms', number | null>>) =>
  ({ id, user_id: 'u', date, chest: null, waist: null, hips: null, thighs: null, arms: null, created_at: '', ...values } as unknown as BodyMeasurement);
const ROWS = [
  entry('new', '2026-11-28', { chest: 92.1, waist: 78.4, hips: 99.3, arms: 30.8 }),
  entry('mid', '2026-11-21', { chest: 91.9, waist: 78.5 }),
  entry('old', '2026-11-14', { hips: 99.6, arms: 30.8, thighs: 57.6 }),
];
beforeEach(() => { jest.clearAllMocks(); mockRows = ROWS; mockLoading = false; mockError = false; });

test('cards: latest value and the change since the previous entry that has the field', () => {
  expect(latestCards(ROWS)).toEqual([
    { key: 'chest', label: 'Chest', value: '92.1', change: { text: '+0.2', down: false } },
    { key: 'waist', label: 'Waist', value: '78.4', change: { text: '−0.1', down: true } },
    { key: 'hips', label: 'Hips', value: '99.3', change: { text: '−0.3', down: true } },
    { key: 'thighs', label: 'Thighs', value: null, change: null },
    { key: 'arms', label: 'Arms', value: '30.8', change: null },
  ]);
  expect(latestCards([])).toBeNull();
});

test('−/+ step 0.1 and stay within 20–250 cm; empty or unreadable rows do not step', () => {
  expect(stepMeasurement('78.4', -0.1)).toBe('78.3');
  expect(stepMeasurement('249.95', 0.1)).toBe('250');
  expect(stepMeasurement('20', -0.1)).toBe('20');
  expect([stepMeasurement('', 0.1), stepMeasurement('78,4', 0.1)]).toEqual([null, null]);
});

test('the screen shows the weekly weight, the cards and the history', async () => {
  await render(<MeasurementsV2 />);
  expect(screen.getByText('72.4 kg')).toBeTruthy();
  expect(screen.getByLabelText('Change −1 kg')).toBeTruthy();
  expect(screen.getByLabelText('Thighs: not recorded')).toBeTruthy();
  expect(screen.getByRole('button', { name: '28 November 2026, 4 measurements. Edit' })).toBeTruthy();
});

test('a history row opens the sheet in edit mode with its date', async () => {
  await render(<MeasurementsV2 />);
  await fireEvent.press(screen.getByRole('button', { name: '21 November 2026, 2 measurements. Edit' }));
  expect(screen.getByLabelText('Waist (cm)').props.value).toBe('78.5');
  expect(screen.getByText('Entry date cannot be changed.')).toBeTruthy();
});

test('typing 78,4 or 300 is an error and nothing is saved; a valid save shows the payoff', async () => {
  mockMutateAsync.mockResolvedValue(undefined);
  await render(<MeasurementsV2 />);
  await fireEvent.press(screen.getByTestId('measurement-add'));
  await fireEvent.changeText(screen.getByLabelText('Waist (cm)'), '78,4');
  await fireEvent.press(screen.getByTestId('measurement-save'));
  expect(screen.getByText('Enter a number in centimetres.')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Waist (cm)'), '300');
  await fireEvent.press(screen.getByTestId('measurement-save'));
  expect(screen.getByText('That looks off — expected 20–250 cm.')).toBeTruthy();
  expect(mockMutateAsync).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText('Waist (cm)'), '250');
  expect(screen.getByRole('button', { name: 'Increase Waist' })).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText('Waist (cm)'), '78.4');
  await fireEvent.press(screen.getByRole('button', { name: 'Decrease Waist' }));
  await fireEvent.press(screen.getByTestId('measurement-save'));
  await waitFor(() => expect(mockMutateAsync).toHaveBeenCalledWith(expect.objectContaining({ waist: 78.3, date: '2026-12-02' })));
  expect(await screen.findByText('Waist −0.1 cm since last time')).toBeTruthy();
});

test('loading, error and empty states', async () => {
  mockLoading = true; mockRows = undefined;
  const view = await render(<MeasurementsV2 />);
  expect(screen.getByTestId('progress-skeleton')).toBeTruthy();
  mockLoading = false; mockError = true;
  await view.rerender(<MeasurementsV2 />);
  await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
  expect(mockRefetch).toHaveBeenCalled();
  mockError = false; mockRows = [];
  await view.rerender(<MeasurementsV2 />);
  expect(screen.getByText('No measurements yet')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Add your first' })).toBeTruthy();
});

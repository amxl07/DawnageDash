import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { setupDestination } from '../setup-model';
import { SetupV2 } from './SetupV2';

let mockSetup: Record<string, any>;
const mockReplace = jest.fn();
jest.mock('../useSetupController', () => ({ useSetupController: () => mockSetup }));
jest.mock('@/features/program/v2/CheckInGuideSheetV2', () => ({ CheckInGuideSheetV2: () => null }));
jest.mock('@/features/pickers/v2/Pickers', () => {
  const { Text } = jest.requireActual('react-native');
  return { TimezonePickerV2: ({ visible }: { visible: boolean }) => (visible ? <Text>Timezone picker</Text> : null) };
});
jest.mock('expo-haptics', () => ({ notificationAsync: jest.fn(), NotificationFeedbackType: { Success: 'success' } }));
jest.mock('expo-router', () => ({ useRouter: () => ({ replace: mockReplace }) }));
jest.mock('expo-router/react-navigation', () => ({ useScrollToTop: () => {} }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('@/lib/offline-state', () => ({ useAppOffline: () => false, useInlineOfflineNotice: () => false }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));

const controller = (extra: Record<string, unknown> = {}, values: Record<string, unknown> = {}) => ({
  stage: 0, values: { primaryGoal: null, timezone: 'Asia/Kolkata', startPreference: null, ...values }, isSaving: false, error: null, loading: false, loadError: false,
  retry: jest.fn(), setGoal: jest.fn(), setTimezone: jest.fn(), setStartPreference: jest.fn(), back: jest.fn(), editGoal: jest.fn(), continue: jest.fn(async () => true), ...extra,
});
const continueButton = () => screen.getByTestId('setup-continue');
beforeEach(() => { mockSetup = controller(); mockReplace.mockReset(); });

test('step 1: Continue waits for a focus, with the hint', async () => {
  await render(<SetupV2 />);
  expect(screen.getByText('Step 1 of 3')).toBeTruthy();
  expect(continueButton().props.accessibilityState).toMatchObject({ disabled: true });
  expect(screen.getByText('Choose a focus to continue.')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('setup-goal-fat_loss'));
  expect(mockSetup.setGoal).toHaveBeenCalledWith('fat_loss');
});

test('step 3: the primary label follows the start choice', async () => {
  mockSetup = controller({ stage: 2 }, { primaryGoal: 'fat_loss' });
  const view = await render(<SetupV2 />);
  expect(screen.getByRole('button', { name: 'Choose how to begin' }).props.accessibilityState).toMatchObject({ disabled: true });
  mockSetup = controller({ stage: 2 }, { primaryGoal: 'fat_loss', startPreference: 'wait_for_coach' });
  await view.rerender(<SetupV2 />);
  expect(screen.getByRole('button', { name: 'Go to my Home' })).toBeTruthy();
});

test('step 3 says what starts the program: the first check-in, or the first workout with a coach', async () => {
  mockSetup = controller({ stage: 2 }, { primaryGoal: 'fat_loss' });
  await render(<SetupV2 />);
  expect(screen.getByText('Your program starts with your first check-in, or with your first workout once you have a coach.')).toBeTruthy();
  expect(screen.getByText('Explore your Home and learn how check-ins work. Your program starts with your first check-in, or your first workout with your coach.')).toBeTruthy();
  expect(screen.getByText('Your first submission starts Day 1 on the check-in date, even before your coach connects. Drafts do not start your program.')).toBeTruthy();
});

test('the final Continue saves, then routes through setupDestination', async () => {
  mockSetup = controller({ stage: 2 }, { primaryGoal: 'fat_loss', startPreference: 'start_now' });
  await render(<SetupV2 />);
  await fireEvent.press(screen.getByRole('button', { name: 'Start my first check-in' }));
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith(setupDestination('start_now')));
  expect(mockSetup.continue).toHaveBeenCalled();
});

test('the timezone row opens the picker', async () => {
  mockSetup = controller({ stage: 2 }, { primaryGoal: 'fat_loss' });
  await render(<SetupV2 />);
  expect(screen.queryByText('Timezone picker')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Change your timezone: Asia/Kolkata' }));
  expect(screen.getByText('Timezone picker')).toBeTruthy();
});

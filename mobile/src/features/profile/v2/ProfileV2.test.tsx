import { fireEvent, render, screen } from '@testing-library/react-native';

import { ProfileV2 } from './ProfileV2';

let mockP: Record<string, any>;
let mockProgress: { data?: { completed: number; total: number } };
jest.mock('../useProfileEditor', () => ({ useProfileEditor: () => mockP }));
jest.mock('@/features/assessment/useAssessmentProgress', () => ({ useAssessmentProgress: () => mockProgress }));
jest.mock('@/features/assessment/v2/AssessmentV2', () => {
  const { Text } = jest.requireActual('react-native');
  return { AssessmentV2: () => <Text>Assessment screen</Text> };
});
jest.mock('@/components/auth/CountryPicker', () => ({ CountryPicker: () => null }));
jest.mock('@/components/onboarding/TimezonePicker', () => ({ TimezonePicker: () => null }));
jest.mock('expo-router', () => ({ useLocalSearchParams: () => ({}), useRouter: () => ({ back: jest.fn() }) }));
jest.mock('expo-router/react-navigation', () => ({ useScrollToTop: () => {} }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('@/lib/offline-state', () => ({ useAppOffline: () => false, useInlineOfflineNotice: () => false }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
jest.mock('@gorhom/bottom-sheet', () => {
  const React = jest.requireActual('react');
  const { TextInput, View } = jest.requireActual('react-native');
  // Shows its content only between present() and dismiss(), as the real modal does.
  const Modal = React.forwardRef(function MockModal({ children }: any, ref: any) {
    const [open, setOpen] = React.useState(false);
    React.useImperativeHandle(ref, () => ({ present: () => setOpen(true), dismiss: () => setOpen(false) }));
    return open ? React.createElement(View, null, children) : null;
  });
  return { BottomSheetModal: Modal, BottomSheetBackdrop: View, BottomSheetScrollView: View, BottomSheetTextInput: TextInput, useBottomSheetTimingConfigs: (config: unknown) => config };
});

const form = { name: 'Asha Rao', phone: '+91 98765 43210', country: 'India', timezone: 'Asia/Kolkata', goal: 'Fat loss', injuries: '', allergies: 'Peanuts', workoutDays: '4', medicalCondition: 'None' };
const editor = (extra: Record<string, unknown> = {}) => ({
  profile: { package_start_date: '2026-11-02', package_duration: 3 }, email: 'asha@example.com', form, set: jest.fn(), save: jest.fn(async () => undefined),
  saving: false, saveError: null, dirty: false, recovery: null, pendingAssessmentSync: false, editable: true,
  requestExit: jest.fn((proceed: () => void) => proceed()), leave: jest.fn(), status: 'ready', retryLoad: jest.fn(), reload: jest.fn(), hasRecovery: () => false, signOutNow: jest.fn(),
  ...extra,
});
beforeEach(() => { mockP = editor(); mockProgress = { data: { completed: 4, total: 10 } }; });

test('groups, read-only email, program dates and blanks', async () => {
  await render(<ProfileV2 />);
  expect(screen.getByRole('button', { name: 'Full name, Asha Rao' })).toBeTruthy();
  expect(screen.getByLabelText('Email, asha@example.com. Can’t be changed here')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /^Email/ })).toBeNull();
  expect(screen.getByRole('button', { name: 'Injuries, Not set' })).toBeTruthy();
  expect(screen.getByText('2 Nov 2026')).toBeTruthy();
  expect(screen.getByText('2 Feb 2027')).toBeTruthy();
});

test('editing the full name saves through the pipeline and closes once confirmed', async () => {
  await render(<ProfileV2 />);
  await fireEvent.press(screen.getByRole('button', { name: 'Full name, Asha Rao' }));
  await fireEvent.changeText(screen.getByLabelText('Full name'), 'Asha R. Rao');
  await fireEvent.press(screen.getByTestId('profile-edit-save'));
  expect(mockP.set).toHaveBeenCalledWith('name', 'Asha R. Rao');
  expect(mockP.save).toHaveBeenCalled();
  expect(screen.queryByTestId('profile-edit-save')).toBeNull();
});

test('a save error stays in the sheet, and Save becomes Retry', async () => {
  const error = "Couldn't save. Your edits are not confirmed saved. Check your connection and try again.";
  await render(<ProfileV2 />);
  await fireEvent.press(screen.getByRole('button', { name: 'Phone, +91 98765 43210' }));
  mockP = editor({ saveError: error, dirty: true });
  await fireEvent.press(screen.getByTestId('profile-edit-save'));
  expect(screen.getByTestId('profile-edit-save')).toBeTruthy();
  expect(screen.getAllByText(error)).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
});

test('sign out asks first, after v1’s pending-save checks', async () => {
  await render(<ProfileV2 />);
  expect(screen.queryByText('Your saved drafts will stay on this device.')).toBeNull();
  await fireEvent.press(screen.getByTestId('profile-sign-out'));
  expect(mockP.requestExit).toHaveBeenCalled();
  expect(mockP.signOutNow).not.toHaveBeenCalled();
  expect(screen.getByText('Your saved drafts will stay on this device.')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('profile-sign-out-confirm'));
  expect(mockP.signOutNow).toHaveBeenCalled();
});

test('the assessment row shows valid progress and opens the assessment', async () => {
  await render(<ProfileV2 />);
  expect(screen.getByText('4 of 10 sections completed')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('profile-assessment'));
  expect(screen.getByText('Assessment screen')).toBeTruthy();
});

import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { SettingsV2 } from './SettingsV2';

const mockApply = jest.fn(async (..._args: unknown[]) => true);
const mockSetPreference = jest.fn();
let mockGranted = false;
let mockAsk = true;
jest.mock('expo-router', () => ({ useRouter: () => ({ back: jest.fn() }), useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, []) }));
jest.mock('expo-router/react-navigation', () => ({ useScrollToTop: () => {} }));
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '1.4.0' } } }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('@/lib/reminders', () => ({
  DEFAULT_SETTINGS: { dailyEnabled: false, dailyHour: 20, dailyMinute: 0, weeklyEnabled: false, weeklyWeekday: 1, weeklyHour: 18, weeklyMinute: 0 },
  loadSettings: async () => ({ dailyEnabled: true, dailyHour: 20, dailyMinute: 0, weeklyEnabled: false, weeklyWeekday: 1, weeklyHour: 18, weeklyMinute: 0 }),
  applyReminderSettings: (...args: unknown[]) => mockApply(...args),
  hasPermission: async () => mockGranted,
  requestPermission: async () => mockAsk,
  listScheduled: async () => [{ identifier: 'dawnage-daily', trigger: { hour: 20, minute: 0 } }],
  reconcile: async () => undefined,
  remindersAvailable: () => true,
  waitForReminderChanges: async () => undefined,
  reminderDelivery: (settings: { dailyEnabled: boolean; weeklyEnabled: boolean }) => ({ daily: settings.dailyEnabled ? 'scheduled' : 'off', weekly: settings.weeklyEnabled ? 'scheduled' : 'off' }),
}));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }), useThemePreference: () => ({ preference: 'system', setPreference: mockSetPreference }) }));
jest.mock('@/lib/offline-state', () => ({ useAppOffline: () => false, useInlineOfflineNotice: () => false }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
jest.mock('@gorhom/bottom-sheet', () => {
  const React = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const Modal = React.forwardRef(function MockModal({ children }: any, ref: any) { React.useImperativeHandle(ref, () => ({ present: () => {}, dismiss: () => {} })); return React.createElement(View, null, children); });
  return { BottomSheetModal: Modal, BottomSheetBackdrop: View, BottomSheetScrollView: View, useBottomSheetTimingConfigs: (config: unknown) => config };
});

beforeEach(() => { jest.clearAllMocks(); mockGranted = false; mockAsk = true; });

test('rows show the time and device status; Off when off; the version line', async () => {
  await render(<SettingsV2 />);
  expect(await screen.findByText('Scheduled on this device')).toBeTruthy();
  expect(screen.getByText('Off')).toBeTruthy();
  expect(screen.getByText('Not scheduled')).toBeTruthy();
  expect(screen.getByText('Dawnage 1.4.0')).toBeTruthy();
});

test('turning weekly on asks first; Turn on reminders enables only weekly', async () => {
  await render(<SettingsV2 />);
  await screen.findByText('Scheduled on this device');
  await fireEvent.press(screen.getByRole('switch', { name: 'Weekly check-in reminder' }));
  await fireEvent.press(screen.getByTestId('reminders-allow'));
  await waitFor(() => expect(mockApply).toHaveBeenCalledWith(expect.objectContaining({ weeklyEnabled: true, dailyEnabled: true })));
  expect(mockApply).toHaveBeenCalledTimes(1);
});

test('a denied permission keeps it off and offers Open Settings', async () => {
  mockAsk = false;
  await render(<SettingsV2 />);
  await screen.findByText('Scheduled on this device');
  await fireEvent.press(screen.getByRole('switch', { name: 'Weekly check-in reminder' }));
  await fireEvent.press(screen.getByTestId('reminders-allow'));
  expect(await screen.findByRole('button', { name: 'Open Settings' })).toBeTruthy();
  expect(mockApply).not.toHaveBeenCalled();
});

test('appearance sets the theme preference', async () => {
  await render(<SettingsV2 />);
  await fireEvent.press(screen.getByRole('button', { name: 'Dark' }));
  expect(mockSetPreference).toHaveBeenCalledWith('dark');
});

test('on web, Reminders says they come later and offers no switches or time links', async () => {
  const { Platform } = jest.requireActual<typeof import('react-native')>('react-native');
  const os = Platform.OS;
  Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
  try {
    await render(<SettingsV2 />);
    expect(await screen.findByText('Reminders come in a later update')).toBeTruthy();
    expect(screen.queryAllByRole('switch')).toHaveLength(0);
    expect(screen.queryByText('Change time')).toBeNull();
    expect(screen.queryByText('Times follow your device timezone.')).toBeNull();
    expect(screen.getByText('Appearance')).toBeTruthy();
  } finally {
    Object.defineProperty(Platform, 'OS', { value: os, configurable: true });
  }
});

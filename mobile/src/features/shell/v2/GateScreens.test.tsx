import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { AccessRecoveryV2, ClientOnlyV2, manageHealthAccess } from './GateScreens';

jest.mock('expo-router', () => ({ useRouter: () => ({ back: jest.fn(), replace: jest.fn(), canGoBack: () => true }) }));
jest.mock('expo-router/react-navigation', () => ({ useScrollToTop: () => {} }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('@/lib/offline-state', () => ({ useAppOffline: () => false, useInlineOfflineNotice: () => false }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));

test('access recovery retries, reports a failure, and signs out', async () => {
  const retry = jest.fn().mockRejectedValueOnce(new Error('offline'));
  const signOut = jest.fn(async () => undefined);
  await render(<AccessRecoveryV2 role retry={retry} signOut={signOut} />);
  expect(screen.getByText('Let’s reconnect your account')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('gate-retry'));
  expect(retry).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(screen.getByText('Still unavailable. Try again or sign in again.')).toBeTruthy());
  await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
  expect(signOut).toHaveBeenCalled();
});

test('client-only names the role and signs out', async () => {
  const signOut = jest.fn(async () => undefined);
  await render(<ClientOnlyV2 role="coach" signOut={signOut} />);
  expect(screen.getByText(/signed in as a coach/)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
  expect(signOut).toHaveBeenCalled();
});

test('health access names each platform’s manage path', () => {
  expect(manageHealthAccess('ios')).toContain('Apple Health');
  expect(manageHealthAccess('android')).toContain('Health Connect');
  expect(manageHealthAccess('web')).toContain('device’s health app');
});

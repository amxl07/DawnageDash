import { act, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { ThemeProvider } from '@/theme';
import { designPalettes } from '@/theme/colors';
import { ErrorState } from '@/components/ui/ErrorState';
import { Screen } from '@/components/ui/Screen';
import { OfflineNotice, setOfflineNoticeTop } from './OfflineNotice';

let mockNet: { isConnected: boolean | null; isInternetReachable: boolean | null };
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, useNetInfo: () => mockNet }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0 }) }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined },
}));

let mockSignedIn = true;
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ session: mockSignedIn ? { user: { id: 'u' } } : null }) }));
jest.mock('expo-router/react-navigation', () => ({ useScrollToTop: () => undefined }));
let mockShell = 'v1';
jest.mock('@/design/variant', () => ({ useDesign: () => mockShell }));
beforeEach(() => { mockShell = 'v1'; mockSignedIn = true; setOfflineNoticeTop(null); });

const MESSAGE = /You're offline\. Your workout saves on this phone and sends when you're back online\./;

it('asks the user to connect when the phone has no connection', async () => {
  mockNet = { isConnected: false, isInternetReachable: false };
  await render(<ThemeProvider><OfflineNotice /></ThemeProvider>);
  expect(screen.getByText(MESSAGE)).toBeTruthy();
});

it('asks the user to connect when Wi-Fi has no internet', async () => {
  mockNet = { isConnected: true, isInternetReachable: false };
  await render(<ThemeProvider><OfflineNotice /></ThemeProvider>);
  expect(screen.getByText(MESSAGE)).toBeTruthy();
});

it('stays hidden while online or while the connection is still unknown', async () => {
  mockNet = { isConnected: true, isInternetReachable: true };
  await render(<ThemeProvider><OfflineNotice /></ThemeProvider>);
  expect(screen.queryByText(MESSAGE)).toBeNull();
  mockNet = { isConnected: null, isInternetReachable: null };
  await render(<ThemeProvider><OfflineNotice /></ThemeProvider>);
  expect(screen.queryByText(MESSAGE)).toBeNull();
});

it('takes the v2 look in the v2 shell', async () => {
  mockShell = 'v2';
  mockNet = { isConnected: false, isInternetReachable: false };
  await render(<ThemeProvider><OfflineNotice /></ThemeProvider>);
  const pill = screen.getByTestId('offline-notice-pill');
  const { backgroundColor, minHeight } = StyleSheet.flatten(pill.props.style);
  expect([designPalettes.light.ink, designPalettes.dark.ink]).toContain(backgroundColor);
  expect(minHeight).toBe(36);
  expect(screen.getByText(MESSAGE)).toBeTruthy();
});

it('sits below the header only while the header is showing', async () => {
  mockShell = 'v2';
  mockNet = { isConnected: false, isInternetReachable: false };
  await render(<ThemeProvider><OfflineNotice /></ThemeProvider>);
  const top = () => StyleSheet.flatten(screen.getByTestId('offline-notice').props.style).top;
  expect(top()).toBe(8); // insets.top 0 + 8, no header
  await act(async () => setOfflineNoticeTop(119));
  expect(top()).toBe(119);
  await act(async () => setOfflineNoticeTop(null));
  expect(top()).toBe(8);
});

it('asks a signed-out person to connect so they can sign in', async () => {
  mockSignedIn = false;
  mockNet = { isConnected: false, isInternetReachable: false };
  await render(<ThemeProvider><OfflineNotice /></ThemeProvider>);
  expect(screen.getByText(/You're offline\. Connect to the internet to sign in\./)).toBeTruthy();
});

it('moves into a stack screen\'s own layout instead of floating over its controls', async () => {
  mockNet = { isConnected: false, isInternetReachable: false };
  await render(<ThemeProvider><OfflineNotice /><Screen archetype="editor"><ErrorState kind="local" title="Close button lives here" /></Screen></ThemeProvider>);
  expect(screen.getByTestId('inline-offline-notice')).toBeTruthy();
  expect(screen.queryByTestId('offline-notice')).toBeNull();
  expect(screen.getAllByText(MESSAGE)).toHaveLength(1);
});

it('keeps floating on a tab screen', async () => {
  mockNet = { isConnected: false, isInternetReachable: false };
  await render(<ThemeProvider><OfflineNotice /><Screen archetype="root"><ErrorState /></Screen></ThemeProvider>);
  expect(screen.queryByTestId('inline-offline-notice')).toBeNull();
  expect(screen.getAllByText(MESSAGE)).toHaveLength(1);
});

it('turns a server load error into a calm "Connect to see your history" with Retry while offline', async () => {
  const retry = jest.fn();
  mockNet = { isConnected: false, isInternetReachable: false };
  await render(<ThemeProvider><OfflineNotice /><ErrorState title="That didn't load" onRetry={retry} /><ErrorState kind="local" title="Your record needs recovery" message="Start a local record for this day." /></ThemeProvider>);
  expect(screen.getByText('Connect to see your history')).toBeTruthy();
  expect(screen.queryByText("That didn't load")).toBeNull();
  expect(screen.getByText('Your record needs recovery')).toBeTruthy();
  expect(screen.getByText('Start a local record for this day.')).toBeTruthy();
  mockNet = { isConnected: true, isInternetReachable: true };
  await render(<ThemeProvider><OfflineNotice /><ErrorState title="That didn't load" onRetry={retry} /></ThemeProvider>);
  expect(screen.getByText("That didn't load")).toBeTruthy();
});

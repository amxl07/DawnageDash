import { act, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { ThemeProvider } from '@/theme';
import { designPalettes } from '@/theme/colors';
import { OfflineNotice, setOfflineNoticeTop } from './OfflineNotice';

let mockNet: { isConnected: boolean | null; isInternetReachable: boolean | null };
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, useNetInfo: () => mockNet }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0 }) }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined },
}));

let mockShell = 'v1';
jest.mock('@/design/variant', () => ({ useDesign: () => mockShell }));
beforeEach(() => { mockShell = 'v1'; setOfflineNoticeTop(null); });

const MESSAGE = /You're offline\. Connect to the internet/;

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

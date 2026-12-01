import { render, screen } from '@testing-library/react-native';

import { ThemeProvider } from '@/theme';
import { OfflineNotice } from './OfflineNotice';

let mockNet: { isConnected: boolean | null; isInternetReachable: boolean | null };
jest.mock('@react-native-community/netinfo', () => ({ __esModule: true, useNetInfo: () => mockNet }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0 }) }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined },
}));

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

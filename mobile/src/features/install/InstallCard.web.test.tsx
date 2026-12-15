import { fireEvent, render, screen } from '@testing-library/react-native';

import { ThemeProvider } from '@/theme';
import { InstallCard } from './InstallCard.web';
import { INSTALL_DISMISSED_KEY, IOS_INSTALL_COPY } from './install-state';

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined },
}));

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
let store: Map<string, string>;
let standalone = false;

beforeEach(() => {
  store = new Map();
  standalone = false;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) } });
  Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => IPHONE });
  Object.defineProperty(navigator, 'standalone', { configurable: true, get: () => standalone });
  Object.assign(globalThis, { matchMedia: () => ({ matches: false }) });
  Object.assign(window, { matchMedia: () => ({ matches: false }) });
});

const mount = () => render(<ThemeProvider><InstallCard /></ThemeProvider>);

test('iPhone Safari sees the exact Add to Home Screen copy, and dismissing it remembers', async () => {
  await mount();
  expect(screen.getByText(IOS_INSTALL_COPY)).toBeTruthy();
  await fireEvent.press(screen.getByTestId('install-card-dismiss'));
  expect(screen.queryByTestId('install-card')).toBeNull();
  expect(store.get(INSTALL_DISMISSED_KEY)).toBe('1');
  await mount();
  expect(screen.queryByTestId('install-card')).toBeNull();
});

test('the Home Screen copy (standalone) shows nothing', async () => {
  standalone = true;
  await mount();
  expect(screen.queryByTestId('install-card')).toBeNull();
});

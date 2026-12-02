import { fireEvent, render, screen } from '@testing-library/react-native';

import { AuthV2, ResetPasswordV2 } from './AuthV2';

let mockA: Record<string, any>;
let mockR: Record<string, any>;
let mockParams: Record<string, string> = {};
const mockReplace = jest.fn();
jest.mock('../useAccountEntry', () => ({ useAccountEntry: () => mockA }));
jest.mock('../useResetPassword', () => ({ useResetPassword: () => mockR }));
jest.mock('expo-router', () => ({ useLocalSearchParams: () => mockParams, useRouter: () => ({ replace: mockReplace, back: jest.fn() }) }));
jest.mock('expo-router/react-navigation', () => ({ useScrollToTop: () => {} }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('@/lib/offline-state', () => ({ useAppOffline: () => false, useInlineOfflineNotice: () => false }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));

const entry = (extra: Record<string, unknown> = {}) => ({
  mode: 'signIn', sent: null, loading: false, formError: null, fieldErrors: {}, email: '', password: '', fullName: '', resendLoading: false, resendMessage: null, secondsRemaining: 0,
  emailRef: { current: null }, passwordRef: { current: null }, nameRef: { current: null },
  switchMode: jest.fn(), updateEmail: jest.fn(), updateFullName: jest.fn(), updatePassword: jest.fn(),
  signIn: jest.fn(), signUp: jest.fn(), forgot: jest.fn(), resend: jest.fn(), ...extra,
});
beforeEach(() => { mockA = entry(); mockParams = {}; mockReplace.mockReset(); });

test('sign in shows v1’s field errors and submits', async () => {
  mockA = entry({ fieldErrors: { email: 'Enter a valid email address.' } });
  await render(<AuthV2 />);
  expect(screen.getByText('Welcome back.')).toBeTruthy();
  expect(screen.getByText('Enter a valid email address.')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('auth-submit'));
  expect(mockA.signIn).toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'New to Dawnage? Create an account' }));
  expect(mockA.switchMode).toHaveBeenCalledWith('signUp');
});

test('create checks the confirmation before v1’s sign-up', async () => {
  mockA = entry({ mode: 'signUp', password: 'secret1' });
  await render(<AuthV2 />);
  await fireEvent.changeText(screen.getByLabelText('Confirm password'), 'secret2');
  await fireEvent.press(screen.getByTestId('auth-submit'));
  expect(screen.getByText('Passwords do not match.')).toBeTruthy();
  expect(mockA.signUp).not.toHaveBeenCalled();
  await fireEvent.changeText(screen.getByLabelText('Confirm password'), 'secret1');
  await fireEvent.press(screen.getByTestId('auth-submit'));
  expect(mockA.signUp).toHaveBeenCalled();
});

test('one eye toggle reveals both password fields', async () => {
  mockA = entry({ mode: 'signUp' });
  await render(<AuthV2 />);
  const secure = () => [screen.getByLabelText('Password'), screen.getByLabelText('Confirm password')].map((input) => input.props.secureTextEntry);
  expect(secure()).toEqual([true, true]);
  await fireEvent.press(screen.getAllByRole('button', { name: 'Show password' })[0]);
  expect(secure()).toEqual([false, false]);
});

test('verify shows the email and v1’s resend cooldown', async () => {
  mockA = entry({ sent: { kind: 'verification', email: 'asha@example.com' }, secondsRemaining: 42 });
  await render(<AuthV2 />);
  expect(screen.getByText('asha@example.com')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Resend in 42s' }).props.accessibilityState).toMatchObject({ disabled: true });
  expect(screen.queryByText(/I’ve verified/)).toBeNull();
});

test('after a password update, sign in shows the notice', async () => {
  mockParams = { updated: '1' };
  await render(<AuthV2 />);
  expect(screen.getByText('Your password has been updated.')).toBeTruthy();
});

test('a completed reset returns to sign in with the notice flag', async () => {
  mockR = { password: '', setPassword: jest.fn(), confirmPassword: '', setConfirmPassword: jest.fn(), errors: {}, loading: false, complete: true, linkError: null, ready: true,
    passwordRef: { current: null }, confirmRef: { current: null }, reset: jest.fn(), signOut: jest.fn(async () => undefined) };
  await render(<ResetPasswordV2 />);
  expect(mockReplace).toHaveBeenCalledWith({ pathname: '/(auth)/login', params: { updated: '1' } });
});

import { act, fireEvent, render, renderHook } from '@testing-library/react-native';
import type { Session } from '@supabase/supabase-js';
import { Pressable } from 'react-native';
import AuthLayout from '../../app/(auth)/_layout';
import { AuthProvider, useAuth } from './AuthContext';

const mockStorageRead = jest.fn();
const mockGetSession = jest.fn();
const mockGetUser = jest.fn();
const mockClear = jest.fn();
const mockStopRefresh = jest.fn();
const mockUnsubscribe = jest.fn();
const mockSignOut = jest.fn();
const mockReadStoredSession = jest.fn();
let mockAuthEvent: (event: string, session: Session | null) => void;
jest.mock('expo-router', () => {
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Redirect: ({ href }: { href: string }) => <Text>Redirect: {href}</Text>,
    Stack: () => <Text>Account routes</Text>,
  };
});
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: (...args: unknown[]) => mockStorageRead(...args),
  setItem: jest.fn(async () => undefined), removeItem: jest.fn(async () => undefined),
}));
jest.mock('@/lib/env', () => ({ isConfigured: true }));
const mockAuthRedirect: { current: { type: string | null; error: string | null } | null } = { current: null };
jest.mock('@/lib/auth-redirect', () => ({ get initialAuthRedirect() { return mockAuthRedirect.current; } }));
jest.mock('@/lib/supabase', () => ({
  clearCorruptAuthData: () => mockClear(),
  isInvalidRefreshTokenError: () => false,
  isOfflineAuthError: (error: { name?: string } | null) => error?.name === 'AuthRetryableFetchError',
  readStoredSession: () => mockReadStoredSession(),
  setSignedInHint: () => undefined,
  startAuthAutoRefresh: () => mockStopRefresh,
  supabase: { auth: {
    getSession: () => mockGetSession(), getUser: () => mockGetUser(),
    signOut: () => mockSignOut(),
    onAuthStateChange: (callback: typeof mockAuthEvent) => {
      mockAuthEvent = callback;
      return { data: { subscription: { unsubscribe: mockUnsubscribe } } };
    },
  } },
}));

function session(id: string, role?: string): Session {
  return { user: { id, user_metadata: role ? { role } : {} } } as Session;
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}
beforeEach(() => {
  jest.clearAllMocks();
  mockAuthRedirect.current = null;
  mockStorageRead.mockResolvedValue(null);
  mockSignOut.mockResolvedValue(undefined);
  mockGetSession.mockResolvedValue({ data: { session: session('a', 'client') }, error: null });
  mockReadStoredSession.mockResolvedValue(null);
});

describe('a web page opened from an email link', () => {
  it('a reset-password link opens the reset screen, never the app', async () => {
    mockAuthRedirect.current = { type: 'recovery', error: null };
    const { result } = await renderHook(useAuth, { wrapper: AuthProvider });
    await act(async () => { await Promise.resolve(); });
    expect(result.current.user?.id).toBe('a');
    expect(result.current.passwordRecoveryPending).toBe(true);
  });

  it('a verify-email link signs in as usual', async () => {
    mockAuthRedirect.current = { type: 'signup', error: null };
    const { result } = await renderHook(useAuth, { wrapper: AuthProvider });
    await act(async () => { await Promise.resolve(); });
    expect(result.current.passwordRecoveryPending).toBe(false);
  });
});

describe('a cold start without signal', () => {
  it('keeps the session stored on the phone, so training works offline', async () => {
    mockGetSession.mockResolvedValue({ data: { session: null }, error: { name: 'AuthRetryableFetchError', status: 0 } });
    mockReadStoredSession.mockResolvedValue(session('a', 'client'));
    const { result } = await renderHook(useAuth, { wrapper: AuthProvider });
    await act(async () => { await Promise.resolve(); });
    expect(result.current.user?.id).toBe('a');
    expect(result.current.role).toBe('client');
  });

  it('still shows sign-in when the session was refused rather than unreachable', async () => {
    mockGetSession.mockResolvedValue({ data: { session: null }, error: { name: 'AuthApiError', status: 400 } });
    mockReadStoredSession.mockResolvedValue(session('a', 'client'));
    const { result } = await renderHook(useAuth, { wrapper: AuthProvider });
    await act(async () => { await Promise.resolve(); });
    expect(result.current.user).toBeNull();
  });
});

it('closes the authenticated route immediately while recovery sign-out is pending', async () => {
  const remote = deferred<void>();
  mockSignOut.mockReturnValue(remote.promise);
  const { result } = await renderHook(useAuth, { wrapper: AuthProvider });
  await act(() => { mockAuthEvent('PASSWORD_RECOVERY', session('a', 'client')); });
  let pending!: Promise<void>;
  await act(() => { pending = result.current.signOut(); });
  expect(result.current.passwordRecoveryPending).toBe(false);
  expect(result.current.session).toBeNull();
  await act(() => { mockAuthEvent('TOKEN_REFRESHED', session('a', 'client')); });
  expect(result.current.session).toBeNull();
  await act(async () => { remote.resolve(); await pending; });
});

it('never renders an app redirect while the recovery route signs out', async () => {
  const remote = deferred<void>();
  mockSignOut.mockReturnValue(remote.promise);
  function RecoveryAction() {
    const { signOut } = useAuth();
    return <Pressable accessibilityRole="button" accessibilityLabel="Finish recovery" onPress={() => { void signOut(); }} />;
  }
  const view = await render(<AuthProvider><AuthLayout /><RecoveryAction /></AuthProvider>);
  expect(view.getByText('Redirect: /(app)/(tabs)')).toBeTruthy();
  await act(() => { mockAuthEvent('PASSWORD_RECOVERY', session('a', 'client')); });
  expect(view.getByText('Account routes')).toBeTruthy();
  await fireEvent.press(view.getByLabelText('Finish recovery'));
  expect(view.queryByText('Redirect: /(app)/(tabs)')).toBeNull();
  expect(view.getByText('Account routes')).toBeTruthy();
  await act(() => { mockAuthEvent('TOKEN_REFRESHED', session('a', 'client')); });
  expect(view.queryByText('Redirect: /(app)/(tabs)')).toBeNull();
  await act(async () => { remote.resolve(); await remote.promise; });
  expect(view.queryByText('Redirect: /(app)/(tabs)')).toBeNull();
});

it('holds the route gate until persisted password recovery is hydrated', async () => {
  const recovery = deferred<string | null>();
  mockStorageRead.mockReturnValue(recovery.promise);
  const { result } = await renderHook(useAuth, { wrapper: AuthProvider });
  await act(() => { mockAuthEvent('INITIAL_SESSION', session('a', 'client')); });
  expect(result.current.loading).toBe(true);
  await act(async () => { recovery.resolve('1'); await recovery.promise; });
  expect(result.current.loading).toBe(false);
  expect(result.current.passwordRecoveryPending).toBe(true);
});

it('keeps a newer sign-out event when a stale boot session resolves', async () => {
  const boot = deferred<{ data: { session: Session }; error: null }>();
  mockGetSession.mockReturnValue(boot.promise);
  const { result } = await renderHook(useAuth, { wrapper: AuthProvider });
  await act(() => { mockAuthEvent('SIGNED_OUT', null); });
  await act(async () => { boot.resolve({ data: { session: session('old', 'client') }, error: null }); await boot.promise; });
  expect(result.current.user).toBeNull();
  expect(result.current.loading).toBe(false);
});

it('does not invent a client role for an unknown account', async () => {
  mockGetSession.mockResolvedValue({ data: { session: session('a') }, error: null });
  const { result } = await renderHook(useAuth, { wrapper: AuthProvider });
  await act(async () => { await Promise.resolve(); });
  expect(result.current.role).toBeNull();
});

it('does not replace a switched account with an older role retry response', async () => {
  const retry = deferred<{ data: { user: Session['user'] }; error: null }>();
  mockGetUser.mockReturnValue(retry.promise);
  const { result } = await renderHook(useAuth, { wrapper: AuthProvider });
  await act(async () => { await Promise.resolve(); });
  let pending!: Promise<void>;
  await act(() => { pending = result.current.retryRole(); });
  await act(() => { mockAuthEvent('SIGNED_IN', session('b', 'coach')); });
  await act(async () => { retry.resolve({ data: { user: session('a', 'client').user }, error: null }); await pending; });
  expect(result.current.user?.id).toBe('b');
  expect(result.current.role).toBe('coach');
});

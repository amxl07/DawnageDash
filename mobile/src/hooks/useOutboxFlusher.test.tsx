import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppState } from 'react-native';
import { act, create } from 'react-test-renderer';

import { useOutboxFlusher } from './useOutboxFlusher';

const mockCheckIns = jest.fn(async (_userId: string) => 0);
const mockWorkouts = jest.fn(async (_userId: string) => 0);
let mockNetListener: ((state: { isConnected: boolean }) => void) | null = null;
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));
jest.mock('@/features/checkin/checkInOutbox', () => ({ flushCheckInOutbox: (id: string) => mockCheckIns(id) }));
jest.mock('@/lib/outbox', () => ({ flushOutbox: (id: string) => mockWorkouts(id) }));
let mockAuthListener: ((event: string) => void) | undefined;
jest.mock('@/lib/supabase', () => ({ supabase: { auth: { onAuthStateChange: (listener: (event: string) => void) => { mockAuthListener = listener; return { data: { subscription: { unsubscribe: () => undefined } } }; } } } }));
jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: { addEventListener: (listener: typeof mockNetListener) => { mockNetListener = listener; return () => { mockNetListener = null; }; } },
}));

function mount(enabled: boolean) {
  function Harness() { useOutboxFlusher(enabled); return null; }
  let renderer!: ReturnType<typeof create>;
  act(() => { renderer = create(<QueryClientProvider client={new QueryClient()}><Harness /></QueryClientProvider>); });
  return renderer;
}

beforeEach(() => { mockCheckIns.mockClear(); mockWorkouts.mockClear(); });

it('flushes both queues on entry, on reconnect and on return to foreground', () => {
  let appListener: ((state: string) => void) | undefined;
  const spy = jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    appListener = listener as (state: string) => void;
    return { remove: () => undefined } as ReturnType<typeof AppState.addEventListener>;
  });
  const renderer = mount(true);
  expect(mockCheckIns).toHaveBeenCalledTimes(1);
  expect(mockWorkouts).toHaveBeenCalledWith('user-1');

  act(() => { mockNetListener?.({ isConnected: false }); });
  expect(mockCheckIns).toHaveBeenCalledTimes(1);
  act(() => { mockNetListener?.({ isConnected: true }); });
  act(() => { appListener?.('active'); });
  expect(mockCheckIns).toHaveBeenCalledTimes(3);
  expect(mockWorkouts).toHaveBeenCalledTimes(3);

  act(() => renderer.unmount());
  expect(mockNetListener).toBeNull();
  spy.mockRestore();
});

it('does nothing until the user is in the app', () => {
  const renderer = mount(false);
  expect(mockCheckIns).not.toHaveBeenCalled();
  expect(mockWorkouts).not.toHaveBeenCalled();
  act(() => renderer.unmount());
});

it('when the sign-in renews after an offline start, sends what waited and reloads failed reads', async () => {
  const app = jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: () => undefined }) as ReturnType<typeof AppState.addEventListener>);
  const client = new QueryClient();
  const refetch = jest.spyOn(client, 'refetchQueries').mockResolvedValue(undefined);
  function Harness() { useOutboxFlusher(true); return null; }
  let renderer!: ReturnType<typeof create>;
  act(() => { renderer = create(<QueryClientProvider client={client}><Harness /></QueryClientProvider>); });
  mockCheckIns.mockClear(); mockWorkouts.mockClear();
  act(() => { mockAuthListener?.('SIGNED_IN'); });
  expect(mockWorkouts).not.toHaveBeenCalled();
  act(() => { mockAuthListener?.('TOKEN_REFRESHED'); });
  expect(mockCheckIns).toHaveBeenCalledWith('user-1');
  expect(mockWorkouts).toHaveBeenCalledWith('user-1');
  expect(refetch).toHaveBeenCalledWith(expect.objectContaining({ type: 'active' }));
  act(() => renderer.unmount());
  app.mockRestore();
});

it.each([
  ['a delivered workout reads the profile again', 1, [['workoutLogs'], ['userProfile', 'user-1']]],
  ['a queued workout does not', 0, []],
])('%s', async (_name, sent, expected) => {
  const app = jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: () => undefined }) as ReturnType<typeof AppState.addEventListener>);
  mockWorkouts.mockResolvedValueOnce(sent);
  const client = new QueryClient();
  const invalidate = jest.spyOn(client, 'invalidateQueries').mockResolvedValue(undefined);
  function Harness() { useOutboxFlusher(true); return null; }
  let renderer!: ReturnType<typeof create>;
  await act(async () => { renderer = create(<QueryClientProvider client={client}><Harness /></QueryClientProvider>); });
  // The check-ins that wait are read again on every visit; they are not what this is about.
  expect(invalidate.mock.calls.map(([filter]) => filter?.queryKey).filter((key) => key?.[0] !== 'homeLocalRecords')).toEqual(expected);
  act(() => renderer.unmount());
  app.mockRestore();
});

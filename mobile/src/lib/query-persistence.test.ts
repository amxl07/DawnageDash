import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, create } from 'react-test-renderer';
import { createElement } from 'react';

import { clientInfo } from './app-version';
import { createQueryClient, persistOptions, shouldPersistQuery, usePersistedCacheReset } from './query-persistence';

const mockStore = new Map<string, string>();
const mockRemoveItem = jest.fn(async (key: string) => { mockStore.delete(key); });
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: async (key: string) => mockStore.get(key) ?? null,
    setItem: async (key: string, value: string) => { mockStore.set(key, value); },
    removeItem: (key: string) => mockRemoveItem(key),
  },
}));
beforeEach(() => { mockStore.clear(); mockRemoveItem.mockClear(); });

const query = (queryKey: unknown[], status = 'success', data: unknown = [{ id: 'row' }]) => ({ queryKey, state: { status, data } });

it('persists only allowlisted queries that hold data', () => {
  expect(shouldPersistQuery(query(['workoutLogs', 'u1']))).toBe(true);
  expect(shouldPersistQuery(query(['signedProgressPhoto', 'p']))).toBe(false);
  expect(shouldPersistQuery({ queryKey: ['userProfile', 'u1'], state: { status: 'error' } })).toBe(false); // failed, never had data
});

it('keeps data that failed to refresh offline, so the next offline start still shows it', () => {
  // An offline refetch fails: the query keeps its data but its status becomes 'error'.
  expect(shouldPersistQuery(query(['workoutLogs', 'u1'], 'error'))).toBe(true);
});

it('keeps cached data in memory as long as the persisted cache lives', () => {
  // The default 5-minute gcTime would drop unviewed screens from the persisted cache.
  const defaults = createQueryClient().getDefaultOptions().queries;
  expect(defaults).toMatchObject({ gcTime: persistOptions.maxAge, retry: 1, staleTime: 30_000 });
});

it('buster and maxAge discard old caches', () => {
  expect(persistOptions.buster).toBe(clientInfo);
  expect(persistOptions.maxAge).toBe(7 * 24 * 60 * 60 * 1000);
});

it('clears the persisted cache when the signed-in user changes', async () => {
  const client = new QueryClient();
  const clear = jest.spyOn(client, 'clear');
  function Probe({ userId }: { userId: string | null }) {
    usePersistedCacheReset(userId);
    return null;
  }
  const Harness = ({ userId }: { userId: string | null }) =>
    createElement(QueryClientProvider, { client }, createElement(Probe, { userId }));
  let renderer!: ReturnType<typeof create>;
  await act(async () => { renderer = create(createElement(Harness, { userId: 'u1' })); });
  await act(async () => { renderer.update(createElement(Harness, { userId: 'u1' })); });
  expect(clear).not.toHaveBeenCalled();
  await act(async () => { renderer.update(createElement(Harness, { userId: 'u2' })); });
  expect(clear).toHaveBeenCalledTimes(1);
  expect(mockRemoveItem).toHaveBeenCalledWith('dawnage-query-cache-v1');
  await act(async () => { renderer.update(createElement(Harness, { userId: null })); });
  expect(clear).toHaveBeenCalledTimes(2);
  act(() => renderer.unmount());
});

it('clears a cache another account left behind when the app starts signed in as someone else', async () => {
  mockStore.set('dawnage-query-cache-owner', 'u1');
  const client = new QueryClient();
  const clear = jest.spyOn(client, 'clear');
  function Probe() { usePersistedCacheReset('u2'); return null; }
  let renderer!: ReturnType<typeof create>;
  await act(async () => { renderer = create(createElement(QueryClientProvider, { client }, createElement(Probe))); });
  expect(clear).toHaveBeenCalledTimes(1);
  expect(mockRemoveItem).toHaveBeenCalledWith('dawnage-query-cache-v1');
  expect(mockStore.get('dawnage-query-cache-owner')).toBe('u2');
  act(() => renderer.unmount());
});

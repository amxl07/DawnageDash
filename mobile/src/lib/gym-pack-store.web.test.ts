import { QueryClient } from '@tanstack/react-query';
import { persistQueryClientSave } from '@tanstack/react-query-persist-client';

import { createPackPersister, deletePack, PACK_MAX_BYTES, setPackOwner, shouldDehydratePackQuery } from './gym-pack';
import { packStore, PACK_STORAGE_KEY } from './gym-pack-store.web';

jest.mock('@react-native-community/netinfo', () => ({ fetch: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })) }));
jest.mock('./app-version', () => ({ clientInfo: 'dawnage-mobile/1.0.0+0 web' }));
// gym-pack.ts imports the native store by default; these tests hand it the web store explicitly.
jest.mock('./gym-pack-store', () => ({ packStore: { read: async () => null, write: () => undefined, remove: () => undefined } }));

class MemoryStorage {
  items = new Map<string, string>();
  quota = Infinity;
  getItem(key: string) { return this.items.get(key) ?? null; }
  setItem(key: string, value: string) {
    if (value.length > this.quota) throw new DOMException('QuotaExceededError', 'QuotaExceededError');
    this.items.set(key, value);
  }
  removeItem(key: string) { this.items.delete(key); }
}

let storage: MemoryStorage;
beforeEach(() => {
  jest.useFakeTimers();
  storage = new MemoryStorage();
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
  setPackOwner('user-1');
});
afterEach(() => {
  jest.useRealTimers();
  setPackOwner(null);
});

async function save(data: unknown, key: readonly unknown[] = ['userProfile', 'user-1']) {
  const client = new QueryClient();
  client.setQueryData(key, data);
  await persistQueryClientSave({ queryClient: client, persister: createPackPersister(packStore), dehydrateOptions: { shouldDehydrateQuery: shouldDehydratePackQuery } });
  jest.advanceTimersByTime(1000);
}

test('a pack written on web reads back from its localStorage key', async () => {
  await save({ id: 'user-1', full_name: 'Sam' });
  expect([...storage.items.keys()]).toEqual([PACK_STORAGE_KEY]);
  const restored = await createPackPersister(packStore).restoreClient();
  expect(restored?.clientState.queries[0].state.data).toEqual({ id: 'user-1', full_name: 'Sam' });
});

test('sign-out removes the pack key and nothing else', async () => {
  storage.setItem('dawnage-outbox', '[]');
  await save({ id: 'user-1' });
  deletePack(packStore);
  expect([...storage.items.keys()]).toEqual(['dawnage-outbox']);
});

test('a full quota or blocked storage never throws and leaves no pack behind', async () => {
  storage.quota = 10;
  await expect(save({ id: 'user-1', full_name: 'Sam' })).resolves.toBeUndefined();
  expect(storage.getItem(PACK_STORAGE_KEY)).toBeNull();
  Object.defineProperty(globalThis, 'localStorage', { get() { throw new Error('SecurityError'); }, configurable: true });
  expect(() => packStore.remove()).not.toThrow();
  await expect(packStore.read()).resolves.toBeNull();
  expect(() => packStore.write('{}')).toThrow();
});

test('the 256 KB cap applies before anything reaches localStorage', async () => {
  await save({ id: 'user-1', full_name: 'Sam' });
  expect(storage.getItem(PACK_STORAGE_KEY)).not.toBeNull();
  // training_note is an allowlisted profile field and can't be trimmed, so the whole pack goes.
  await save({ id: 'user-1', training_note: 'x'.repeat(PACK_MAX_BYTES) });
  expect(storage.getItem(PACK_STORAGE_KEY)).toBeNull();
});

test('a corrupt pack is removed on restore', async () => {
  storage.setItem(PACK_STORAGE_KEY, '{not json');
  await expect(createPackPersister(packStore).restoreClient()).resolves.toBeUndefined();
  expect(storage.getItem(PACK_STORAGE_KEY)).toBeNull();
});

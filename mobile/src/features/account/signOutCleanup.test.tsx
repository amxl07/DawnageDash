import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, create } from 'react-test-renderer';

import { useSignOutCleanup } from './signOutCleanup';

const mockStore = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    multiRemove: async (keys: string[]) => { keys.forEach((key) => mockStore.delete(key)); },
  },
}));
const mockCancelAll = jest.fn(async () => undefined);
jest.mock('@/lib/reminders', () => ({ cancelAll: () => mockCancelAll() }));
const mockDeletePack = jest.fn();
const mockSetPackOwner = jest.fn();
jest.mock('@/lib/gym-pack', () => ({ deletePack: () => mockDeletePack(), setPackOwner: (id: string | null) => mockSetPackOwner(id) }));
const mockClearExports = jest.fn();
jest.mock('@/features/account/exportMyData', () => ({ clearExportFiles: () => mockClearExports() }));
const mockClearPhotoTemp = jest.fn(async () => undefined);
jest.mock('@/lib/photoTempFiles', () => ({ clearPhotoTempFiles: () => mockClearPhotoTemp() }));

function mount(client: QueryClient, userId: string | null) {
  function Harness({ id }: { id: string | null }) { useSignOutCleanup(id); return null; }
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<QueryClientProvider client={client}><Harness id={userId} /></QueryClientProvider>); });
  return (next: string | null) => act(() => { tree.update(<QueryClientProvider client={client}><Harness id={next} /></QueryClientProvider>); });
}

beforeEach(() => { mockStore.clear(); mockCancelAll.mockClear(); mockClearPhotoTemp.mockClear(); mockDeletePack.mockClear(); mockSetPackOwner.mockClear(); });

it('deletes the gym-ready pack on sign-out and keeps it owned by the signed-in account', async () => {
  const client = new QueryClient();
  const update = mount(client, 'a');
  expect(mockSetPackOwner).toHaveBeenLastCalledWith('a');
  expect(mockDeletePack).not.toHaveBeenCalled();
  await update(null);
  expect(mockSetPackOwner).toHaveBeenLastCalledWith(null);
  expect(mockDeletePack).toHaveBeenCalled();
  expect(mockClearExports).toHaveBeenCalled();
});

it('on sign-out, forgets the account in memory and removes its settings, reminders and photo temp files', async () => {
  for (const key of ['rest-timer:a', 'workout-rest-preference:a', 'plans-last-seen:a', 'assessment-section:a', 'reminder-settings', 'check-in-draft:a:2026-12-01', 'checkin-outbox', 'theme-preference']) mockStore.set(key, 'x');
  const client = new QueryClient();
  client.setQueryData(['userProfile', 'a'], { name: 'A' });
  const update = mount(client, 'a');
  await update(null);
  expect(client.getQueryData(['userProfile', 'a'])).toBeUndefined();
  expect([...mockStore.keys()].sort()).toEqual(['check-in-draft:a:2026-12-01', 'checkin-outbox', 'theme-preference']); // unsent work and device settings stay
  expect(mockCancelAll).toHaveBeenCalledTimes(1);
  expect(mockClearPhotoTemp).toHaveBeenCalledTimes(1);
});

it('does nothing on a cold start or while the same account stays signed in', async () => {
  const client = new QueryClient();
  client.setQueryData(['userProfile', 'a'], { name: 'A' });
  const update = mount(client, null);
  await update('a');
  await update('a');
  expect(client.getQueryData(['userProfile', 'a'])).toEqual({ name: 'A' });
  expect(mockCancelAll).not.toHaveBeenCalled();
});

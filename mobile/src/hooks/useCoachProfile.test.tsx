import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { persistQueryClientRestore, persistQueryClientSave } from '@tanstack/react-query-persist-client';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { CERTIFICATES, COACH_ID, FULL_PROFILE, media, profileRow } from '@/features/coach/coachFixture';
import { createPackPersister, PACK_MAX_AGE_MS, setPackOwner, shouldDehydratePackQuery } from '@/lib/gym-pack';
import { createQueryClient } from '@/lib/query-client';
import { coachView } from '../../../shared/coach-profile';
import { useCoachProfile } from './useCoachProfile';

type Row = Record<string, unknown>;
const OTHER = '00000000-0000-4000-8000-000000000003';
let mockCoach: Row | null;
let mockTables: Record<string, Row[]>;
let mockBroken: Set<string>;
let mockOffline: boolean;
let mockReads: { table: string; columns: string; coach: unknown }[];
const mockSign = jest.fn();

jest.mock('expo-file-system', () => {
  const files = new Map<string, string>();
  class File {
    uri: string;
    constructor(dir: { uri: string }, name: string) { this.uri = `${dir.uri}/${name}`; }
    get exists() { return files.has(this.uri); }
    create() { files.set(this.uri, ''); }
    write(text: string) { files.set(this.uri, text); }
    async text() { return files.get(this.uri) ?? ''; }
    delete() { files.delete(this.uri); }
  }
  return { File, Paths: { cache: { uri: 'file:///Caches' } }, mockFiles: files };
});
const { mockFiles } = jest.requireMock('expo-file-system') as { mockFiles: Map<string, string> };
jest.mock('@react-native-community/netinfo', () => ({
  fetch: async () => ({ isConnected: !mockOffline, isInternetReachable: !mockOffline }), addEventListener: () => () => undefined,
}));
jest.mock('@/lib/app-version', () => ({ clientInfo: 'dawnage-mobile/1.0.0+7 ios' }));
jest.mock('@/lib/env', () => ({ supabaseUrl: 'https://fixture.supabase.co' }));
jest.mock('@/lib/photos', () => ({ thumbnailPath: (path: string) => path }));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: '00000000-0000-4000-8000-000000000001' } }) }));
jest.mock('@/lib/supabase', () => {
  const failed = { data: null, error: { message: 'TypeError: Network request failed' } };
  return {
    supabase: {
      rpc: async () => (mockOffline ? failed : { data: mockCoach ? [mockCoach] : [], error: null }),
      from: (table: string) => ({
        select: (columns: string) => ({
          eq: async (column: string, value: unknown) => {
            mockReads.push({ table, columns, coach: value });
            if (mockOffline || mockBroken.has(table)) return failed;
            return { data: mockTables[table].filter((row) => row[column] === value), error: null };
          },
        }),
      }),
      storage: { from: (bucket: string) => ({ createSignedUrls: (paths: string[], seconds: number) => mockSign(bucket, paths, seconds) }) },
    },
  };
});

const USER = '00000000-0000-4000-8000-000000000001';
const BUSTER = 'dawnage-mobile/1.0.0+7 ios';
const signed = (path: string) => `https://fixture.supabase.co/storage/v1/object/sign/coach_media/${path}?token=t`;
const today = '2026-12-28';
let client: QueryClient;
const seen: string[] = [];
const open = () => renderHook(() => { const shown = useCoachProfile(); seen.push(JSON.stringify(shown)); return shown; }, { wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
const newClient = () => { const made = createQueryClient(); made.setDefaultOptions({ queries: { ...made.getDefaultOptions().queries, retry: false } }); return made; };

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'nextTick', 'queueMicrotask'] });
  jest.setSystemTime(new Date(2026, 11, 28, 9, 0));
  mockFiles.clear();
  mockCoach = { id: COACH_ID, full_name: 'Riya Menon', avatar_url: null };
  mockTables = { coach_profiles: [{ ...FULL_PROFILE }], coach_certificates: CERTIFICATES.map((one) => ({ ...one })) };
  mockBroken = new Set();
  mockOffline = false;
  mockReads = [];
  seen.length = 0;
  mockSign.mockReset().mockImplementation(async (_bucket: string, paths: string[]) => ({ data: paths.map((path) => ({ path, signedUrl: signed(path), error: null })), error: null }));
  onlineManager.setOnline(true);
  client = newClient();
});
afterEach(async () => { await cleanup(); client.clear(); jest.useRealTimers(); onlineManager.setOnline(true); });

/** Kept on the phone, and the app started again without a signal. */
async function restartOffline() {
  setPackOwner(USER);
  const persister = createPackPersister();
  await persistQueryClientSave({ queryClient: client, persister, buster: BUSTER, dehydrateOptions: { shouldDehydrateQuery: shouldDehydratePackQuery } });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1100)); });
  await cleanup();
  client.clear();
  mockOffline = true;
  mockSign.mockImplementation(async () => ({ data: null, error: { message: 'TypeError: Network request failed' } }));
  client = newClient();
  await persistQueryClientRestore({ queryClient: client, persister, maxAge: PACK_MAX_AGE_MS, buster: BUSTER });
}
const kept = () => [...mockFiles.values()].join('');

test('no coach: nothing, and nothing is asked for', async () => {
  mockCoach = null;
  const { result } = await open();
  await waitFor(() => expect(client.isFetching()).toBe(0));
  expect(result.current).toEqual({ view: null, small: null });
  expect(mockReads).toEqual([]);
});

test('a coach without a profile: the name alone', async () => {
  mockTables = { coach_profiles: [], coach_certificates: [] };
  const { result } = await open();
  await waitFor(() => expect(mockReads).toHaveLength(2));
  await waitFor(() => expect(client.isFetching()).toBe(0));
  expect(result.current).toEqual({ view: { name: 'Riya Menon', small: null, opens: false, parts: [{ kind: 'top', name: 'Riya Menon', title: null, photo: null }] }, small: null });
  expect(mockSign).not.toHaveBeenCalled();
});

test('a full profile: every part, and the small photo with an address for an hour', async () => {
  const { result } = await open();
  await waitFor(() => expect(result.current.small).not.toBeNull());
  expect(result.current.view).toEqual(coachView('Riya Menon', FULL_PROFILE, CERTIFICATES, today));
  expect(result.current.small).toEqual({ url: signed(media('small')), cacheKey: media('small') });
  expect(mockSign).toHaveBeenCalledWith('coach_media', [media('small')], 3600);
  expect(mockReads.map(({ table, coach }) => [table, coach])).toEqual([['coach_profiles', COACH_ID], ['coach_certificates', COACH_ID]]);
  // Who saved or checked it is nobody's business here.
  expect(mockReads.map(({ columns }) => columns).join()).not.toMatch(/\*|_by|_at(?<!checked_at)/);
});

test('numbers that arrive as text, and lists that are null', async () => {
  mockTables.coach_profiles = [{ ...FULL_PROFILE, face_x: '0.500', face_y: '0.360', coaching_since: '2020', clients_coached: '140', reply_hours: '4', revision: '3', specialties: null, approach: null, achievements: null, languages: null }];
  mockTables.coach_certificates = [{ ...CERTIFICATES[0], year: '2019' }];
  const { result } = await open();
  await waitFor(() => expect(result.current.view?.opens).toBe(true));
  expect(result.current.view).toEqual(coachView('Riya Menon', { ...FULL_PROFILE, specialties: [], approach: [], achievements: [], languages: [] }, [CERTIFICATES[0]], today));
});

test.each(['coach_profiles', 'coach_certificates'])('a failed read of %s: the name alone', async (table) => {
  mockBroken.add(table);
  const { result } = await open();
  await waitFor(() => expect(client.getQueryState(['coach-profile', USER, COACH_ID])?.status).toBe('error'));
  expect(result.current).toEqual({ view: { name: 'Riya Menon', small: null, opens: false, parts: [expect.objectContaining({ kind: 'top', photo: null })] }, small: null });
});

test('unknown fields: what this version doesn’t know is left out, and so is what has another form', async () => {
  mockTables.coach_profiles = [{
    ...profileRow({ title: 'Strength coach', reply_hours: 7 }), video: 'x', availability: { from: 7 }, with_dawnage_since: 'soon', languages: ['English', { code: 'hi' }],
    achievements: [{ year: 2024, text: 'Champion', medal: 'gold' }, { medal: 'silver' }, 'first'],
  }];
  mockTables.coach_certificates = [{ ...CERTIFICATES[1], level: 2 }, { id: 'x', coach_id: COACH_ID, name: null }];
  const { result } = await open();
  await waitFor(() => expect(result.current.view?.opens).toBe(true));
  expect(result.current.view).toEqual(coachView('Riya Menon', profileRow({ title: 'Strength coach', languages: ['English'], achievements: [{ year: 2024, text: 'Champion' }] }), [CERTIFICATES[1]], today));
  expect(JSON.stringify(client.getQueryData(['coach-profile', USER, COACH_ID]))).not.toMatch(/"(video|medal|level)"/);
});

test('another coach: the new key has nothing of the old one, and neither has what the phone keeps', async () => {
  const { result } = await open();
  await waitFor(() => expect(result.current.small).not.toBeNull());
  mockCoach = { id: OTHER, full_name: 'Dev Nair', avatar_url: null };
  seen.length = 0;
  await act(async () => { await client.invalidateQueries({ queryKey: ['coach'] }); });
  await waitFor(() => expect(mockReads.at(-1)?.coach).toBe(OTHER));
  await waitFor(() => expect(client.isFetching()).toBe(0));
  expect(result.current).toEqual({ view: expect.objectContaining({ name: 'Dev Nair', opens: false }), small: null });
  // Every time it was drawn, from the first with the new name on.
  const theirs = seen.slice(seen.findIndex((one) => one.includes('Dev Nair')));
  expect(theirs.length).toBeGreaterThan(0);
  for (const one of theirs) expect(one).not.toMatch(/Riya|Strength|small-/);

  await restartOffline();
  expect(kept()).toContain('Dev Nair');
  expect(kept()).not.toMatch(/Riya|Strength/);
});

test('without a signal the words are there, and no address of a picture was kept', async () => {
  const first = await open();
  await waitFor(() => expect(first.result.current.small).not.toBeNull());
  await restartOffline();
  expect(kept()).toContain('Strength & nutrition coach');
  expect(kept()).not.toMatch(/token=|https?:/);
  const { result } = await open();
  await waitFor(() => expect(result.current.view?.opens).toBe(true));
  expect(result.current.view).toEqual(coachView('Riya Menon', FULL_PROFILE, CERTIFICATES, today));
  expect(result.current.small).toBeNull();
});

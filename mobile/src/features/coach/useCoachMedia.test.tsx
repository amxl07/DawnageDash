import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { isPackQuery } from '@/lib/gym-pack';
import { COACH_ID, media } from './coachFixture';
import { useCoachMedia } from './useCoachMedia';

const mockSign = jest.fn();
jest.mock('@/lib/env', () => ({ supabaseUrl: 'https://fixture.supabase.co' }));
jest.mock('@/lib/photos', () => ({ thumbnailPath: (path: string) => path }));
jest.mock('@/lib/app-version', () => ({ clientInfo: 'x' }));
jest.mock('@/lib/gym-pack-store', () => ({ packStore: {} }));
jest.mock('@react-native-community/netinfo', () => ({}));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'client-1' } }) }));
jest.mock('@/lib/supabase', () => ({ supabase: { storage: { from: (bucket: string) => ({ createSignedUrls: (paths: string[], seconds: number) => mockSign(bucket, paths, seconds) }) } } }));

const signed = (path: string, host = 'https://fixture.supabase.co') => `${host}/storage/v1/object/sign/coach_media/${path}?token=t`;
const answer = (over: (path: string) => object = () => ({})) => async (_bucket: string, paths: string[]) => ({ error: null, data: paths.map((path) => ({ path, signedUrl: signed(path), error: null, ...over(path) })) });
const PHOTO = media('photo');
const SCAN = media('certificate');
let client: QueryClient;
const open = (paths: (string | null)[], coachId?: string) => renderHook((props: { paths: (string | null)[]; coachId: string | undefined }) => useCoachMedia(props.coachId, props.paths), {
  initialProps: { paths, coachId }, wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
});

beforeEach(() => { client = new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: 'always' } } }); mockSign.mockReset().mockImplementation(answer()); });
afterEach(async () => { await cleanup(); client.clear(); jest.useRealTimers(); onlineManager.setOnline(true); });

test('all in one request, for an hour, and remembered by their place', async () => {
  const { result } = await open([PHOTO, null, SCAN, PHOTO], COACH_ID);
  await waitFor(() => expect(result.current[PHOTO]).toBeDefined());
  expect(result.current).toEqual({ [PHOTO]: { url: signed(PHOTO), cacheKey: PHOTO }, [SCAN]: { url: signed(SCAN), cacheKey: SCAN } });
  expect(mockSign.mock.calls).toEqual([['coach_media', [SCAN, PHOTO], 3600]]);
});

test('nothing to ask for: no request', async () => {
  expect((await open([null], COACH_ID)).result.current).toEqual({});
  expect((await open([PHOTO])).result.current).toEqual({});
  expect(mockSign).not.toHaveBeenCalled();
});

test('a path that isn’t this coach’s is never asked for', async () => {
  const theirs = media('photo', 1, '00000000-0000-4000-8000-000000000003');
  const { result } = await open([theirs, `${COACH_ID}/../secret.jpg`, 'https://elsewhere.example/a.jpg', PHOTO], COACH_ID);
  await waitFor(() => expect(result.current[PHOTO]).toBeDefined());
  expect(mockSign.mock.calls[0][1]).toEqual([PHOTO]);
  expect(Object.values(result.current).filter(Boolean)).toHaveLength(1);
  expect(result.current[theirs]).toBeNull();
});

test('on its way it isn’t there; one that can’t be had is null, and so is an address of somebody else', async () => {
  const elsewhere = media('certificate', 2);
  mockSign.mockImplementation(answer((path) => (path === SCAN ? { signedUrl: null, error: 'Either the object does not exist or you do not have access to it' } : path === elsewhere ? { signedUrl: signed(path, 'https://evil.example') } : {})));
  let arrive!: () => void;
  const held = new Promise<void>((resolve) => { arrive = resolve; });
  const now = mockSign.getMockImplementation()!;
  mockSign.mockImplementation(async (...args) => { await held; return now(...args); });
  const { result } = await open([PHOTO, SCAN, elsewhere], COACH_ID);
  expect(result.current).toEqual({});
  await act(async () => { arrive(); await held; });
  await waitFor(() => expect(result.current).toEqual({ [PHOTO]: { url: signed(PHOTO), cacheKey: PHOTO }, [SCAN]: null, [elsewhere]: null }));
});

test('when nobody answers, none can be had', async () => {
  mockSign.mockResolvedValue({ data: null, error: { message: 'TypeError: Network request failed' } });
  const { result } = await open([PHOTO], COACH_ID);
  await waitFor(() => expect(result.current).toEqual({ [PHOTO]: null }));
});

test('without a connection none can be had, and nothing is waited for', async () => {
  client = new QueryClient();
  onlineManager.setOnline(false);
  const { result } = await open([PHOTO], COACH_ID);
  expect(result.current).toEqual({ [PHOTO]: null });
  expect(mockSign).not.toHaveBeenCalled();
});

test('renewed before the hour is over, and the address that worked stays until then', async () => {
  jest.useFakeTimers();
  const { result } = await open([PHOTO], COACH_ID);
  await act(async () => { await jest.advanceTimersByTimeAsync(10); });
  expect(mockSign).toHaveBeenCalledTimes(1);
  mockSign.mockResolvedValue({ data: null, error: { message: 'TypeError: Network request failed' } });
  await act(async () => { await jest.advanceTimersByTimeAsync(56 * 60_000); });
  expect(mockSign).toHaveBeenCalledTimes(2);
  expect(result.current[PHOTO]).toEqual({ url: signed(PHOTO), cacheKey: PHOTO });
});

test('addresses are never written to the phone', async () => {
  await open([PHOTO], COACH_ID);
  await waitFor(() => expect(client.isFetching()).toBe(0));
  expect(client.getQueryCache().getAll().map((query) => query.queryKey).filter(isPackQuery)).toEqual([]);
});

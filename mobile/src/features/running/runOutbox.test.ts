/* eslint-disable @typescript-eslint/no-require-imports */
import type { RunLog } from '../../../../shared/running-plan';
import type { RunInput, RunSaid } from './persistRun';
import { CLIENT, log, logId, PLAN, runId } from './runningFixture';

const mockStore = new Map<string, string>();
const mockPersist = jest.fn<Promise<RunLog>, [RunSaid]>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async (key: string) => mockStore.get(key) ?? null,
  setItem: async (key: string, value: string) => { mockStore.set(key, value); },
}));
jest.mock('./persistRun', () => ({ ...jest.requireActual('./persistRun'), persistRun: (said: RunSaid) => mockPersist(said) }));
const mockRefresh = jest.fn<Promise<{ error: unknown }>, []>();
jest.mock('@/lib/supabase', () => ({ supabase: { auth: { refreshSession: () => mockRefresh() } } }));

const input = (change: Partial<RunInput> = {}): RunInput => {
  const { created_at: _created, updated_at: _updated, ...run } = log(3, 2);
  return { ...run, ...change };
};
const row = (run: RunInput): RunLog => ({ ...run, created_at: '2026-12-17T10:00:00+00:00', updated_at: '2026-12-17T10:00:00+00:00' });
const NO_SIGNAL = new TypeError('Network request failed');
/** The app closed and opened again: only the phone's storage is left. */
const opened = () => { jest.resetModules(); return require('./runOutbox') as typeof import('./runOutbox'); };

beforeEach(() => { mockStore.clear(); mockRefresh.mockReset().mockResolvedValue({ error: null }); mockPersist.mockReset().mockImplementation(async ({ run }) => row(run)); });

it('offline, closed, opened again: the run is still there, and is sent once', async () => {
  mockPersist.mockRejectedValueOnce(NO_SIGNAL);
  await expect(opened().saveRun(CLIENT, input())).resolves.toEqual({ status: 'offline', value: null });

  const later = opened();
  await expect(later.readRunOutbox(CLIENT)).resolves.toEqual([
    expect.objectContaining({ id: `${CLIENT}:${PLAN}:${runId(3, 2)}`, userId: CLIENT, run: input(), failure: expect.objectContaining({ retryable: true }) }),
  ]);
  await expect(later.flushRunOutbox(CLIENT)).resolves.toBe(1);
  expect(mockPersist).toHaveBeenLastCalledWith(expect.objectContaining({ run: input(), saidAt: expect.any(Number) }));
  await expect(later.readRunOutbox(CLIENT)).resolves.toEqual([]);
  await expect(later.flushRunOutbox(CLIENT)).resolves.toBe(0);
  expect(mockPersist).toHaveBeenCalledTimes(2);
});

it('is on the phone before anything is sent', async () => {
  const outbox = opened();
  let kept: string | undefined;
  mockPersist.mockImplementationOnce(async ({ run }) => { kept = mockStore.get('run-outbox'); return row(run); });
  await expect(outbox.saveRun(CLIENT, input())).resolves.toEqual({ status: 'synced', value: row(input()) });
  expect(JSON.parse(kept!)).toEqual([expect.objectContaining({ run: input() })]);
});

it('a run that is edited while it waits is one run, and keeps its id', async () => {
  const outbox = opened();
  mockPersist.mockRejectedValue(NO_SIGNAL);
  await outbox.saveRun(CLIENT, input());
  await outbox.saveRun(CLIENT, input({ id: '55555555-5555-4555-8555-555555555555', distance_km: 5 }));
  await outbox.saveRun(CLIENT, input({ id: logId(3, 1), run_id: runId(3, 1) }));
  const waiting = await outbox.readRunOutbox(CLIENT);
  expect(waiting.map((item) => item.run)).toEqual([input({ distance_km: 5 }), input({ id: logId(3, 1), run_id: runId(3, 1) })]);
});

it('refused for good: it stays with its failure, isn’t sent by itself again, and saving it again sends it', async () => {
  const outbox = opened();
  mockPersist.mockRejectedValueOnce({ error: { code: '23514', message: 'private text' }, status: 400 });
  const failure = { kind: 'validation', retryable: false, code: '23514' };
  await expect(outbox.saveRun(CLIENT, input())).resolves.toEqual({ status: 'blocked', value: null, failure });
  await expect(outbox.readRunOutbox(CLIENT)).resolves.toEqual([expect.objectContaining({ run: input(), failure })]);
  await expect(outbox.flushRunOutbox(CLIENT)).resolves.toBe(0);
  expect(mockPersist).toHaveBeenCalledTimes(1);
  await expect(outbox.saveRun(CLIENT, input())).resolves.toMatchObject({ status: 'synced' });
});

it('keeps each account’s runs apart', async () => {
  const outbox = opened();
  mockPersist.mockRejectedValue(NO_SIGNAL);
  await outbox.saveRun(CLIENT, input());
  await expect(outbox.readRunOutbox('someone-else')).resolves.toEqual([]);
  await expect(outbox.flushRunOutbox('someone-else')).resolves.toBe(0);
});

it('tells at once when a run is on the phone, and again how its sending ended', async () => {
  const outbox = opened();
  const events: unknown[] = [];
  const stop = outbox.subscribeRunDelivery((event) => events.push(event));
  await outbox.saveRun(CLIENT, input());
  mockPersist.mockRejectedValueOnce(NO_SIGNAL);
  await outbox.saveRun(CLIENT, input({ distance_km: 5 }));
  expect(events).toEqual([
    { status: 'queued', userId: CLIENT, run: input() },
    { status: 'synced', userId: CLIENT, run: input(), log: row(input()) },
    { status: 'queued', userId: CLIENT, run: input({ distance_km: 5 }) },
    { status: 'queued', userId: CLIENT, run: input({ distance_km: 5 }) },
  ]);
  stop();
  await outbox.flushRunOutbox(CLIENT);
  expect(events).toHaveLength(4);
});

it('says when the client said it, and what they had seen; pressing “Try again” is not saying it anew', async () => {
  const outbox = opened();
  const clock = jest.spyOn(Date, 'now').mockReturnValue(1_000);
  mockPersist.mockRejectedValueOnce({ error: { code: '42501', message: 'private text' }, status: 403 });
  await outbox.saveRun(CLIENT, input(), 'version 1');
  clock.mockReturnValue(9_000);
  await outbox.saveRun(CLIENT, input(), 'version 2');
  expect(mockPersist).toHaveBeenLastCalledWith({ run: input(), saidAt: 1_000, seen: 'version 1' });
  mockPersist.mockRejectedValueOnce(NO_SIGNAL);
  await outbox.saveRun(CLIENT, input(), 'version 2');
  clock.mockReturnValue(12_000);
  await outbox.saveRun(CLIENT, input({ distance_km: 5 }), 'version 2');
  expect(mockPersist).toHaveBeenLastCalledWith({ run: input({ distance_km: 5 }), saidAt: 12_000, seen: 'version 2' });
  clock.mockRestore();
});

it('refused because the sign-in had run out: it is sent by itself after signing in again', async () => {
  const outbox = opened();
  mockRefresh.mockResolvedValueOnce({ error: { name: 'AuthApiError', message: 'Invalid Refresh Token', status: 400 } });
  mockPersist.mockRejectedValueOnce({ error: { code: 'PGRST301', message: 'JWT expired' }, status: 401 });
  await expect(outbox.saveRun(CLIENT, input())).resolves.toMatchObject({ status: 'blocked', failure: { kind: 'auth' } });
  await expect(outbox.flushRunOutbox(CLIENT)).resolves.toBe(1);
  await expect(outbox.readRunOutbox(CLIENT)).resolves.toEqual([]);
});

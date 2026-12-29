/* eslint-disable @typescript-eslint/no-require-imports */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import type { RunInput } from './persistRun';
import { saveRun } from './runOutbox';
import { CLIENT, log, logId, plan, PLAN, runId } from './runningFixture';
import { afterRunDelivery, useRunning } from './useRunning';

type Row = Record<string, unknown>;
let mockTables: Record<string, Row[]>;
let mockBroken: Set<string>;
/** Holds the answers back until it is resolved. */
let mockHold: Promise<void> | null = null;
let mockAsked: { table: string; column: string; value: unknown; range: [number, number] }[];
const mockPersist = jest.fn<Promise<string>, [RunInput]>();

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: '11111111-1111-4111-8111-111111111111' } }) }));
jest.mock('./persistRun', () => ({ ...jest.requireActual('./persistRun'), persistRun: (run: RunInput) => mockPersist(run) }));
jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { refreshSession: async () => ({ error: null }) },
    from: (table: string) => {
      const asked = { table, column: '', value: undefined as unknown, range: [0, 999] as [number, number] };
      const builder = {
        select: () => builder,
        eq: (column: string, value: unknown) => { asked.column = column; asked.value = value; return builder; },
        order: () => builder,
        range: (from: number, to: number) => { asked.range = [from, to]; return builder; },
        then: (done: (value: unknown) => unknown) => {
          mockAsked.push(asked);
          const rows = (mockTables[table] ?? []).filter((row) => row[asked.column] === asked.value).slice(asked.range[0], asked.range[1] + 1);
          return Promise.resolve(mockHold).then(() => mockBroken.has(table) ? { data: null, error: { message: 'TypeError: Network request failed' } } : { data: rows, error: null }).then(done);
        },
      };
      return builder;
    },
  },
}));

const EARLIER = '66666666-6666-4666-8666-666666666666';
const reply = (id: string, body: string) => ({ run_log_id: id, client_id: CLIENT, body });
const input = (week: number, place: number, change: Partial<RunInput> = {}): RunInput => {
  const { created_at: _created, updated_at: _updated, ...run } = log(week, place);
  return { ...run, ...change };
};

let client: QueryClient;
const open = () => renderHook(useRunning, { wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });

beforeEach(async () => {
  await require('@react-native-async-storage/async-storage').clear();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: 'always' } } });
  mockBroken = new Set();
  mockHold = null;
  mockAsked = [];
  mockPersist.mockReset().mockImplementation(async (run) => run.id);
  mockTables = {
    running_plans: [plan() as unknown as Row],
    run_logs: [log(1, 1), log(1, 2)] as unknown as Row[],
    run_replies: [reply(logId(1, 1), 'Good and steady.')],
  };
});

afterEach(() => { client.clear(); });

it('reads the plan, its runs and the replies of this client', async () => {
  // Held until the first look: on a slow machine the plan is read before it.
  let answer!: () => void;
  mockHold = new Promise((resolve) => { answer = resolve; });
  const { result } = await open();
  expect(result.current).toMatchObject({ state: 'loading', plan: null, logs: [] });
  await act(async () => { answer(); });
  await waitFor(() => expect(result.current.state).toBe('ready'));
  expect(result.current.plan).toEqual(plan());
  expect(result.current.logs).toEqual([{ ...log(1, 1), delivery: 'synced' }, { ...log(1, 2), delivery: 'synced' }]);
  expect(result.current.replies).toEqual(new Map([[logId(1, 1), 'Good and steady.']]));
  expect(mockAsked.map(({ table, column, value }) => [table, column, value]).sort()).toEqual([
    ['run_logs', 'user_id', CLIENT], ['run_replies', 'client_id', CLIENT], ['running_plans', 'user_id', CLIENT],
  ]);
});

it('without a running plan the state is "none", and nothing more is asked for', async () => {
  mockTables = {};
  const { result } = await open();
  await waitFor(() => expect(result.current.state).toBe('none'));
  expect(mockAsked.map((asked) => asked.table)).toEqual(['running_plans']);
});

it.each(['running_plans', 'run_logs', 'run_replies'])('a failed read of %s isn’t "none": it says so, and can be tried again', async (table) => {
  mockBroken.add(table);
  const { result } = await open();
  await waitFor(() => expect(result.current.state).toBe('error'));
  mockBroken.clear();
  await act(async () => { result.current.refresh(); });
  await waitFor(() => expect(result.current.state).toBe('ready'));
});

it('a refresh that fails keeps what was read', async () => {
  const { result } = await open();
  await waitFor(() => expect(result.current.state).toBe('ready'));
  mockBroken = new Set(['running_plans', 'run_logs', 'run_replies']);
  await act(async () => { result.current.refresh(); });
  await waitFor(() => expect(client.getQueryState(['running', CLIENT, 'logs'])?.status).toBe('error'));
  expect(result.current).toMatchObject({ state: 'ready', logs: [{ id: logId(1, 1) }, { id: logId(1, 2) }] });
});

it('a refresh joins a read that is already under way, as when the pack’s data is being read again', async () => {
  client.setQueryData(['running', CLIENT, 'plans'], [plan()], { updatedAt: 1 });
  let answer!: () => void;
  mockHold = new Promise((resolve) => { answer = resolve; });
  const { result } = await open();
  await act(async () => { result.current.refresh(); });
  await act(async () => { answer(); });
  mockHold = null;
  await waitFor(() => expect(result.current.state).toBe('ready'));
  expect(mockAsked.filter((asked) => asked.table === 'running_plans')).toHaveLength(1);
});

it('takes the active plan, and the others as earlier ones, the newest first', async () => {
  const older = plan({ id: EARLIER, status: 'ended', ended_on: '2026-08-02', created_at: '2026-06-01T09:00:00Z' });
  const oldest = plan({ id: '77777777-7777-4777-8777-777777777777', status: 'ended', ended_on: '2026-05-31', created_at: '2026-03-01T09:00:00Z' });
  mockTables.running_plans = [oldest, plan(), older] as unknown as Row[];
  const { result } = await open();
  await waitFor(() => expect(result.current.state).toBe('ready'));
  expect(result.current.plan?.id).toBe(PLAN);
  expect(result.current.earlier.map((each) => each.id)).toEqual([older.id, oldest.id]);
});

it('without an active plan it takes the newest', async () => {
  mockTables.running_plans = [plan({ id: EARLIER, status: 'ended', ended_on: '2026-08-02', created_at: '2026-06-01T09:00:00Z' }), plan({ status: 'ended', ended_on: '2026-12-20' })] as unknown as Row[];
  const { result } = await open();
  await waitFor(() => expect(result.current.plan?.id).toBe(PLAN));
  expect(result.current.earlier.map((each) => each.id)).toEqual([EARLIER]);
});

it('counts with numbers, also when the database sends them as text', async () => {
  mockTables.run_logs = [{ ...log(1, 1), distance_km: '4.10', duration_seconds: '1630', average_heart_rate: '138', effort: '4', week_number: '1' }, { ...log(1, 2), average_heart_rate: null }];
  const { result } = await open();
  await waitFor(() => expect(result.current.logs).toEqual([{ ...log(1, 1), delivery: 'synced' }, { ...log(1, 2, { average_heart_rate: null }), delivery: 'synced' }]));
});

it('reads every row, a thousand at a time', async () => {
  mockTables.run_logs = Array.from({ length: 1001 }, (_, i) => ({ ...log(1, 1), id: `log-${i}`, run_id: `run-${i}` }));
  const { result } = await open();
  await waitFor(() => expect(result.current.logs).toHaveLength(1001));
  expect(mockAsked.filter((asked) => asked.table === 'run_logs').map((asked) => asked.range)).toEqual([[0, 999], [1000, 1999]]);
});

describe('runs that wait on the phone', () => {
  it('lie over what was read: a new run is there, and an edited one keeps its id and its reply', async () => {
    mockPersist.mockRejectedValue(new TypeError('Network request failed'));
    await saveRun(CLIENT, input(1, 1, { id: '55555555-5555-4555-8555-555555555555', distance_km: 4.4, notes: 'Windy' }));
    await saveRun(CLIENT, input(2, 1));
    const { result } = await open();
    await waitFor(() => expect(result.current.state).toBe('ready'));
    expect(result.current.logs).toEqual([
      { ...log(1, 1, { distance_km: 4.4, notes: 'Windy' }), delivery: 'queued' },
      { ...log(1, 2), delivery: 'synced' },
      { ...input(2, 1), created_at: expect.any(String), updated_at: expect.any(String), delivery: 'queued' },
    ]);
    expect(result.current.replies.get(result.current.logs[0].id)).toBe('Good and steady.');
  });

  it('say when the server refused one', async () => {
    mockPersist.mockRejectedValue({ error: { code: '23514' }, status: 400 });
    await saveRun(CLIENT, input(2, 1));
    const { result } = await open();
    await waitFor(() => expect(result.current.logs.find((each) => each.run_id === runId(2, 1))?.delivery).toBe('blocked'));
  });
});

describe('after a delivery', () => {
  it('a sent run stays logged, also when the runs can’t be read again just then', async () => {
    const { result } = await open();
    await waitFor(() => expect(result.current.state).toBe('ready'));
    mockBroken.add('run_logs');
    await act(async () => { afterRunDelivery(client, { status: 'synced', userId: CLIENT, run: input(2, 1), log: log(2, 1) }); });
    await waitFor(() => expect(client.getQueryState(['running', CLIENT, 'logs'])?.status).toBe('error'));
    await waitFor(() => expect(result.current.logs.at(-1)).toMatchObject({ id: logId(2, 1), run_id: runId(2, 1), distance_km: 4.1, delivery: 'synced' }));
  });

  it('a sent change is put on the run that is there', async () => {
    const { result } = await open();
    await waitFor(() => expect(result.current.state).toBe('ready'));
    mockBroken.add('run_logs');
    await act(async () => { afterRunDelivery(client, { status: 'synced', userId: CLIENT, run: input(1, 1, { id: 'another', distance_km: 5 }), log: log(1, 1, { distance_km: 5 }) }); });
    await waitFor(() => expect(result.current.logs[0]).toMatchObject({ id: logId(1, 1), distance_km: 5, created_at: log(1, 1).created_at }));
    expect(result.current.logs).toHaveLength(2);
  });

  it('reads the runs again, and the profile, as a first run can start the program', () => {
    const invalidate = jest.spyOn(client, 'invalidateQueries').mockResolvedValue(undefined);
    afterRunDelivery(client, { status: 'synced', userId: CLIENT, run: input(1, 1), log: log(1, 1) });
    expect(invalidate.mock.calls.map(([filter]) => filter?.queryKey)).toEqual([['running', CLIENT], ['userProfile', CLIENT]]);
  });

  it.each(['queued', 'blocked'] as const)('when it was %s, only what waits is read again', (status) => {
    const invalidate = jest.spyOn(client, 'invalidateQueries').mockResolvedValue(undefined);
    afterRunDelivery(client, { status, userId: CLIENT, run: input(1, 1) });
    expect(invalidate.mock.calls.map(([filter]) => filter?.queryKey)).toEqual([['running', CLIENT, 'waiting']]);
  });

  it('doesn’t call one run "all runs" when they were never read', () => {
    afterRunDelivery(client, { status: 'synced', userId: CLIENT, run: input(1, 1), log: log(1, 1) });
    expect(client.getQueryData(['running', CLIENT, 'logs'])).toBeUndefined();
  });
});

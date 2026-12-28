import type { RunLog } from '../../../../shared/running-plan';
import { persistRun, type RunInput } from './persistRun';
import { log, logId, PLAN, plannedRun, runId } from './runningFixture';

type Call = { method: 'insert' | 'update'; body: Record<string, unknown>; filters: Record<string, unknown> };
/** The table run_logs as the database keeps it: an id once, and a planned run once. */
let mockRows: RunLog[];
let mockCalls: Call[];
let mockFail: { error: Record<string, unknown>; status: number } | null;

jest.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      if (table !== 'run_logs') throw new Error(`Unexpected table ${table}`);
      const call: Call = { method: 'insert', body: {}, filters: {} };
      const answer = () => {
        mockCalls.push(call);
        if (mockFail) return { data: null, ...mockFail };
        if (call.method === 'insert') {
          const row = call.body as unknown as RunLog;
          if (mockRows.some((there) => there.id === row.id || (there.plan_id === row.plan_id && there.run_id === row.run_id))) {
            return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint' }, status: 409 };
          }
          mockRows.push({ ...row });
          return { data: { id: row.id }, error: null, status: 201 };
        }
        const found = mockRows.find((row) => Object.entries(call.filters).every(([column, value]) => row[column as keyof RunLog] === value));
        if (found) Object.assign(found, call.body);
        return { data: found ? { id: found.id } : null, error: null, status: 200 };
      };
      const builder = {
        insert: (body: Record<string, unknown>) => { call.method = 'insert'; call.body = body; return builder; },
        update: (body: Record<string, unknown>) => { call.method = 'update'; call.body = body; return builder; },
        eq: (column: string, value: unknown) => { call.filters[column] = value; return builder; },
        select: () => builder,
        maybeSingle: async () => answer(),
      };
      return builder;
    },
  },
}));

const input = (change: Partial<RunInput> = {}): RunInput => {
  const { created_at: _created, updated_at: _updated, ...run } = log(3, 2);
  return { ...run, ...change };
};
const SAID = ['average_heart_rate', 'date', 'distance_km', 'duration_seconds', 'effort', 'notes', 'pain', 'pain_where'];

beforeEach(() => { mockRows = []; mockCalls = []; mockFail = null; });

it('saves a run as one new row', async () => {
  await expect(persistRun(input())).resolves.toBe(logId(3, 2));
  expect(mockCalls.map((call) => call.method)).toEqual(['insert']);
  expect(mockRows).toEqual([input()]);
});

it('sent twice: the second time it finds its own row, and there is still one', async () => {
  await persistRun(input());
  await expect(persistRun(input())).resolves.toBe(logId(3, 2));
  expect(mockCalls.map((call) => call.method)).toEqual(['insert', 'insert', 'update']);
  expect(mockRows).toEqual([input()]);
});

it('an update sends only what the client says about the run', async () => {
  await persistRun(input());
  await persistRun(input({ distance_km: 5.2, notes: 'Windy' }));
  expect(Object.keys(mockCalls.at(-1)!.body).sort()).toEqual(SAID);
  expect(mockRows).toEqual([input({ distance_km: 5.2, notes: 'Windy' })]);
});

it('a run that left the plan still saves, with the run as the client saw it', async () => {
  const seen = plannedRun(3, 2, { type: 'Hill repeats', minutes: null, km: 6 });
  await persistRun(input({ planned: seen }));
  expect(mockCalls).toEqual([{ method: 'insert', body: input({ planned: seen }), filters: {} }]);
});

it('logged on two devices: the later save changes the row that is there, and gives its id', async () => {
  await persistRun(input());
  const other = input({ id: '55555555-5555-4555-8555-555555555555', distance_km: 4.4 });
  await expect(persistRun(other)).resolves.toBe(logId(3, 2));
  expect(mockCalls.at(-1)).toMatchObject({ method: 'update', filters: { user_id: input().user_id, plan_id: PLAN, run_id: runId(3, 2) } });
  expect(mockCalls.at(-1)!.filters).not.toHaveProperty('id');
  expect(mockRows).toEqual([input({ distance_km: 4.4 })]);
});

it('hands on any other refusal with its status, so that the outbox can tell what to do', async () => {
  mockFail = { error: { code: '23514', message: 'check constraint' }, status: 400 };
  await expect(persistRun(input())).rejects.toMatchObject({ error: { code: '23514' }, status: 400 });
  expect(mockCalls).toHaveLength(1);
});

it('isn’t a success when the row belongs to nobody it may change', async () => {
  mockRows = [log(3, 2, { user_id: 'someone-else' })];
  await expect(persistRun(input())).rejects.toMatchObject({ status: 403 });
});

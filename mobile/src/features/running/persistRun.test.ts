import type { RunLog } from '../../../../shared/running-plan';
import { persistRun, type RunInput } from './persistRun';
import { log, logId, PLAN, plannedRun, runId } from './runningFixture';

type Call = { method: 'insert' | 'update' | 'select'; body: Record<string, unknown>; filters: Record<string, unknown> };
/** The table run_logs as the database keeps it: an id once, a planned run once, and the server's own times. */
let mockRows: RunLog[];
let mockCalls: Call[];
let mockNow: string;
let mockFail: { error: Record<string, unknown>; status: number } | null;

jest.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      if (table !== 'run_logs') throw new Error(`Unexpected table ${table}`);
      const call: Call = { method: 'select', body: {}, filters: {} };
      const answer = () => {
        mockCalls.push(call);
        if (mockFail) return { data: null, ...mockFail };
        if (call.method === 'insert') {
          const row = call.body as unknown as RunLog;
          if (mockRows.some((there) => there.id === row.id || (there.plan_id === row.plan_id && there.run_id === row.run_id))) {
            return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint' }, status: 409 };
          }
          mockRows.push({ ...row, created_at: mockNow, updated_at: mockNow });
          return { data: { ...mockRows.at(-1) }, error: null, status: 201 };
        }
        const found = mockRows.find((row) => Object.entries(call.filters).every(([column, value]) => row[column as keyof RunLog] === value));
        if (found && call.method === 'update') Object.assign(found, call.body, { updated_at: mockNow });
        return { data: found ? { ...found } : null, error: null, status: 200 };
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
const at = (time: string) => `2026-12-17T${time}:00.000000+00:00`;
/** What the client says at a time on their phone's clock, having seen the row as it was at `seen`. */
const said = (time: string, change: Partial<RunInput> = {}, seen?: string) => ({ run: input(change), saidAt: Date.parse(at(time)), ...(seen ? { seen: at(seen) } : {}) });
const OTHER = '55555555-5555-4555-8555-555555555555';
const SAID = ['average_heart_rate', 'date', 'distance_km', 'duration_seconds', 'effort', 'notes', 'pain', 'pain_where'];

beforeEach(() => { mockRows = []; mockCalls = []; mockFail = null; mockNow = at('10:00'); });

it('saves a run as one new row, and gives it back', async () => {
  await expect(persistRun(said('10:00'))).resolves.toEqual({ ...input(), created_at: at('10:00'), updated_at: at('10:00') });
  expect(mockCalls.map((call) => call.method)).toEqual(['insert']);
  expect(mockCalls[0].body).toEqual(input());
  expect(mockRows).toHaveLength(1);
});

it('sent twice: the second time it finds its own row, and there is still one', async () => {
  await persistRun(said('10:00'));
  mockNow = at('10:05');
  await expect(persistRun(said('10:00'))).resolves.toMatchObject({ id: logId(3, 2), distance_km: input().distance_km });
  expect(mockRows).toHaveLength(1);
});

it('an update sends only what the client says about the run', async () => {
  await persistRun(said('10:00'));
  await persistRun(said('10:01', { distance_km: 5.2, notes: 'Windy' }, '10:00'));
  expect(Object.keys(mockCalls.at(-1)!.body).sort()).toEqual(SAID);
  expect(mockRows).toEqual([expect.objectContaining({ distance_km: 5.2, notes: 'Windy' })]);
});

it('a run that left the plan still saves, with the run as the client saw it', async () => {
  const seen = plannedRun(3, 2, { type: 'Hill repeats', minutes: null, km: 6 });
  await persistRun(said('10:00', { planned: seen }));
  expect(mockCalls).toEqual([{ method: 'insert', body: input({ planned: seen }), filters: {} }]);
});

it('logged on two devices: the later save changes the row that is there, and gives its id', async () => {
  await persistRun(said('10:00'));
  mockNow = at('13:00');
  await expect(persistRun(said('12:00', { id: OTHER, distance_km: 4.4 }))).resolves.toMatchObject({ id: logId(3, 2), distance_km: 4.4 });
  expect(mockCalls.at(-1)).toMatchObject({ method: 'update', filters: { user_id: input().user_id, plan_id: PLAN, run_id: runId(3, 2) } });
  expect(mockCalls.at(-1)!.filters).not.toHaveProperty('id');
  expect(mockRows).toEqual([expect.objectContaining({ distance_km: 4.4 })]);
});

it('logged on two devices: what an offline phone sends late doesn’t undo what was said after it', async () => {
  mockNow = at('12:00');
  await persistRun(said('12:00', { id: OTHER, distance_km: 4.2, pain: 'moderate', pain_where: 'Left knee', notes: 'Had to walk' }));
  mockNow = at('13:00');
  await expect(persistRun(said('10:00', { distance_km: 4, pain: 'none' }))).resolves.toMatchObject({ id: OTHER, pain: 'moderate' });
  expect(mockCalls.map((call) => call.method)).not.toContain('update');
  expect(mockRows).toEqual([expect.objectContaining({ distance_km: 4.2, pain: 'moderate', pain_where: 'Left knee', notes: 'Had to walk' })]);
});

it('an edit that waited doesn’t undo a later one from elsewhere either', async () => {
  await persistRun(said('10:00'));
  mockNow = at('12:00');
  await persistRun(said('12:00', { id: OTHER, pain: 'severe' }, '10:00'));
  mockNow = at('13:00');
  await persistRun(said('11:00', { pain: 'none' }, '10:00'));
  expect(mockRows).toEqual([expect.objectContaining({ pain: 'severe' })]);
});

it('a phone whose clock is slow still changes the row it has seen, or has made itself', async () => {
  await persistRun(said('10:00'));
  await persistRun(said('09:30', { distance_km: 5 }, '10:00'));   // seen
  expect(mockRows).toEqual([expect.objectContaining({ distance_km: 5 })]);

  mockRows = [];
  await persistRun(said('10:00'));                                 // the answer to this got lost, so nothing was seen
  await persistRun(said('09:31', { distance_km: 6 }));
  expect(mockRows).toEqual([expect.objectContaining({ distance_km: 6 })]);
});

it('hands on any other refusal with its status, so that the outbox can tell what to do', async () => {
  mockFail = { error: { code: '23514', message: 'check constraint' }, status: 400 };
  await expect(persistRun(said('10:00'))).rejects.toMatchObject({ error: { code: '23514' }, status: 400 });
  expect(mockCalls).toHaveLength(1);
});

it('isn’t a success when the row belongs to nobody it may change', async () => {
  mockRows = [log(3, 2, { user_id: 'someone-else' })];
  await expect(persistRun(said('10:00'))).rejects.toMatchObject({ status: 403 });
});

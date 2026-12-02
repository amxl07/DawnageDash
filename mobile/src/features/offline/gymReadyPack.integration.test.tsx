/* eslint-disable @typescript-eslint/no-require-imports */
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { persistQueryClientRestore, persistQueryClientSave } from '@tanstack/react-query-persist-client';
import type { ReactNode } from 'react';

import { useCheckInEditor } from '@/features/checkin/useCheckInEditor';
import { readCheckInOutbox } from '@/features/checkin/checkInOutbox';
import { EMPTY_FORM } from '@/features/checkin/model';
import { useWorkoutSession } from '@/features/workout/useWorkoutSession';
import { useGymReadyPack } from '@/hooks/usePackData';
import { usePlanProgress } from '@/hooks/usePlanProgress';
import { useWorkoutPlan } from '@/hooks/usePlans';
import { createPackPersister, PACK_MAX_AGE_MS, setPackOwner, shouldDehydratePackQuery } from '@/lib/gym-pack';
import { flushOutbox, readOutbox } from '@/lib/outbox';
import { createQueryClient } from '@/lib/query-client';

/**
 * The gym-ready pack end to end: online once, then an airplane-mode cold start. Real queries, persister,
 * session, outbox and check-in editor; only the network (Supabase), the phone's storage and the file
 * system are fakes.
 */

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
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
let mockOnline = true;
jest.mock('@react-native-community/netinfo', () => ({
  fetch: async () => ({ isConnected: mockOnline, isInternetReachable: mockOnline }),
  addEventListener: () => () => undefined,
  useNetInfo: () => ({ isConnected: mockOnline, isInternetReachable: mockOnline }),
}));
jest.mock('@/lib/app-version', () => ({ clientInfo: 'dawnage-mobile/1.0.0+7 ios' }));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'client-1' } }) }));
jest.mock('expo-router', () => ({ useFocusEffect: (effect: () => void) => require('react').useEffect(effect, []) }));
jest.mock('@/features/checkin/components/NumericCommitProvider', () => ({ useNumericCommits: () => null }));

type Row = Record<string, unknown>;
const USER = 'client-1';
const TODAY = '2026-12-02'; // a Wednesday
const MONDAY = '2026-11-30';
const POINTER = '{"level":"Beginner","workoutType":"Gym","subCategory":null,"daysPerWeek":3}';
const v2 = (day: number) => JSON.stringify({ version: 2, planDayNumber: day, exercises: [{ name: 'Back squat', tracking: 'weight-reps', sets: [{ setNumber: 1, reps: '5', weight: '100', rpe: '', completed: true, kind: 'work' }] }] });
const planDay = (day: number, focus: string) => ({ id: `plan-${day}`, user_id: USER, level: 'Beginner', workout_type: 'Gym', days_per_week: 3, sub_category: null, day_number: day, focus, notes: 'Brace every rep.', exercises: JSON.stringify([{ name: 'Back squat', sets: 3, reps: '5', warmupSets: 1, restSeconds: 120 }]) });

let mockDb: Record<string, Row[]>;
const mockOfflineError = { message: 'TypeError: Network request failed', details: '', hint: '', code: '' };
jest.mock('@/lib/supabase', () => {
  const run = (state: { table: string; op: string; payload?: Row; filters: [string, string, unknown][]; single: boolean; limit?: number }) => {
    if (!mockOnline) return { data: null, error: mockOfflineError };
    const table = (mockDb[state.table] ??= []);
    const matches = (row: Row) => state.filters.every(([kind, column, value]) => {
      const cell = row[column] as string;
      return kind === 'gte' ? cell >= (value as string) : kind === 'lte' ? cell <= (value as string) : kind === 'lt' ? cell < (value as string) : cell === value;
    });
    if (state.op === 'insert') {
      const row = { id: `${state.table}-${table.length + 1}`, ...state.payload };
      table.push(row);
      return { data: state.single ? row : [row], error: null };
    }
    let rows = table.filter(matches);
    if (state.op === 'update') rows = rows.map((row) => Object.assign(row, state.payload));
    rows = [...rows].sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')));
    if (state.limit) rows = rows.slice(0, state.limit);
    return { data: state.single ? rows[0] ?? null : rows, error: null };
  };
  const from = (table: string) => {
    const state = { table, op: 'select', filters: [] as [string, string, unknown][], single: false } as Parameters<typeof run>[0];
    const builder: Record<string, unknown> = {};
    const chain = (fn: (...args: any[]) => void) => (...args: any[]) => { fn(...args); return builder; };
    Object.assign(builder, {
      select: chain(() => undefined), order: chain(() => undefined), range: chain(() => undefined),
      eq: chain((column, value) => state.filters.push(['eq', column, value])),
      is: chain((column, value) => state.filters.push(['eq', column, value])),
      gte: chain((column, value) => state.filters.push(['gte', column, value])),
      lte: chain((column, value) => state.filters.push(['lte', column, value])),
      lt: chain((column, value) => state.filters.push(['lt', column, value])),
      limit: chain((count) => { state.limit = count; }),
      insert: chain((payload) => { state.op = 'insert'; state.payload = payload; }),
      update: chain((payload) => { state.op = 'update'; state.payload = payload; }),
      maybeSingle: chain(() => { state.single = true; }),
      single: chain(() => { state.single = true; }),
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => Promise.resolve(run(state)).then(resolve, reject),
    });
    return builder;
  };
  return {
    supabase: {
      from,
      rpc: async () => (mockOnline ? { data: [{ id: 'coach-1', full_name: 'Riya Shah', avatar_url: null }], error: null } : { data: null, error: mockOfflineError }),
      auth: { refreshSession: async () => ({ error: null }) },
    },
  };
});

function wrapperFor(client: QueryClient) {
  return function Providers({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}
const persister = createPackPersister();
const BUSTER = 'dawnage-mobile/1.0.0+7 ios';

/** Online at home: the app builds the pack, then the phone is put in airplane mode and the app restarts. */
async function onlineThenAirplaneColdStart(): Promise<QueryClient> {
  mockOnline = true;
  const home = createQueryClient();
  const { unmount } = await renderHook(useGymReadyPack, { wrapper: wrapperFor(home) });
  await waitFor(() => expect(home.getQueryData(['workoutLogs', USER, 'last-sets', POINTER])).toBeDefined());
  await waitFor(() => expect(home.getQueryData(['dailyCheckIns', USER, 'latest'])).toBeDefined());
  setPackOwner(USER);
  await persistQueryClientSave({ queryClient: home, persister, buster: BUSTER, dehydrateOptions: { shouldDehydrateQuery: shouldDehydratePackQuery } });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 1100)); }); // the pack writes at most once a second
  await unmount();
  home.clear();

  mockOnline = false;
  const gym = createQueryClient();
  await persistQueryClientRestore({ queryClient: gym, persister, maxAge: PACK_MAX_AGE_MS, buster: BUSTER });
  return gym;
}

beforeEach(async () => {
  jest.useFakeTimers({ doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'nextTick', 'queueMicrotask'] });
  jest.setSystemTime(new Date(2026, 11, 2, 18, 0));
  await require('@react-native-async-storage/async-storage').clear();
  mockDb = {
    users: [{ id: USER, full_name: 'Asha Rao', active_workout_plan: POINTER, active_meal_plan: null, package_start_date: '2026-11-01', onboarding_step: 3 }],
    workout_plans: [planDay(1, 'Lower'), planDay(2, 'Upper'), planDay(3, 'Full body')],
    workout_logs: [{ id: 'monday-log', user_id: USER, date: MONDAY, title: 'Day 1 — Lower', content: v2(1) }],
    daily_check_ins: [{ id: 'yesterday', user_id: USER, date: '2026-12-01', morning_weight: 72.4, sleep_hours: 7, daily_steps: 8000, water_liters: 2.5 }],
  };
});
afterEach(() => { jest.useRealTimers(); mockOnline = true; });

it('airplane-mode cold start: Training shows today\'s day, the workout starts, sets log, Finish queues it, and it syncs on reconnect', async () => {
  const gym = await onlineThenAirplaneColdStart();

  const training = await renderHook(() => {
    const plan = useWorkoutPlan();
    return { plan, progress: usePlanProgress(plan.data?.days ?? []) };
  }, { wrapper: wrapperFor(gym) });
  await waitFor(() => expect(training.result.current.progress.statuses).toEqual({ 1: 'complete', 2: 'today', 3: 'upcoming' }));
  expect(training.result.current.plan.data?.days.map((day) => day.focus)).toEqual(['Lower', 'Upper', 'Full body']);
  await training.unmount();

  const logger = await renderHook(() => useWorkoutSession({ userId: USER, date: TODAY, logId: null }, { initialDay: 2 }), { wrapper: wrapperFor(gym) });
  await waitFor(() => expect(logger.result.current.entry).toEqual({ kind: 'ready', source: 'plan' }));
  expect(logger.result.current.state.title).toBe('Day 2 — Upper');
  const setIndex = logger.result.current.state.exercises[0].sets.findIndex((set) => set.kind === 'work');
  await act(() => { logger.result.current.edit({ type: 'UPDATE_SET', payload: { exerciseIndex: 0, setIndex, field: 'weight', value: '60' } }); });
  await act(() => { logger.result.current.edit({ type: 'UPDATE_SET', payload: { exerciseIndex: 0, setIndex, field: 'reps', value: '8' } }); });
  await act(() => { logger.result.current.edit({ type: 'COMPLETE_SET', payload: { exerciseIndex: 0, setIndex, suggestion: {} } }); });
  let saved: unknown;
  await act(async () => { saved = await logger.result.current.save(); });
  expect(saved).toBe('queued');
  expect(await readOutbox(USER)).toEqual([expect.objectContaining({ date: TODAY, existingLogId: null, unverifiedDate: true })]);
  await logger.unmount();

  mockOnline = true;
  await expect(flushOutbox(USER)).resolves.toBe(1);
  expect(await readOutbox(USER)).toEqual([]);
  expect(mockDb.workout_logs.filter((row) => row.date === TODAY)).toEqual([expect.objectContaining({ title: 'Day 2 — Upper' })]);
});

it('a same-day row that appeared while offline blocks the sync and asks, instead of overwriting', async () => {
  const gym = await onlineThenAirplaneColdStart();
  const logger = await renderHook(() => useWorkoutSession({ userId: USER, date: TODAY, logId: null }, { initialDay: 2 }), { wrapper: wrapperFor(gym) });
  await waitFor(() => expect(logger.result.current.entry.kind).toBe('ready'));
  await act(() => { logger.result.current.edit({ type: 'SET_TITLE', payload: 'Gym session' }); });
  await act(async () => { await logger.result.current.save(); });
  await logger.unmount();

  // Meanwhile the coach logged a workout for this client on the dashboard.
  mockDb.workout_logs.push({ id: 'coach-row', user_id: USER, date: TODAY, title: 'Coach entry', content: v2(3) });
  mockOnline = true;
  await expect(flushOutbox(USER)).resolves.toBe(0);
  expect(mockDb.workout_logs.find((row) => row.id === 'coach-row')).toMatchObject({ title: 'Coach entry', content: v2(3) });
  const [blocked] = await readOutbox(USER);
  expect(blocked.failure).toMatchObject({ kind: 'conflict', retryable: false });

  // Opening the blocked workout asks which saved workout should receive it (the existing flow).
  const online = createQueryClient();
  const review = await renderHook(() => useWorkoutSession({ userId: USER, date: TODAY, logId: null }, { outboxId: blocked.id }), { wrapper: wrapperFor(online) });
  await waitFor(() => expect(review.result.current.entry).toEqual({ kind: 'choose-log', ids: ['coach-row'] }));
  await review.unmount();
});

it('the daily check-in opens and submits offline, with "same as last time" from the pack', async () => {
  const gym = await onlineThenAirplaneColdStart();
  const editor = await renderHook(() => useCheckInEditor(TODAY), { wrapper: wrapperFor(gym) });
  await waitFor(() => expect(editor.result.current.loadState).toBe('ready'));
  expect(editor.result.current.existing).toBeNull();
  expect(editor.result.current.checkIns).toEqual([expect.objectContaining({ date: '2026-12-01', morning_weight: 72.4 })]);

  await act(async () => {
    editor.result.current.updateForm(() => ({ ...EMPTY_FORM, morningWeight: 72.4, calorieIntake: 2100, waterLiters: 2.5, dailySteps: 8000, protein: 140, carbs: 220, fats: 60, notes: 'Gym day, no signal.', sleepHours: 7, energyLevel: 5, stressLevel: 4, hungerLevel: 3, digestion: 'none' as const, workoutStatus: 'rest_day' as const, nutritionScore: 6 }));
  });
  let result: unknown;
  await act(async () => { result = await editor.result.current.submit(); });
  expect(result).toBe('queued');
  expect(await readCheckInOutbox(USER)).toEqual([expect.objectContaining({ payload: expect.objectContaining({ date: TODAY, morning_weight: 72.4 }) })]);
  await editor.unmount();
});

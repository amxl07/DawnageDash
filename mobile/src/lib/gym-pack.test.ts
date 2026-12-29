import { QueryClient, onlineManager } from '@tanstack/react-query';
import { persistQueryClientRestore, persistQueryClientSave, type PersistedClient } from '@tanstack/react-query-persist-client';

import { food, mealId, mealLog, plannedMeal, reply } from '@/features/meals/mealFixture';
import { setDiagnosticSink, type Diagnostic } from './diagnostics';
import { createPackPersister, deletePack, isPackQuery, packForDisk, PACK_MAX_AGE_MS, PACK_MAX_BYTES, setPackOwner, shouldDehydratePackQuery } from './gym-pack';
import { packFile, PACK_FILE_NAME } from './gym-pack-store';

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
  return { File, Paths: { cache: { uri: 'file:///Caches' }, document: { uri: 'file:///Documents' } }, mockFiles: files };
});
jest.mock('@react-native-community/netinfo', () => ({ fetch: jest.fn(async () => ({ isConnected: false, isInternetReachable: false })) }));
jest.mock('./app-version', () => ({ clientInfo: 'dawnage-mobile/1.0.0+7 ios' }));

const { mockFiles } = jest.requireMock('expo-file-system') as { mockFiles: Map<string, string> };
const USER = '11111111-1111-4111-8111-111111111111';
const POINTER = '{"level":"Intermediate","workoutType":"Gym","subCategory":null,"daysPerWeek":6}';
const MEAL_POINTER = '{"calories":2100,"dietType":"Vegetarian"}';

const note = (words: number) => Array.from({ length: words }, (_, i) => `cue${i}`).join(' ');
const exercise = (day: number, index: number) => ({
  id: `d${day}e${index}`, name: `Exercise ${day}.${index} with a long descriptive name`, sets: 4, reps: '8-10', warmupSets: 1, restSeconds: 90,
  videoLink: `https://video.example.com/technique/${day}-${index}`, notes: note(40),
  substitutions: [{ name: `Alternative ${day}.${index}`, sets: 3, reps: '10', warmupSets: 0, substitutions: [], notes: note(20) }],
});
/** A heavy real-world client: six training days of eight exercises, and 40 meal rows. */
const largePlan = { source: 'user', days: Array.from({ length: 6 }, (_, d) => ({ id: `day-${d + 1}`, day_number: d + 1, focus: `Focus ${d + 1}`, notes: note(60), updated_at: '2026-11-30T10:00:00Z', exercises: Array.from({ length: 8 }, (_, e) => exercise(d + 1, e + 1)) })) };
const largeMeals = { pointer: { calories: 2100, dietType: 'Vegetarian' }, meals: Array.from({ length: 40 }, (_, i) => ({ meal_type: `Meal ${i}`, description: `Item ${i}, ${note(18)}\nSecond line ${i}`, calories: 400, protein: 30, carbs: 40, fats: 12 })) };
const profile = { id: USER, full_name: 'Asha Rao', email: 'asha@example.com', phone_number: '+91 98765 43210', profile_data: { injuries: 'knee' }, package_start_date: '2026-11-20', package_duration: 3, active_workout_plan: POINTER, active_meal_plan: MEAL_POINTER, training_note: note(30), cardio_note: null, steps_note: null, nutrition_note: note(30), supplements_data: '[{"name":"Creatine"}]' };

const coachWords = { profile: { coach_id: 'c', title: 'Strength coach', about: note(80), photo: 'c/photo-1.jpg' }, certificates: [{ id: 'one', name: 'First aid' }] };

function seed(client: QueryClient) {
  client.setQueryData(['userProfile', USER], profile);
  client.setQueryData(['coach', USER], { kind: 'assigned', coach: { id: 'c', full_name: 'Riya Shah', avatar_url: 'https://cdn.example.com/a.png' } });
  client.setQueryData(['coach-profile', USER, 'c'], coachWords);
  client.setQueryData(['onboardingStep', USER], 3);
  client.setQueryData(['workoutPlanDays', USER, POINTER, undefined], largePlan);
  client.setQueryData(['workoutPlanDays', USER, POINTER, true], largePlan);
  client.setQueryData(['mealPlan', USER, MEAL_POINTER], largeMeals);
  client.setQueryData(['workoutLogs', USER, 'pack-days'], { from: '2026-11-23', rows: [{ id: 'log-1', date: '2026-11-30', planDayNumber: 1 }] });
  client.setQueryData(['workoutLogs', USER, 'last-sets', POINTER], { 'exercise 1.1 with a long descriptive name': { date: '2026-11-30', tracking: 'weight-reps', weight: '100', reps: '8', duration: '' } });
  client.setQueryData(['dailyCheckIns', USER, 'latest'], { id: 'ci', user_id: USER, date: '2026-12-01', morning_weight: 72.4, sleep_hours: 7 });
  client.setQueryData(['running', USER, 'plans'], [{ id: 'running-plan', weeks: [] }]);
  client.setQueryData(['running', USER, 'logs'], [{ id: 'run' }]);
  client.setQueryData(['running', USER, 'replies'], [{ run_log_id: 'run', body: 'Good.' }]);
  client.setQueryData(['meals', USER, 'logs'], [mealLog({ note: 'Logged breakfast' })]);
  client.setQueryData(['meals', USER, 'answers'], [reply()]);
  // Never in the pack:
  client.setQueryData(['meals', USER, 'waiting'], [{ id: 'on the phone already' }]);
  client.setQueryData(['running', USER, 'waiting'], [{ id: 'on the phone already' }]);
  client.setQueryData(['coach-media', USER, 'c', ['c/photo-1.jpg']], { 'c/photo-1.jpg': { url: 'https://signed.example.com/coach?token=t' } });
  client.setQueryData(['workoutLogs', USER], { pages: [{ rows: [{ id: 'old', content: note(500) }], total: 1 }] });
  client.setQueryData(['dailyCheckIns', USER], [{ id: 'history' }]);
  client.setQueryData(['dailyCheckIns', USER, 'recent'], [{ id: 'recent' }]);
  client.setQueryData(['bodyMeasurements', USER], [{ id: 'm' }]);
  client.setQueryData(['weeklyProgressPhotos', USER], [{ id: 'p' }]);
  client.setQueryData(['weeklyCheckIns', USER], [{ id: 'w' }]);
  client.setQueryData(['signedProgressPhoto', USER, USER, 'ref'], { url: 'https://signed.example.com' });
}

async function saveWith(client: QueryClient) {
  const persister = createPackPersister();
  await persistQueryClientSave({ queryClient: client, persister, buster: 'dawnage-mobile/1.0.0+7 ios', dehydrateOptions: { shouldDehydrateQuery: shouldDehydratePackQuery } });
  jest.advanceTimersByTime(1000);
  return persister;
}
const stored = () => JSON.parse(mockFiles.get(packFile().uri) ?? 'null') as PersistedClient | null;
const storedKeys = () => stored()?.clientState.queries.map((query) => query.queryKey[0] === 'workoutLogs' || query.queryKey[0] === 'dailyCheckIns' ? `${String(query.queryKey[0])}:${String(query.queryKey[2])}` : String(query.queryKey[0])).sort();

let events: Diagnostic[];
beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 11, 29, 18, 0) });
  mockFiles.clear();
  events = [];
  setDiagnosticSink((event) => events.push(event));
  setPackOwner(USER);
});
afterEach(() => { jest.useRealTimers(); setDiagnosticSink(); });

it('lives as one file in the cache folder, not in documents or app storage', async () => {
  const client = new QueryClient();
  seed(client);
  await saveWith(client);
  expect([...mockFiles.keys()]).toEqual([`file:///Caches/${PACK_FILE_NAME}`]);
});

it('contains only the allowlisted queries', async () => {
  const client = new QueryClient();
  seed(client);
  await saveWith(client);
  expect(storedKeys()).toEqual(['coach', 'coach-profile', 'dailyCheckIns:latest', 'mealPlan', 'meals', 'meals', 'onboardingStep', 'running', 'running', 'running', 'userProfile', 'workoutLogs:last-sets', 'workoutLogs:pack-days', 'workoutPlanDays', 'workoutPlanDays']);
  expect(isPackQuery(['workoutLogs', USER])).toBe(false);
  expect(isPackQuery(['dailyCheckIns', USER, 'recent'])).toBe(false);
});

it('keeps the three reads and nothing else about running', async () => {
  const client = new QueryClient();
  seed(client);
  await saveWith(client);
  expect(stored()!.clientState.queries.filter((query) => query.queryKey[0] === 'running').map((query) => query.queryKey[2]).sort()).toEqual(['logs', 'plans', 'replies']);
  expect(isPackQuery(['running', USER])).toBe(false);
  expect(isPackQuery(['running', USER, 'plans', 'more'])).toBe(false);
});

describe('meals', () => {
  const kept = (kind: string) => stored()!.clientState.queries.find((query) => query.queryKey[0] === 'meals' && query.queryKey[2] === kind)?.state.data;

  it('keeps those of the last 7 days with their answers, and of what was planned not the foods', async () => {
    const client = new QueryClient();
    const eaten = { status: 'other' as const, items: [food()] };
    const first = mealLog({ id: mealId(2), date: '2026-12-23', planned: plannedMeal({ items: [food()] }), ...eaten });
    client.setQueryData(['meals', USER, 'logs'], [mealLog({ id: mealId(1), date: '2026-12-22' }), first, mealLog({ id: mealId(3), planned: null, ...eaten })]);
    client.setQueryData(['meals', USER, 'answers'], [reply({ meal_log_id: mealId(1) }), reply({ meal_log_id: mealId(2) })]);
    await saveWith(client);
    expect(kept('logs')).toEqual([{ ...first, planned: plannedMeal() }, mealLog({ id: mealId(3), planned: null, ...eaten })]);
    expect(kept('answers')).toEqual([reply({ meal_log_id: mealId(2) })]);
    // What the app holds in memory isn't cut.
    expect(client.getQueryData(['meals', USER, 'logs'])).toHaveLength(3);
  });

  it('keeps no answers without the meals they are about, and nothing else about meals', async () => {
    const client = new QueryClient();
    client.setQueryData(['onboardingStep', USER], 3);
    client.setQueryData(['meals', USER, 'answers'], [reply()]);
    client.setQueryData(['meals', USER, 'waiting'], []);
    await saveWith(client);
    expect(storedKeys()).toEqual(['onboardingStep']);
    expect(isPackQuery(['meals', USER])).toBe(false);
    expect(isPackQuery(['meals', USER, 'logs', 'more'])).toBe(false);
  });
});

it('keeps only the profile basics, and no coach photo link', async () => {
  const client = new QueryClient();
  seed(client);
  await saveWith(client);
  const queries = stored()!.clientState.queries;
  const savedProfile = queries.find((query) => query.queryKey[0] === 'userProfile')!.state.data as Record<string, unknown>;
  expect(Object.keys(savedProfile).sort()).toEqual(['active_meal_plan', 'active_workout_plan', 'cardio_note', 'full_name', 'id', 'nutrition_note', 'package_duration', 'package_start_date', 'steps_note', 'supplements_data', 'training_note']);
  expect(JSON.stringify(stored())).not.toMatch(/asha@example\.com|98765|injuries|cdn\.example\.com/);
});

it('keeps the words of the coach’s profile, and no address of a picture', async () => {
  const client = new QueryClient();
  seed(client);
  await saveWith(client);
  expect(stored()!.clientState.queries.find((query) => query.queryKey[0] === 'coach-profile')!.state.data).toEqual(coachWords);
  expect(JSON.stringify(stored())).not.toMatch(/signed\.example|token=/);
});

it.each([
  ['another coach', { kind: 'assigned', coach: { id: 'd', full_name: 'Dev Nair', avatar_url: null } }, false],
  ['no coach any more', { kind: 'unassigned' }, false],
  ['a coach who couldn’t be asked for', { kind: 'unavailable' }, true],
])('with %s, the profile that was kept stays only when it may still be theirs', async (_name, lookup, stays) => {
  const client = new QueryClient();
  seed(client);
  client.setQueryData(['coach', USER], lookup);
  await saveWith(client);
  expect(storedKeys()!.includes('coach-profile')).toBe(stays);
});

it('stays under 256 KB with a six-day plan and 40 meals, without trimming', async () => {
  const client = new QueryClient();
  seed(client);
  await saveWith(client);
  const bytes = new TextEncoder().encode(mockFiles.get(packFile().uri)!).length;
  expect(bytes).toBeLessThan(PACK_MAX_BYTES);
  expect(storedKeys()).toContain('mealPlan');
  expect(events).toEqual([]);
  // Recorded in docs/review/2026-12-01-device-footprint: the measured size of this fixture.
  process.stdout.write(`gym-ready pack, large fixture: ${(bytes / 1024).toFixed(1)} KB\n`);
});

it('over the cap drops the coach’s profile, the logged meals, the meal plan, then the exercise notes, and records a diagnostic', () => {
  const client = new QueryClient();
  seed(client);
  const dehydrated: PersistedClient = { timestamp: Date.now(), buster: 'b', clientState: { mutations: [], queries: client.getQueryCache().getAll().filter(shouldDehydratePackQuery).map((query) => ({ queryKey: query.queryKey, queryHash: query.queryHash, state: query.state })) } } as PersistedClient;
  const full = packForDisk(dehydrated)!;
  const withoutCoach = packForDisk(dehydrated, full.bytes - 1)!;
  expect(withoutCoach.trimmed).toBe('coach-profile');
  expect(withoutCoach.json).toContain('Logged breakfast');
  const withoutLogged = packForDisk(dehydrated, withoutCoach.bytes - 1)!;
  expect(withoutLogged.trimmed).toBe('meals');
  expect(withoutLogged.json).not.toMatch(/Logged breakfast|Good start/);
  expect(withoutLogged.json).toContain('Meal 0');
  const withoutMeals = packForDisk(dehydrated, withoutLogged.bytes - 1)!;
  expect(withoutMeals.trimmed).toBe('meal-plan');
  expect(withoutMeals.json).not.toContain('Meal 0');
  const withoutNotes = packForDisk(dehydrated, withoutMeals.bytes - 1)!;
  expect(withoutNotes.trimmed).toBe('exercise-notes');
  const plans = (JSON.parse(withoutNotes.json) as PersistedClient).clientState.queries.filter((query) => query.queryKey[0] === 'workoutPlanDays');
  const exercises = plans.flatMap((query) => (query.state.data as typeof largePlan).days.flatMap((day) => day.exercises));
  expect(exercises.length).toBe(96);
  expect(exercises.some((item) => item.notes || item.substitutions.some((alt) => alt.notes))).toBe(false);
  expect(withoutNotes.json).toContain('https://video.example.com/technique/1-1');
  // Years of runs must not cost the client their strength plan: they go before the whole pack does.
  const withoutRuns = packForDisk(dehydrated, withoutNotes.bytes - 1)!;
  expect(withoutRuns.trimmed).toBe('running');
  expect(withoutRuns.json).not.toContain('running-plan');
  expect(withoutRuns.json).toContain('https://video.example.com/technique/1-1');
  expect(packForDisk(dehydrated, 100)).toBeNull();
  expect(events.every((event) => event.event === 'offline_pack' && event.reason === 'size' && event.outcome === 'error')).toBe(true);
});

it('writes at most once a second and replaces the file each time', async () => {
  const client = new QueryClient();
  const persister = createPackPersister();
  client.setQueryData(['onboardingStep', USER], 3);
  const snapshot = (step: number) => ({ timestamp: Date.now(), buster: 'b', clientState: { mutations: [], queries: [{ queryKey: ['onboardingStep', USER], queryHash: 'h', state: { ...client.getQueryState(['onboardingStep', USER])!, data: step } }] } }) as PersistedClient;
  await persister.persistClient(snapshot(1));
  await persister.persistClient(snapshot(2));
  expect(mockFiles.size).toBe(0);
  jest.advanceTimersByTime(1000);
  expect((stored()!.clientState.queries[0].state.data)).toBe(2);
});

it('is ignored and deleted after 14 days, or after an app update', async () => {
  const client = new QueryClient();
  seed(client);
  const persister = await saveWith(client);
  const restore = (buster: string, now: number) => {
    jest.setSystemTime(now);
    const fresh = new QueryClient();
    return persistQueryClientRestore({ queryClient: fresh, persister, maxAge: PACK_MAX_AGE_MS, buster }).then(() => fresh);
  };
  const savedAt = stored()!.timestamp;
  expect((await restore('dawnage-mobile/1.0.0+7 ios', savedAt + PACK_MAX_AGE_MS - 1000)).getQueryData(['onboardingStep', USER])).toBe(3);
  expect((await restore('dawnage-mobile/1.0.1+8 ios', savedAt + 1000)).getQueryData(['onboardingStep', USER])).toBeUndefined();
  expect(mockFiles.size).toBe(0);
  await saveWith(client);
  expect((await restore('dawnage-mobile/1.0.0+7 ios', Date.now() + PACK_MAX_AGE_MS + 1000)).getQueryData(['onboardingStep', USER])).toBeUndefined();
  expect(mockFiles.size).toBe(0);
});

it('learns the connection state before restored queries decide to refetch', async () => {
  onlineManager.setOnline(true);
  await createPackPersister().restoreClient();
  expect(onlineManager.isOnline()).toBe(false);
  onlineManager.setOnline(true);
});

it('deletes on request, and deletes an unreadable pack instead of using it', async () => {
  mockFiles.set(packFile().uri, '{not json');
  await expect(createPackPersister().restoreClient()).resolves.toBeUndefined();
  expect(mockFiles.size).toBe(0);
  mockFiles.set(packFile().uri, '{}');
  deletePack();
  expect(mockFiles.size).toBe(0);
});

it('holds only the signed-in account, and nothing (no write at all) while nobody is signed in', async () => {
  const client = new QueryClient();
  seed(client);
  client.setQueryData(['userProfile', 'someone-else'], { id: 'someone-else', full_name: 'Other' });
  await saveWith(client);
  expect(JSON.stringify(stored())).not.toContain('someone-else');
  setPackOwner(null);
  await saveWith(client);
  expect(stored()).not.toBeNull(); // left alone until sign-out deletes it
});

it('restores a query saved after a failed refresh as usable data, not as an error', async () => {
  const client = new QueryClient();
  seed(client);
  const query = client.getQueryCache().find({ queryKey: ['onboardingStep', USER] })!;
  query.setState({ status: 'error', error: new Error('TypeError: Network request failed'), fetchFailureCount: 2, fetchFailureReason: new Error('x') });
  const persister = await saveWith(client);
  const restored = new QueryClient();
  await persistQueryClientRestore({ queryClient: restored, persister, maxAge: PACK_MAX_AGE_MS, buster: 'dawnage-mobile/1.0.0+7 ios' });
  expect(restored.getQueryState(['onboardingStep', USER])).toMatchObject({ status: 'success', data: 3, error: null, fetchFailureCount: 0 });
});

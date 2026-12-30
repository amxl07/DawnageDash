import NetInfo from '@react-native-community/netinfo';
import { onlineManager, type Query } from '@tanstack/react-query';
import type { PersistedClient, Persister, PersistQueryClientOptions } from '@tanstack/react-query-persist-client';
import type { MealLog } from '../../../shared/meal-log';
import { clientInfo } from './app-version';
import { calendarDaysEnding, localDateString } from './dates';
import { recordDiagnostic } from './diagnostics';
import { packStore, type PackStore } from './gym-pack-store';

/**
 * The gym-ready pack: the few server reads that let a client train and check in with no signal.
 * One JSON file in the cache folder (iOS doesn't count Caches in Documents & Data; Android shows it as
 * Cache), or one localStorage key on web (gym-pack-store.web.ts), replaced on each write, at most 256 KB
 * and 14 days old, and deleted on sign-out. If the OS purges it, one online open rebuilds it. Drafts and
 * the outbox stay in AsyncStorage, never in here.
 */

export const PACK_MAX_BYTES = 256 * 1024;
export const PACK_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const WRITE_THROTTLE_MS = 1000;

/** Profile basics the pack screens use; email, phone, questionnaire answers and the rest stay off disk. */
export const PACK_PROFILE_FIELDS = [
  'id', 'full_name', 'package_start_date', 'package_duration', 'active_workout_plan', 'active_meal_plan',
  'training_note', 'cardio_note', 'steps_note', 'nutrition_note', 'supplements_data',
] as const;

/** The explicit allowlist. Anything else (history, charts, photos, measurements, weekly reports) is never written. */
export function isPackQuery(key: readonly unknown[]): boolean {
  const [root, , kind] = key;
  switch (root) {
    case 'userProfile':
    case 'coach':
    case 'onboardingStep':
      return key.length === 2;
    case 'mealPlan':
    case 'coach-profile':
      return key.length === 3;
    case 'workoutPlanDays':
      return key.length === 4;
    case 'workoutLogs':
      return key.length >= 3 && (kind === 'pack-days' || kind === 'last-sets');
    case 'dailyCheckIns':
      return key.length === 3 && kind === 'latest';
    case 'running':
      return key.length === 3 && (kind === 'plans' || kind === 'logs' || kind === 'replies');
    case 'meals':
      return key.length === 3 && (kind === 'logs' || kind === 'answers');
    default:
      return false;
  }
}

/** Kept even after a failed offline refresh (status 'error' with data), so the pack survives a day in the gym. */
export function shouldDehydratePackQuery(query: Pick<Query, 'queryKey' | 'state'>): boolean {
  return query.state.data !== undefined && isPackQuery(query.queryKey);
}

type PackQuery = PersistedClient['clientState']['queries'][number];
const byteLength = (text: string) => new TextEncoder().encode(text).length;
const rootOf = (query: PackQuery) => query.queryKey[0];

function pick(value: unknown, fields: readonly string[]): unknown {
  if (!value || typeof value !== 'object') return value;
  const source = value as Record<string, unknown>;
  return Object.fromEntries(fields.filter((field) => field in source).map((field) => [field, source[field]]));
}

/**
 * Trim what the pack screens don't read before anything touches the disk, and store every query as
 * plain usable data: a refresh that failed before the phone went offline must not come back from the
 * pack as an error, or an offline start would show "couldn't load" (or the setup screen) instead of it.
 */
function sanitize(stored: PackQuery): PackQuery {
  const query: PackQuery = { ...stored, state: { ...stored.state, status: 'success', error: null, fetchFailureCount: 0, fetchFailureReason: null } };
  const data = query.state.data;
  if (rootOf(query) === 'userProfile') return { ...query, state: { ...query.state, data: pick(data, PACK_PROFILE_FIELDS) } };
  if (rootOf(query) === 'coach' && data && typeof data === 'object' && 'coach' in data) {
    const lookup = data as { coach: Record<string, unknown> };
    return { ...query, state: { ...query.state, data: { ...lookup, coach: { ...lookup.coach, avatar_url: null } } } };
  }
  return query;
}

/** What was kept of a coach stays only while they may still be the client's: not after another one, or none, took their place. */
function ofThisCoach(queries: PackQuery[]): PackQuery[] {
  const lookup = queries.find((query) => rootOf(query) === 'coach')?.state.data as { kind?: string; coach?: { id?: unknown } } | undefined;
  if (lookup?.kind !== 'assigned' && lookup?.kind !== 'unassigned') return queries;
  return queries.filter((query) => rootOf(query) !== 'coach-profile' || query.queryKey[2] === lookup.coach?.id);
}

const MEAL_DAYS = 7;

/** Meals as the screens show them: of the last seven days, with the answers to those. The foods that were planned aren't shown again, and take the most room. */
function recentMeals(queries: PackQuery[]): PackQuery[] {
  const isKind = (query: PackQuery, kind: string) => rootOf(query) === 'meals' && query.queryKey[2] === kind;
  const from = calendarDaysEnding(localDateString(), MEAL_DAYS)[0];
  const read = queries.find((query) => isKind(query, 'logs'))?.state.data as MealLog[] | undefined;
  const logs = (read ?? []).filter((log) => log.date >= from).map((log): MealLog => ({ ...log, planned: log.planned && { ...log.planned, items: null } }));
  const ids = new Set(logs.map((log) => log.id));
  return queries.flatMap((query) => {
    if (isKind(query, 'logs')) return [{ ...query, state: { ...query.state, data: logs } }];
    if (!isKind(query, 'answers')) return [query];
    const answers = query.state.data as { meal_log_id: string }[];
    return read ? [{ ...query, state: { ...query.state, data: answers.filter((answer) => ids.has(answer.meal_log_id)) } }] : [];
  });
}

type Exercise = { notes?: unknown; substitutions?: Exercise[] };
const withoutNotes = (exercise: Exercise): Exercise => ({ ...exercise, notes: undefined, substitutions: exercise.substitutions?.map(withoutNotes) });

function stripExerciseNotes(query: PackQuery): PackQuery {
  if (rootOf(query) !== 'workoutPlanDays') return query;
  const plan = query.state.data as { days?: { exercises?: Exercise[] }[] } | undefined;
  if (!plan?.days) return query;
  const days = plan.days.map((day) => ({ ...day, exercises: day.exercises?.map(withoutNotes) }));
  return { ...query, state: { ...query.state, data: { ...plan, days } } };
}

export type PackedClient = { json: string; bytes: number; trimmed: 'none' | 'coach-profile' | 'meals' | 'meal-plan' | 'exercise-notes' | 'running' };

/** The signed-in account. The pack only ever holds this account's queries; with nobody signed in it holds nothing. */
let packOwner: string | null = null;
export function setPackOwner(userId: string | null): void {
  packOwner = userId;
}

/**
 * The bytes to write, or null when even the trimmed pack is over the cap (or holds nothing). Over the cap
 * it drops the coach's profile (nobody trains by it), then the logged meals, then the meal plan, then the exercise notes, then the running plan with its runs
 * (they grow with the years), and records a diagnostic when it had to trim and when that wasn't enough.
 */
export function packForDisk(client: PersistedClient, maxBytes = PACK_MAX_BYTES, owner: string | null = packOwner): PackedClient | null {
  if (!owner) return null;
  const theirs = client.clientState.queries.filter((query) => query.queryKey[1] === owner && isPackQuery(query.queryKey));
  let queries = recentMeals(ofThisCoach(theirs)).map(sanitize);
  if (!queries.some((query) => query.state.data !== undefined)) return null;
  const encode = () => {
    const json = JSON.stringify({ ...client, clientState: { mutations: [], queries } });
    return { json, bytes: byteLength(json) };
  };
  let packed = encode();
  if (packed.bytes <= maxBytes) return { ...packed, trimmed: 'none' };

  recordDiagnostic({ event: 'offline_pack', area: 'app', outcome: 'error', reason: 'size', sizeKb: packed.bytes / 1024 });
  queries = queries.filter((query) => rootOf(query) !== 'coach-profile');
  packed = encode();
  if (packed.bytes <= maxBytes) return { ...packed, trimmed: 'coach-profile' };

  queries = queries.filter((query) => rootOf(query) !== 'meals');
  packed = encode();
  if (packed.bytes <= maxBytes) return { ...packed, trimmed: 'meals' };

  queries = queries.filter((query) => rootOf(query) !== 'mealPlan');
  packed = encode();
  if (packed.bytes <= maxBytes) return { ...packed, trimmed: 'meal-plan' };

  queries = queries.map(stripExerciseNotes);
  packed = encode();
  if (packed.bytes <= maxBytes) return { ...packed, trimmed: 'exercise-notes' };

  queries = queries.filter((query) => rootOf(query) !== 'running');
  packed = encode();
  if (packed.bytes <= maxBytes && queries.length) return { ...packed, trimmed: 'running' };
  recordDiagnostic({ event: 'offline_pack', area: 'app', outcome: 'error', reason: 'size', sizeKb: packed.bytes / 1024 });
  return null;
}

/** Sign-out, account deletion, an expired pack or a cap breach: nothing of the pack stays on the device. */
export function deletePack(store: PackStore = packStore): void {
  store.remove();
}

function writePack(client: PersistedClient, store: PackStore): void {
  // Before sign-in resolves there is no owner yet: leave the pack alone (sign-out deletes it explicitly).
  if (!packOwner) return;
  const packed = packForDisk(client);
  if (!packed) { deletePack(store); return; }
  try {
    store.write(packed.json);
  } catch {
    deletePack(store); // never leave a half-written pack behind
  }
}

/** Tell TanStack the real connection state before any restored query decides whether to refetch. */
export async function syncOnlineState(): Promise<void> {
  try {
    const state = await NetInfo.fetch();
    onlineManager.setOnline(state.isConnected !== false && state.isInternetReachable !== false);
  } catch { /* Unknown: stay online, the default. */ }
}

export function createPackPersister(store: PackStore = packStore): Persister {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let latest: PersistedClient | null = null;
  const flush = () => {
    timer = null;
    const client = latest;
    latest = null;
    if (client) writePack(client, store);
  };
  return {
    persistClient: async (client) => {
      latest = client;
      timer ??= setTimeout(flush, WRITE_THROTTLE_MS);
    },
    restoreClient: async () => {
      await syncOnlineState();
      try {
        const json = await store.read();
        return json === null ? undefined : JSON.parse(json) as PersistedClient;
      } catch {
        deletePack(store);
        return undefined;
      }
    },
    removeClient: async () => {
      latest = null;
      if (timer) clearTimeout(timer);
      timer = null;
      deletePack(store);
    },
  };
}

export const packPersistOptions = {
  persister: createPackPersister(),
  maxAge: PACK_MAX_AGE_MS,
  // A different build never reads an older build's pack.
  buster: clientInfo,
  dehydrateOptions: { shouldDehydrateQuery: shouldDehydratePackQuery },
} satisfies Omit<PersistQueryClientOptions, 'queryClient'>;

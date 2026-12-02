/**
 * workout_logs.content tolerates THREE historical shapes (contract §workout_logs):
 *   1. current: [{ exercise, sets: [{ setNumber, reps, weight, rpe }] }]
 *   2. legacy object: [{ Exercise, Sets, Reps, Weight, Duration, Rest, VideoLink }]
 *   3. plain strings inside the array, or a non-JSON string entirely
 * The history renderer must survive all three without crashing.
 */

export type SetEffort = 'easy' | 'good' | 'hard' | 'max';
export const SET_EFFORTS: readonly SetEffort[] = ['easy', 'good', 'hard', 'max'];

export type LoggedSet = {
  setNumber: number;
  reps: string;
  weight: string;
  rpe: string;
  completed: boolean;
  duration?: string;
  kind?: 'warmup' | 'work';
  /** The effort chip tapped during rest (decision 7); absent unless the client chose one. */
  effort?: SetEffort;
  /** ISO time the set was completed. */
  completedAt?: string;
};

/** Optional per-session details (decision 7). Each is absent unless recorded; nothing is pre-filled. */
export type SessionDetails = { startedAt?: string; finishedAt?: string; durationSeconds?: number; sessionEffort?: number };

export type ParsedExercise = {
  name: string;
  tracking?: 'weight-reps' | 'duration';
  /** Present for the current format. */
  sets: LoggedSet[];
  /** Present for the legacy object format. */
  legacy?: { sets?: string; reps?: string; weight?: string; duration?: string; rest?: string };
  raw?: string;
};

export type ParsedContent =
  | { kind: 'exercises'; exercises: ParsedExercise[]; version?: 2; planDayNumber?: number | null; session?: SessionDetails }
  | { kind: 'text'; text: string };

export type WorkoutContentV2 = {
  version: 2;
  planDayNumber: number | null;
  exercises: ParsedExercise[];
};

const str = (v: unknown): string => {
  if (v === null || v === undefined) return '';
  try {
    return String(v);
  } catch {
    return '';
  }
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isFilled = (value: string): boolean => value.trim() !== '';

const validTime = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() !== '' && Number.isFinite(Date.parse(value)) ? value : undefined;
const validInteger = (value: unknown, min: number, max: number): number | undefined =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : undefined;

/** Only valid details survive; an invalid value is dropped, never coerced. */
export function readSessionDetails(value: Record<string, unknown>): SessionDetails | undefined {
  const details: SessionDetails = {
    startedAt: validTime(value.startedAt),
    finishedAt: validTime(value.finishedAt),
    durationSeconds: validInteger(value.durationSeconds, 0, 86_400),
    sessionEffort: validInteger(value.sessionEffort, 1, 10),
  };
  const present = Object.fromEntries(Object.entries(details).filter(([, field]) => field !== undefined)) as SessionDetails;
  return Object.keys(present).length ? present : undefined;
}

const textFor = (value: unknown): string => {
  if (typeof value === 'string') return value;
  try {
    const serialized = JSON.stringify(value);
    return typeof serialized === 'string' ? serialized : str(value);
  } catch {
    return str(value);
  }
};

function parseSet(value: unknown, index: number, version: 2 | undefined): LoggedSet {
  if (!isRecord(value)) {
    return { setNumber: index + 1, reps: '', weight: '', rpe: '', completed: false };
  }

  const reps = str(value.reps);
  const weight = str(value.weight);
  const explicitCompletion = value.completed === true;
  const completed = version === 2 ? explicitCompletion : explicitCompletion || (isFilled(reps) && isFilled(weight));
  const setNumber = typeof value.setNumber === 'number' && Number.isFinite(value.setNumber) ? value.setNumber : index + 1;
  const kind = value.kind === 'warmup' || value.kind === 'work' ? value.kind : undefined;
  const duration = value.duration === undefined || value.duration === null ? undefined : str(value.duration);
  const effort = SET_EFFORTS.includes(value.effort as SetEffort) ? (value.effort as SetEffort) : undefined;
  const completedAt = validTime(value.completedAt);

  return {
    setNumber, reps, weight, rpe: str(value.rpe), completed,
    ...(duration === undefined ? {} : { duration }), ...(kind === undefined ? {} : { kind }),
    ...(effort === undefined ? {} : { effort }), ...(completedAt === undefined ? {} : { completedAt }),
  };
}

function inferTracking(
  explicit: unknown,
  sets: LoggedSet[],
): NonNullable<ParsedExercise['tracking']> {
  if (explicit === 'duration' || explicit === 'weight-reps') return explicit;
  const hasDurationShape = sets.some((set) => set.duration !== undefined);
  const hasStrengthValue = sets.some((set) => isFilled(set.reps) || isFilled(set.weight));
  return hasDurationShape && !hasStrengthValue ? 'duration' : 'weight-reps';
}

function parseExercises(entries: unknown[], version?: 2): ParsedExercise[] {
  return entries.map((entry, idx) => {
    if (!isRecord(entry)) {
      return { name: str(entry) || `Exercise ${idx + 1}`, sets: [], raw: str(entry) };
    }

    const name = str(entry.Exercise || entry.exercise || entry.name) || `Exercise ${idx + 1}`;
    if (Array.isArray(entry.sets)) {
      const sets = entry.sets.map((set, index) => parseSet(set, index, version));
      return {
        name,
        tracking: inferTracking(entry.tracking, sets),
        sets,
      };
    }

    return {
      name,
      sets: [],
      legacy: {
        sets: str(entry.Sets ?? entry.sets),
        reps: str(entry.Reps ?? entry.reps),
        weight: str(entry.Weight ?? entry.weight),
        duration: str(entry.Duration ?? entry.duration),
        rest: str(entry.Rest ?? entry.rest),
      },
    };
  });
}

/** Writes version 2: new details are optional top-level keys, so the web dashboard can still edit the record. */
export function serializeWorkoutContent(input: Omit<WorkoutContentV2, 'version'> & { session?: SessionDetails }): string {
  const { session, ...content } = input;
  return JSON.stringify({
    version: 2,
    ...content,
    ...(session ? readSessionDetails(session as Record<string, unknown>) : {}),
    exercises: input.exercises.map((exercise) => {
      const tracking = inferTracking(exercise.tracking, exercise.sets);
      return {
        ...exercise,
        tracking,
        sets: exercise.sets.map((set) => {
          if (tracking === 'duration') return { ...set, duration: set.duration ?? '' };
          const { duration: _duration, ...strengthSet } = set;
          return strengthSet;
        }),
      };
    }),
  });
}

export function parseWorkoutContent(content: unknown): ParsedContent {
  if (!content) return { kind: 'exercises', exercises: [] };

  let parsed: unknown = content;
  if (typeof content === 'string') {
    try {
      parsed = JSON.parse(content);
    } catch {
      // Not JSON at all — show it as plain text rather than crashing.
      return { kind: 'text', text: content };
    }
  }

  if (isRecord(parsed) && parsed.version === 2 && Array.isArray(parsed.exercises)) {
    const session = readSessionDetails(parsed);
    return {
      kind: 'exercises',
      version: 2,
      planDayNumber: typeof parsed.planDayNumber === 'number' && Number.isFinite(parsed.planDayNumber) ? parsed.planDayNumber : null,
      exercises: parseExercises(parsed.exercises, 2),
      ...(session ? { session } : {}),
    };
  }

  if (!Array.isArray(parsed)) return { kind: 'text', text: textFor(parsed) };

  return { kind: 'exercises', exercises: parseExercises(parsed) };
}

/**
 * The one number rule, shared with public.workout_number (migration 17): up to 6 digits and 2 decimals,
 * optionally negative (assisted exercises log their assistance as a negative weight). Anything else is null.
 */
export function workoutNumber(value: string): number | null {
  const match = /^\s*(-?\d{1,6}(\.\d{1,2})?)\s*$/.exec(value);
  return match ? Number(match[1]) : null;
}

/** Whole reps from 0 to 10000, as the database stores them. */
export function workoutReps(value: string): number | null {
  const reps = workoutNumber(value);
  return reps !== null && Number.isInteger(reps) && reps >= 0 && reps <= 10000 ? reps : null;
}

/** Σ weight × reps over completed sets with a weight of zero or more and whole reps (the database's rule). */
export function totalVolume(exercises: ParsedExercise[]): number {
  let total = 0;
  for (const ex of exercises) {
    for (const s of ex.sets) {
      const w = workoutNumber(s.weight);
      const r = workoutReps(s.reps);
      if (s.completed && w !== null && w >= 0 && r !== null) total += w * r;
    }
  }
  return Math.round(total);
}

export function countSets(exercises: ParsedExercise[]): number {
  return exercises.reduce((n, ex) => n + ex.sets.filter((s) => s.completed).length, 0);
}

type MetricSet = Pick<LoggedSet, 'reps' | 'weight'> & Partial<Pick<LoggedSet, 'completed'>>;

const isCompletedMetricSet = (set: MetricSet): boolean =>
  set.completed === true || (set.completed === undefined && isFilled(set.reps) && isFilled(set.weight));

export function maxWeightFor(sets: MetricSet[]): number {
  return sets.reduce((max, s) => {
    const w = workoutNumber(s.weight);
    return isCompletedMetricSet(s) && w !== null && w > max ? w : max;
  }, 0);
}

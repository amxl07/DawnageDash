import { SET_EFFORTS, type SessionDetails, type SetEffort } from '@/lib/workout-content';
import { applySetSuggestion, canCompleteSet, type SetSuggestionValues } from './workoutSuggestions';

export type WorkoutSet = {
  id: string;
  reps: string;
  weight: string;
  rpe: string;
  duration: string;
  kind: 'warmup' | 'work';
  completed: boolean;
  /** Local draft intent. Omitted from persisted workout content. */
  explicitFields?: WorkoutSetField[];
  /** Decision 7: the effort chip tapped during rest; absent unless chosen. */
  effort?: SetEffort;
  /** ISO time the set was last completed. */
  completedAt?: string;
};

export type WorkoutSetField = 'reps' | 'weight' | 'rpe' | 'duration';

export type WorkoutExercise = {
  id: string;
  name: string;
  tracking: 'weight-reps' | 'duration';
  sets: WorkoutSet[];
};

export type WorkoutState = {
  title: string;
  exercises: WorkoutExercise[];
  existingLogId: string | null;
  selectedDay: number | null;
  isDirty: boolean;
  /** Decision 7: start, finish and session effort; each absent unless recorded (duration is derived on save). */
  session: SessionDetails;
};

type DraftSetInput = Pick<WorkoutSet, 'reps' | 'weight' | 'rpe'> & Partial<WorkoutSet>;

export type DraftExerciseInput = Pick<WorkoutExercise, 'name'> &
  Partial<Omit<WorkoutExercise, 'name' | 'sets'>> & {
    sets: DraftSetInput[];
  };

export type PlanExerciseInput = {
  id?: string;
  name: string;
  sets: number;
  reps: string;
  duration?: string;
  warmupSets: number;
};

export function createDraftExerciseFromPlan(
  exercise: PlanExerciseInput,
  exerciseIndex = 0,
): WorkoutExercise {
  const id = exercise.id?.trim() || `exercise-${exerciseIndex + 1}`;
  const tracking: WorkoutExercise['tracking'] =
    exercise.duration && !exercise.reps.trim() ? 'duration' : 'weight-reps';

  return {
    id,
    name: exercise.name,
    tracking,
    sets: Array.from({ length: Math.max(1, exercise.sets) }, (_, setIndex) => ({
      id: `${id}-set-${setIndex + 1}`,
      reps: '',
      weight: '',
      rpe: '',
      duration: '',
      kind: setIndex < exercise.warmupSets ? 'warmup' : 'work',
      completed: false,
    })),
  };
}

export function personalRecordSets<T extends { kind?: WorkoutSet['kind'] }>(sets: T[]): T[] {
  return sets.filter((set) => set.kind !== 'warmup');
}

type LoadPayload = {
  title: string;
  exercises: DraftExerciseInput[];
};

export type WorkoutAction =
  | {
      type: 'LOAD_EXISTING_LOG';
      payload: LoadPayload & { logId: string; selectedDay?: number | null; session?: SessionDetails };
    }
  | { type: 'LOAD_DEFAULT_PLAN'; payload: LoadPayload & { day: number } }
  | {
      type: 'RESTORE_DRAFT';
      payload: LoadPayload & { existingLogId: string | null; selectedDay?: number | null; session?: SessionDetails };
    }
  | { type: 'SET_TITLE'; payload: string }
  | {
      type: 'UPDATE_SET';
      payload: {
        exerciseIndex: number;
        setIndex: number;
        field: WorkoutSetField;
        value: string;
      };
    }
  | { type: 'TOGGLE_SET'; payload: { exerciseIndex: number; setIndex: number; at?: string } }
  | {
      type: 'COMPLETE_SET';
      payload: {
        exerciseIndex: number;
        setIndex: number;
        suggestion?: SetSuggestionValues;
        at?: string;
      };
    }
  | { type: 'ADD_SET'; payload: { exerciseIndex: number } }
  | { type: 'REMOVE_SET'; payload: { exerciseIndex: number; setIndex: number } }
  | { type: 'RESTORE_SET'; payload: { exerciseIndex: number; index: number; set: WorkoutSet } }
  | { type: 'ADD_EXERCISE'; payload: { name: string; tracking?: WorkoutExercise['tracking'] } }
  | {
      type: 'REPLACE_EXERCISE';
      payload: { exerciseIndex: number; exercise: DraftExerciseInput };
    }
  | { type: 'SET_EFFORT'; payload: { exerciseIndex: number; setIndex: number; effort: SetEffort | null } }
  | { type: 'START_SESSION'; payload: { at: string } }
  | { type: 'FINISH_SESSION'; payload: { at: string } }
  | { type: 'SET_SESSION_EFFORT'; payload: { value: number | null } }
  | { type: 'ATTACH_PERSISTED_LOG_ID'; payload: string }
  | { type: 'MARK_CLEAN' };

export const initialWorkoutState: WorkoutState = {
  title: '',
  exercises: [],
  existingLogId: null,
  selectedDay: null,
  isDirty: false,
  session: {},
};

/** A set without its completion details, for un-completing. */
function uncompleted({ completedAt: _completedAt, effort: _effort, ...set }: WorkoutSet): WorkoutSet {
  return { ...set, completed: false };
}

function firstAvailableId(prefix: string, usedIds: ReadonlySet<string>): string {
  let suffix = 1;
  while (usedIds.has(`${prefix}-${suffix}`)) suffix += 1;
  return `${prefix}-${suffix}`;
}

export function normalizeDraftExercise(
  exercise: DraftExerciseInput,
  exerciseIndex = 0,
): WorkoutExercise {
  const id = exercise.id?.trim() || `exercise-${exerciseIndex + 1}`;
  const usedSetIds = new Set<string>();
  const sets = exercise.sets.map((set, setIndex) => {
    const fallbackId = `${id}-set-${setIndex + 1}`;
    const preferredId = set.id?.trim();
    const setId = preferredId && !usedSetIds.has(preferredId)
      ? preferredId
      : usedSetIds.has(fallbackId)
        ? firstAvailableId(`${id}-set`, usedSetIds)
        : fallbackId;
    usedSetIds.add(setId);

    const explicitFields = set.explicitFields?.filter(
      (field): field is WorkoutSetField => ['reps', 'weight', 'rpe', 'duration'].includes(field),
    );
    return {
      id: setId,
      reps: set.reps,
      weight: set.weight,
      rpe: set.rpe,
      duration: set.duration ?? '',
      kind: set.kind ?? 'work',
      completed: set.completed ?? Boolean(set.reps.trim() && set.weight.trim()),
      ...(explicitFields?.length ? { explicitFields: [...new Set(explicitFields)] } : {}),
      ...(SET_EFFORTS.includes(set.effort as SetEffort) ? { effort: set.effort } : {}),
      ...(typeof set.completedAt === 'string' && Number.isFinite(Date.parse(set.completedAt)) ? { completedAt: set.completedAt } : {}),
    };
  });

  return {
    id,
    name: exercise.name,
    tracking: exercise.tracking ?? 'weight-reps',
    sets,
  };
}

const withUniqueExerciseId = (
  exercise: WorkoutExercise,
  usedIds: ReadonlySet<string>,
): WorkoutExercise =>
  usedIds.has(exercise.id)
    ? { ...exercise, id: firstAvailableId(exercise.id, usedIds) }
    : exercise;

const normalizeExercises = (exercises: DraftExerciseInput[]): WorkoutExercise[] => {
  const usedIds = new Set<string>();
  return exercises.map((exercise, index) => {
    const normalized = withUniqueExerciseId(normalizeDraftExercise(exercise, index), usedIds);
    usedIds.add(normalized.id);
    return normalized;
  });
};

function updateExercise(
  state: WorkoutState,
  exerciseIndex: number,
  update: (exercise: WorkoutExercise) => WorkoutExercise,
): WorkoutExercise[] {
  return state.exercises.map((exercise, index) =>
    index === exerciseIndex ? update(exercise) : exercise,
  );
}

export function workoutReducer(state: WorkoutState, action: WorkoutAction): WorkoutState {
  switch (action.type) {
    case 'LOAD_EXISTING_LOG':
      return {
        ...state,
        title: action.payload.title,
        exercises: normalizeExercises(action.payload.exercises),
        existingLogId: action.payload.logId,
        selectedDay: action.payload.selectedDay ?? null,
        isDirty: false,
        session: action.payload.session ?? {},
      };
    case 'LOAD_DEFAULT_PLAN':
      return {
        ...state,
        title: action.payload.title,
        exercises: normalizeExercises(action.payload.exercises),
        existingLogId: null,
        selectedDay: action.payload.day,
        isDirty: false,
      };
    case 'RESTORE_DRAFT':
      return {
        ...state,
        title: action.payload.title,
        exercises: normalizeExercises(action.payload.exercises),
        existingLogId: action.payload.existingLogId,
        selectedDay: action.payload.selectedDay ?? null,
        isDirty: true,
        session: action.payload.session ?? {},
      };
    case 'SET_TITLE':
      return { ...state, title: action.payload, isDirty: true };
    case 'UPDATE_SET':
      return {
        ...state,
        exercises: updateExercise(state, action.payload.exerciseIndex, (exercise) => ({
          ...exercise,
          sets: exercise.sets.map((set, index) =>
            index === action.payload.setIndex
              ? {
                  ...set,
                  [action.payload.field]: action.payload.value,
                  explicitFields: [...new Set([...(set.explicitFields ?? []), action.payload.field])],
                }
              : set,
          ),
        })),
        isDirty: true,
      };
    case 'TOGGLE_SET':
      return {
        ...state,
        exercises: updateExercise(state, action.payload.exerciseIndex, (exercise) => ({
          ...exercise,
          sets: exercise.sets.map((set, index) =>
            index !== action.payload.setIndex ? set
              : set.completed ? uncompleted(set)
                : { ...set, completed: true, ...(action.payload.at ? { completedAt: action.payload.at } : {}) },
          ),
        })),
        isDirty: true,
      };
    case 'COMPLETE_SET': {
      const exercise = state.exercises[action.payload.exerciseIndex];
      const set = exercise?.sets[action.payload.setIndex];
      if (!exercise || !set || set.completed) return state;
      const completed = applySetSuggestion(set, action.payload.suggestion);
      if (!canCompleteSet(exercise.tracking, completed)) return state;
      return {
        ...state,
        exercises: updateExercise(state, action.payload.exerciseIndex, (entry) => ({
          ...entry,
          sets: entry.sets.map((candidate, index) =>
            index === action.payload.setIndex ? { ...completed, completed: true, ...(action.payload.at ? { completedAt: action.payload.at } : {}) } : candidate,
          ),
        })),
        isDirty: true,
      };
    }
    case 'SET_EFFORT': {
      const set = state.exercises[action.payload.exerciseIndex]?.sets[action.payload.setIndex];
      if (!set?.completed || (set.effort ?? null) === action.payload.effort) return state;
      const { effort: _effort, ...rest } = set;
      const next: WorkoutSet = action.payload.effort ? { ...rest, effort: action.payload.effort } : rest;
      return {
        ...state,
        exercises: updateExercise(state, action.payload.exerciseIndex, (exercise) => ({
          ...exercise,
          sets: exercise.sets.map((candidate, index) => (index === action.payload.setIndex ? next : candidate)),
        })),
        isDirty: true,
      };
    }
    // Starting is not an edit: opening the logger must not create a draft or a leave prompt on its own.
    case 'START_SESSION':
      return state.session.startedAt ? state : { ...state, session: { ...state.session, startedAt: action.payload.at } };
    // Only a session that has a start can finish; an old log opened later is never back-dated.
    case 'FINISH_SESSION':
      return !state.session.startedAt || state.session.finishedAt ? state : { ...state, session: { ...state.session, finishedAt: action.payload.at } };
    case 'SET_SESSION_EFFORT': {
      const { value } = action.payload;
      if (value !== null && !(Number.isInteger(value) && value >= 1 && value <= 10)) return state;
      if ((state.session.sessionEffort ?? null) === value) return state;
      const { sessionEffort: _sessionEffort, ...session } = state.session;
      return { ...state, session: value === null ? session : { ...session, sessionEffort: value }, isDirty: true };
    }
    case 'ADD_SET':
      return {
        ...state,
        exercises: updateExercise(state, action.payload.exerciseIndex, (exercise) => {
          const usedIds = new Set(exercise.sets.map((set) => set.id));
          const id = firstAvailableId(`${exercise.id}-set`, usedIds);
          return {
            ...exercise,
            sets: [
              ...exercise.sets,
              {
                id,
                reps: '',
                weight: '',
                rpe: '',
                duration: '',
                kind: 'work',
                completed: false,
              },
            ],
          };
        }),
        isDirty: true,
      };
    case 'REMOVE_SET':
      return {
        ...state,
        exercises: updateExercise(state, action.payload.exerciseIndex, (exercise) => ({
          ...exercise,
          sets: exercise.sets.filter((_, index) => index !== action.payload.setIndex),
        })),
        isDirty: true,
      };
    case 'RESTORE_SET':
      return {
        ...state,
        exercises: updateExercise(state, action.payload.exerciseIndex, (exercise) => {
          if (exercise.sets.some((set) => set.id === action.payload.set.id)) return exercise;
          const index = Math.max(0, Math.min(exercise.sets.length, action.payload.index));
          return { ...exercise, sets: [...exercise.sets.slice(0, index), { ...action.payload.set }, ...exercise.sets.slice(index)] };
        }),
        isDirty: true,
      };
    case 'ADD_EXERCISE': {
      const usedIds = new Set(state.exercises.map((exercise) => exercise.id));
      const id = firstAvailableId('custom', usedIds);
      return {
        ...state,
        exercises: [
          ...state.exercises,
          {
            id,
            name: action.payload.name,
            tracking: action.payload.tracking ?? 'weight-reps',
            sets: [
              {
                id: `${id}-set-1`,
                reps: '',
                weight: '',
                rpe: '',
                duration: '',
                kind: 'work',
                completed: false,
              },
            ],
          },
        ],
        isDirty: true,
      };
    }
    case 'REPLACE_EXERCISE':
      return {
        ...state,
        exercises: state.exercises.map((exercise, index) => {
          if (index !== action.payload.exerciseIndex) return exercise;
          const usedIds = new Set(
            state.exercises
              .filter((_, otherIndex) => otherIndex !== action.payload.exerciseIndex)
              .map((otherExercise) => otherExercise.id),
          );
          return withUniqueExerciseId(
            normalizeDraftExercise(action.payload.exercise, index),
            usedIds,
          );
        }),
        isDirty: true,
      };
    case 'ATTACH_PERSISTED_LOG_ID':
      return { ...state, existingLogId: action.payload };
    case 'MARK_CLEAN':
      return { ...state, isDirty: false };
    default:
      return state;
  }
}

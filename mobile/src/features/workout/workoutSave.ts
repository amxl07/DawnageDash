import {
  workoutReducer,
  type WorkoutAction,
  type WorkoutExercise,
  type WorkoutState,
} from './workoutReducer';
import { serializeWorkoutContent, type SessionDetails } from '@/lib/workout-content';

export type WorkoutEditAction = Extract<
  WorkoutAction,
  {
    type:
      | 'LOAD_DEFAULT_PLAN'
      | 'SET_TITLE'
      | 'UPDATE_SET'
      | 'TOGGLE_SET'
      | 'COMPLETE_SET'
      | 'ADD_SET'
      | 'REMOVE_SET'
      | 'RESTORE_SET'
      | 'ADD_EXERCISE'
      | 'REPLACE_EXERCISE'
      | 'SET_EFFORT'
      | 'SET_SESSION_EFFORT';
  }
>;

export type WorkoutEditSnapshot = {
  generation: number;
  state: WorkoutState;
};

const MAX_DURATION_SECONDS = 12 * 60 * 60;

/**
 * The session keys to store (decision 7, Ruling 2): duration is finish − start in whole seconds, kept only
 * between 1 s and 12 h; a stored duration without both times (older content) is kept as it was.
 */
export function sessionForSave(session: SessionDetails): SessionDetails | undefined {
  const { startedAt, finishedAt, sessionEffort } = session;
  const elapsed = startedAt && finishedAt ? Math.round((Date.parse(finishedAt) - Date.parse(startedAt)) / 1000) : null;
  const durationSeconds = elapsed === null ? session.durationSeconds : elapsed >= 1 && elapsed <= MAX_DURATION_SECONDS ? elapsed : undefined;
  const details = { startedAt, finishedAt, durationSeconds, sessionEffort };
  const present = Object.fromEntries(Object.entries(details).filter(([, value]) => value !== undefined)) as SessionDetails;
  return Object.keys(present).length ? present : undefined;
}

export function serializeWorkoutExercises(
  exercises: WorkoutExercise[],
  selectedDay: number | null,
  session: SessionDetails = {},
): string {
  const details = sessionForSave(session);
  return serializeWorkoutContent({
    ...(details ? { session: details } : {}),
    planDayNumber: selectedDay,
    exercises: exercises.map((exercise) => ({
      name: exercise.name,
      tracking: exercise.tracking,
      sets: exercise.sets.map(({ id: _id, explicitFields: _explicitFields, ...set }, index) => ({
        ...set,
        setNumber: index + 1,
      })),
    })),
  });
}

type SaveLock = { current: boolean };

export function acquireWorkoutSave(lock: SaveLock): boolean {
  if (lock.current) return false;
  lock.current = true;
  return true;
}

export function releaseWorkoutSave(lock: SaveLock): void {
  lock.current = false;
}

/** Mirrors a user edit into a ref before React schedules the reducer render. */
export function applyWorkoutEdit(
  current: WorkoutEditSnapshot,
  action: WorkoutEditAction,
): WorkoutEditSnapshot {
  const nextState = workoutReducer(current.state, action);
  if (nextState === current.state) return current;
  return {
    generation: current.generation + 1,
    state: nextState.isDirty ? nextState : { ...nextState, isDirty: true },
  };
}

/** Adopts a confirmed row identity without disguising it as a user edit. */
export function attachPersistedWorkoutId(
  current: WorkoutEditSnapshot,
  logId: string,
): WorkoutEditSnapshot {
  return {
    generation: current.generation,
    state: workoutReducer(current.state, {
      type: 'ATTACH_PERSISTED_LOG_ID',
      payload: logId,
    }),
  };
}

type FinalizeOptions = {
  savedGeneration: number;
  getCurrentGeneration: () => number;
  clearDraft: () => Promise<boolean>;
  repersistLatestDraft: () => Promise<boolean>;
};

async function repersistStableDraft(
  getCurrentGeneration: () => number,
  repersistLatestDraft: () => Promise<boolean>,
): Promise<boolean> {
  let persistedGeneration: number;
  do {
    persistedGeneration = getCurrentGeneration();
    if (!(await repersistLatestDraft())) return false;
  } while (getCurrentGeneration() !== persistedGeneration);
  return true;
}

/** Runs a draft mutation before leaving and never exits on an unconfirmed mutation. */
export async function runDraftMutationBeforeExit(
  mutateDraft: () => Promise<boolean>,
  exit: () => void,
): Promise<boolean> {
  const confirmed = await mutateDraft();
  if (confirmed) exit();
  return confirmed;
}

/** Clears only an unchanged submitted snapshot and repairs an edit racing the clear. */
export async function finalizeWorkoutSave({
  savedGeneration,
  getCurrentGeneration,
  clearDraft,
  repersistLatestDraft,
}: FinalizeOptions): Promise<
  'finalized' | 'edited' | 'cleanup-failed' | 'draft-persistence-failed'
> {
  if (getCurrentGeneration() !== savedGeneration) {
    const persisted = await repersistStableDraft(getCurrentGeneration, repersistLatestDraft);
    return persisted ? 'edited' : 'draft-persistence-failed';
  }

  const cleared = await clearDraft();
  if (!cleared) {
    const persisted = await repersistStableDraft(getCurrentGeneration, repersistLatestDraft);
    return persisted ? 'cleanup-failed' : 'draft-persistence-failed';
  }

  if (getCurrentGeneration() !== savedGeneration) {
    const persisted = await repersistStableDraft(getCurrentGeneration, repersistLatestDraft);
    return persisted ? 'edited' : 'draft-persistence-failed';
  }

  return 'finalized';
}

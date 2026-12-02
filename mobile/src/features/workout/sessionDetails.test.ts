import { parseWorkoutContent } from '@/lib/workout-content';
import { exercisesFromContent } from './useWorkoutSession';
import { initialWorkoutState, workoutReducer, type WorkoutExercise, type WorkoutState } from './workoutReducer';
import { serializeWorkoutExercises, sessionForSave } from './workoutSave';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined } }));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));

const T0 = '2026-12-02T08:00:00.000Z';
const T1 = '2026-12-02T08:05:00.000Z';
const squat: WorkoutExercise = { id: 'squat', name: 'Squat', tracking: 'weight-reps', sets: [
  { id: 's1', reps: '8', weight: '60', rpe: '', duration: '', kind: 'work', completed: false },
  { id: 's2', reps: '8', weight: '60', rpe: '', duration: '', kind: 'work', completed: false },
] };
const loaded: WorkoutState = { ...initialWorkoutState, title: 'Day 1', exercises: [squat], selectedDay: 1 };
const set = (state: WorkoutState, index = 0) => state.exercises[0].sets[index];

test('completing stamps completedAt; un-completing clears it and effort', () => {
  let state = workoutReducer(loaded, { type: 'COMPLETE_SET', payload: { exerciseIndex: 0, setIndex: 0, at: T0 } });
  expect(set(state)).toEqual(expect.objectContaining({ completed: true, completedAt: T0 }));
  state = workoutReducer(state, { type: 'SET_EFFORT', payload: { exerciseIndex: 0, setIndex: 0, effort: 'hard' } });
  expect(set(state).effort).toBe('hard');
  state = workoutReducer(state, { type: 'TOGGLE_SET', payload: { exerciseIndex: 0, setIndex: 0 } });
  expect(set(state).completed).toBe(false);
  expect(set(state)).not.toHaveProperty('completedAt');
  expect(set(state)).not.toHaveProperty('effort');
  state = workoutReducer(state, { type: 'TOGGLE_SET', payload: { exerciseIndex: 0, setIndex: 0, at: T1 } });
  expect(set(state)).toEqual(expect.objectContaining({ completed: true, completedAt: T1 }));
});

test('SET_EFFORT sets and clears, only on completed sets', () => {
  expect(workoutReducer(loaded, { type: 'SET_EFFORT', payload: { exerciseIndex: 0, setIndex: 1, effort: 'easy' } })).toBe(loaded);
  let state = workoutReducer(loaded, { type: 'COMPLETE_SET', payload: { exerciseIndex: 0, setIndex: 1, at: T0 } });
  state = workoutReducer(state, { type: 'SET_EFFORT', payload: { exerciseIndex: 0, setIndex: 1, effort: 'max' } });
  expect(set(state, 1).effort).toBe('max');
  state = workoutReducer(state, { type: 'SET_EFFORT', payload: { exerciseIndex: 0, setIndex: 1, effort: null } });
  expect(set(state, 1)).not.toHaveProperty('effort');
});

test('START_SESSION and FINISH_SESSION never overwrite, and starting is not an edit', () => {
  expect(workoutReducer(loaded, { type: 'FINISH_SESSION', payload: { at: T1 } })).toBe(loaded);
  let state = workoutReducer(loaded, { type: 'START_SESSION', payload: { at: T0 } });
  expect(state.session).toEqual({ startedAt: T0 });
  expect(state.isDirty).toBe(false);
  expect(workoutReducer(state, { type: 'START_SESSION', payload: { at: T1 } })).toBe(state);
  state = workoutReducer(state, { type: 'FINISH_SESSION', payload: { at: T1 } });
  expect(workoutReducer(state, { type: 'FINISH_SESSION', payload: { at: '2026-12-02T09:00:00.000Z' } })).toBe(state);
  expect(state.session).toEqual({ startedAt: T0, finishedAt: T1 });
});

test('session effort is 1–10 or nothing', () => {
  const state = workoutReducer(loaded, { type: 'SET_SESSION_EFFORT', payload: { value: 8 } });
  expect(state.session.sessionEffort).toBe(8);
  expect(workoutReducer(state, { type: 'SET_SESSION_EFFORT', payload: { value: 11 } })).toBe(state);
  expect(workoutReducer(state, { type: 'SET_SESSION_EFFORT', payload: { value: null } }).session).not.toHaveProperty('sessionEffort');
});

test('duration only within 1 s–12 h', () => {
  expect(sessionForSave({ startedAt: T0, finishedAt: T1 })).toEqual({ startedAt: T0, finishedAt: T1, durationSeconds: 300 });
  expect(sessionForSave({ startedAt: T0, finishedAt: T0 })).toEqual({ startedAt: T0, finishedAt: T0 });
  expect(sessionForSave({ startedAt: T0, finishedAt: '2026-12-02T20:00:01.000Z' })).not.toHaveProperty('durationSeconds');
  expect(sessionForSave({ startedAt: T1, finishedAt: T0 })).not.toHaveProperty('durationSeconds');
  expect(sessionForSave({ durationSeconds: 1800 })).toEqual({ durationSeconds: 1800 });
  expect(sessionForSave({})).toBeUndefined();
});

test('serialize is stable across re-saves and round-trips through the logger', () => {
  let state = workoutReducer(loaded, { type: 'START_SESSION', payload: { at: T0 } });
  state = workoutReducer(state, { type: 'COMPLETE_SET', payload: { exerciseIndex: 0, setIndex: 0, at: T0 } });
  state = workoutReducer(state, { type: 'SET_EFFORT', payload: { exerciseIndex: 0, setIndex: 0, effort: 'good' } });
  state = workoutReducer(state, { type: 'FINISH_SESSION', payload: { at: T1 } });
  state = workoutReducer(state, { type: 'SET_SESSION_EFFORT', payload: { value: 7 } });
  const first = serializeWorkoutExercises(state.exercises, state.selectedDay, state.session);
  const edited = workoutReducer(state, { type: 'SET_TITLE', payload: 'Renamed' });
  expect(serializeWorkoutExercises(edited.exercises, edited.selectedDay, edited.session)).toBe(first);
  const parsed = parseWorkoutContent(first);
  expect(parsed.kind === 'exercises' && parsed.session).toEqual({ startedAt: T0, finishedAt: T1, durationSeconds: 300, sessionEffort: 7 });
  const reloaded = exercisesFromContent(first);
  expect(reloaded.session).toEqual({ startedAt: T0, finishedAt: T1, durationSeconds: 300, sessionEffort: 7 });
  expect(reloaded.exercises[0].sets[0]).toEqual(expect.objectContaining({ effort: 'good', completedAt: T0 }));
  const again = workoutReducer(initialWorkoutState, { type: 'LOAD_EXISTING_LOG', payload: { logId: 'l1', title: 'Day 1', exercises: reloaded.exercises, selectedDay: reloaded.day, session: reloaded.session } });
  expect(JSON.parse(serializeWorkoutExercises(again.exercises, again.selectedDay, again.session))).toEqual(JSON.parse(first));
});

test('existing logs are never back-dated', () => {
  const old = serializeWorkoutExercises(loaded.exercises, 1);
  const reloaded = exercisesFromContent(old);
  expect(reloaded.session).toBeUndefined();
  const state = workoutReducer(initialWorkoutState, { type: 'LOAD_EXISTING_LOG', payload: { logId: 'l1', title: 'Day 1', exercises: reloaded.exercises, selectedDay: 1 } });
  expect(state.session).toEqual({});
  expect(workoutReducer(state, { type: 'FINISH_SESSION', payload: { at: T1 } })).toBe(state);
  expect(JSON.parse(serializeWorkoutExercises(state.exercises, 1, state.session))).not.toHaveProperty('startedAt');
});

test('a restored draft keeps its session and set details', () => {
  const draftSets = [{ ...squat.sets[0], completed: true, completedAt: T0, effort: 'easy' as const }, { ...squat.sets[1], effort: 'bogus' as never }];
  const state = workoutReducer(initialWorkoutState, { type: 'RESTORE_DRAFT', payload: { title: 'Day 1', exercises: [{ ...squat, sets: draftSets }], existingLogId: null, session: { startedAt: T0 } } });
  expect(state.session).toEqual({ startedAt: T0 });
  expect(set(state)).toEqual(expect.objectContaining({ completedAt: T0, effort: 'easy' }));
  expect(set(state, 1)).not.toHaveProperty('effort');
});

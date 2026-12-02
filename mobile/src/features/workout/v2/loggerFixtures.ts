import type { WorkoutExercise } from '../workoutReducer';
import type { HistoricalExercise } from '../workoutSuggestions';
import { lastTimeText, setViews } from './loggerModel';
import type { LoggerDockProps, LoggerViewProps } from './LoggerView';

const noop = () => undefined;

/** The prototype's Back squat (inventory §1.7): a warm-up, two done work sets, the third current. */
const squat: WorkoutExercise = { id: 'squat', name: 'Back squat', tracking: 'weight-reps', sets: [
  { id: 'w', reps: '8', weight: '30', rpe: '', duration: '', kind: 'warmup', completed: true },
  { id: 's1', reps: '8', weight: '60', rpe: '', duration: '', kind: 'work', completed: true },
  { id: 's2', reps: '8', weight: '62.5', rpe: '', duration: '', kind: 'work', completed: true, effort: 'hard' },
  { id: 's3', reps: '', weight: '', rpe: '', duration: '', kind: 'work', completed: false },
  { id: 's4', reps: '', weight: '', rpe: '', duration: '', kind: 'work', completed: false },
] };
const history: HistoricalExercise[] = [{ date: '2026-11-25', tracking: 'weight-reps', sets: [
  { setNumber: 1, reps: '8', weight: '60', rpe: '', completed: true },
  { setNumber: 2, reps: '8', weight: '60', rpe: '', completed: true },
  { setNumber: 3, reps: '7', weight: '60', rpe: '', completed: true },
] }];

export const loggerFixture: LoggerViewProps = {
  title: 'Day 3 — Lower', elapsed: '19:02', exerciseNumber: 1, exerciseCount: 6, doneSets: 3, totalSets: 20,
  exercise: { name: 'Back squat', target: '4 × 8 · rest 90 s', lastTime: lastTimeText(history), timed: false, notes: true, demo: false },
  sets: setViews(squat, history, undefined), status: null, timer: null, canPrev: false, canNext: true,
  onClose: noop, onOverview: noop, onAddExercise: noop, onPrev: noop, onNext: noop, onEdit: noop, onCheck: noop, onAddSet: noop, onRemoveSet: noop,
  onPlates: noop, onOptions: noop, onNotes: noop, onDemo: noop, onTimer: noop, onFinish: noop,
};

export const dockFixture: LoggerDockProps = {
  effort: { setLabel: 'set 2', value: 'hard' }, rest: { clock: '1:29', paused: false, ready: false, nextSet: 'set 3' }, undo: false,
  onEffort: noop, onRestToggle: noop, onRestLess: noop, onRestMore: noop, onRestSkip: noop, onUndo: noop,
};

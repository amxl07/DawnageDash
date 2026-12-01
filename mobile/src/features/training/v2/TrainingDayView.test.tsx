import { act, create } from 'react-test-renderer';

import type { PlanExercise } from '@/hooks/usePlans';
import { TrainingDayFooter, TrainingDayView, type TrainingDayViewProps } from './TrainingDayView';

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));

const exercise = (name: string, values: Partial<PlanExercise> = {}): PlanExercise => ({ name, sets: 4, reps: '8', warmupSets: 1, substitutions: [], ...values });
const base: TrainingDayViewProps = {
  day: { title: 'Day 3 — Full body', notes: 'Keep every rep controlled today.', exercises: [exercise('Back squat'), exercise('Bench press', { warmupSets: 2 }), exercise('Plank', { warmupSets: 0, reps: '', duration: '45 sec', sets: 3 })], state: 'next' },
  coachName: 'Riya Shah', onBack: jest.fn(), onShowExercise: jest.fn(),
};
const render = (element: React.ReactElement) => {
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(element); });
  return tree;
};
const texts = (tree: ReturnType<typeof create>) => [...new Set(tree.root.findAll((node) => typeof node.props.children === 'string').map((node) => node.props.children as string))];

it('lists exercises with work sets and warm-ups', () => {
  const onShowExercise = jest.fn();
  const tree = render(<TrainingDayView {...base} onShowExercise={onShowExercise} />);
  expect(texts(tree)).toEqual(expect.arrayContaining(['YOUR PLAN', 'Day 3 — Full body', '01', '3 × 8 · 1 warm-up set', '2 × 8 · 2 warm-up sets', '3 × 45 sec']));
  act(() => tree.root.findAll((node) => node.props.accessibilityLabel === 'Back squat, 3 × 8 · 1 warm-up set' && typeof node.props.onPress === 'function')[0].props.onPress());
  expect(onShowExercise).toHaveBeenCalledWith(base.day!.exercises[0]);
});

it('long exercise names wrap', () => {
  const long = 'Single-arm dumbbell Romanian deadlift with a three-second lowering phase';
  const tree = render(<TrainingDayView {...base} day={{ ...base.day!, exercises: [exercise(long)] }} />);
  expect(tree.root.findAll((node) => node.props.children === long).every((node) => node.props.numberOfLines === undefined)).toBe(true);
});

it('shows the coach\'s day note only when the day has notes', () => {
  expect(texts(render(<TrainingDayView {...base} />))).toEqual(expect.arrayContaining(['RIYA’S NOTE', 'Keep every rep controlled today.']));
  expect(texts(render(<TrainingDayView {...base} coachName={null} />))).toContain('COACH’S NOTE');
  expect(texts(render(<TrainingDayView {...base} day={{ ...base.day!, notes: null }} />)).some((text) => text.endsWith('NOTE'))).toBe(false);
});

it('the footer follows the day state', () => {
  const label = (state: TrainingDayViewProps['day'] extends infer D ? D extends { state: infer S } ? S : never : never) =>
    texts(render(<TrainingDayFooter state={state} onStart={jest.fn()} />));
  expect(label('next')).toContain('Start session');
  expect(label('later')).toContain('Start session');
  expect(label('active')).toContain('Continue session');
  expect(label('done')).toContain('Repeat session');
});

it('a day missing from the plan explains and offers Back', () => {
  const onBack = jest.fn();
  const tree = render(<TrainingDayView {...base} day={null} onBack={onBack} />);
  expect(texts(tree)).toEqual(expect.arrayContaining(['This session isn’t in your plan anymore.', 'Your coach may have changed your plan.']));
  act(() => tree.root.findAll((node) => node.props.accessibilityLabel === 'Back to plan' && typeof node.props.onPress === 'function')[0].props.onPress());
  expect(onBack).toHaveBeenCalled();
});

it('template days have no Start', () => {
  expect(render(<TrainingDayFooter state="preview" onStart={jest.fn()} />).toJSON()).toBeNull();
});

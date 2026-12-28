import { act, create } from 'react-test-renderer';

import { PlanView, type PlanDayItem, type PlanViewProps } from './PlanView';
import { TrainingScreenV2 } from './TrainingScreenV2';

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }), useFocusEffect: () => undefined }));
jest.mock('expo-router/react-navigation', () => ({ useScrollToTop: () => undefined }));
jest.mock('@/hooks/useCoach', () => ({ useCoach: () => ({ data: { kind: 'assigned', coach: { full_name: 'Riya Shah' } } }) }));
jest.mock('@/features/running/useRunning', () => ({ useRunning: () => ({ state: 'none', plan: null, refresh: () => undefined }) }));
jest.mock('@/features/training/useTrainingPlanModel', () => ({
  useTrainingPlanModel: () => ({ phase: 'ready', source: 'user', pointer: null, days: [], statusOf: () => 'unknown', focusedDay: undefined, provenance: { hasChanged: false, updatedAt: null }, notes: { training: null, cardio: null, steps: null }, errors: [], startDay: jest.fn() }),
}));

const day = (number: number, state: PlanDayItem['state'], extra: Partial<PlanDayItem> = {}): PlanDayItem =>
  ({ key: `d${number}`, number, title: `Day ${number} — Upper`, meta: '6 exercises', state, onOpen: jest.fn(), onStart: jest.fn(), ...extra });
const base: PlanViewProps = { state: { kind: 'ready' }, refreshErrors: [], changedNote: null, templateNote: false, resume: null, days: [], notes: { training: null, cardio: null, steps: null, coachName: 'Riya Shah' } };
const render = (props: Partial<PlanViewProps>) => {
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<PlanView {...base} {...props} />); });
  return tree;
};
const texts = (tree: ReturnType<typeof create>) => [...new Set(tree.root.findAll((node) => typeof node.props.children === 'string').map((node) => node.props.children as string))];
const button = (tree: ReturnType<typeof create>, label: string) => tree.root.findAll((node) => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function')[0];

it('a logged day shows a check and Logged this week', () => {
  const tree = render({ days: [day(1, 'done')] });
  expect(texts(tree)).toContain('Logged this week');
  expect(button(tree, 'Start Day 1')).toBeUndefined();
});

it('the next day shows Up next and a Start named for the day', () => {
  const onStart = jest.fn();
  const tree = render({ days: [day(3, 'next', { onStart })] });
  expect(texts(tree)).toEqual(expect.arrayContaining(['Up next', '3']));
  act(() => button(tree, 'Start Day 3').props.onPress());
  expect(onStart).toHaveBeenCalled();
});

it('an active session shows the resume banner and Continue', () => {
  const onPress = jest.fn();
  const tree = render({ days: [day(2, 'active')], resume: { title: 'Day 2 — Upper', onPress } });
  expect(texts(tree)).toEqual(expect.arrayContaining(['Your session is still here', 'In progress']));
  act(() => button(tree, 'Continue your session, Day 2 — Upper').props.onPress());
  expect(onPress).toHaveBeenCalled();
  expect(button(tree, 'Continue Day 2')).toBeDefined();
});

it('later days say Later this week and still open their detail', () => {
  const onOpen = jest.fn();
  const tree = render({ days: [day(4, 'later', { onOpen })] });
  expect(texts(tree)).toContain('Later this week');
  act(() => button(tree, 'Day 4 — Upper, 6 exercises, later this week').props.onPress());
  expect(onOpen).toHaveBeenCalled();
});

it('template plans show Preview and no Start', () => {
  const tree = render({ days: [day(1, 'preview')], templateNote: true });
  expect(texts(tree)).toContain('Preview');
  expect(button(tree, 'Start Day 1')).toBeUndefined();
  expect(texts(tree).some((text) => text.startsWith('Preview these exercises.'))).toBe(true);
});

it('a day with no exercises says so', () => {
  expect(texts(render({ days: [day(5, 'later', { meta: 'No exercises listed' })] }))).toContain('No exercises listed');
});

it('the changed-plan line shows only after a coach change', () => {
  expect(texts(render({ changedNote: 'Coach updated your plan 3 days ago' }))).toContain('Coach updated your plan 3 days ago');
  expect(texts(render({})).some((text) => text.startsWith('Coach updated'))).toBe(false);
});

it('loading, empty and error states', () => {
  const onRetry = jest.fn();
  expect(render({ state: { kind: 'loading' } }).root.findAll((node) => node.props.accessibilityElementsHidden === true).length).toBeGreaterThan(0);
  expect(texts(render({ state: { kind: 'empty' } }))).toEqual(expect.arrayContaining(['Your plan comes next.', 'Your training plan will appear here when it is assigned.']));
  const error = render({ state: { kind: 'error', title: 'Training plan didn’t load', message: 'Retry to load your training plan.', onRetry } });
  act(() => button(error, 'Try again').props.onPress());
  expect(onRetry).toHaveBeenCalled();
});

it('coach notes show cardio and steps', () => {
  const tree = render({ notes: { training: 'Controlled reps.', cardio: '20 min walk', steps: '8,000 a day', coachName: 'Riya Shah' } });
  expect(texts(tree)).toEqual(expect.arrayContaining(['Coach notes', 'Controlled reps.', 'Cardio', '20 min walk', 'Steps', '8,000 a day']));
});

it('switches between Plan and History and reports the view', () => {
  const onViewChange = jest.fn();
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<TrainingScreenV2 initialView="plan" onViewChange={onViewChange} />); });
  expect(texts(tree)).toEqual(expect.arrayContaining(['Training', 'Assigned by Riya', 'Coach assigned']));
  act(() => button(tree, 'History').props.onPress());
  expect(onViewChange).toHaveBeenCalledWith('history');
});

it('a plan with no days says so', () => {
  expect(texts(render({ days: [] }))).toContain('No sessions in this plan');
});

it('the Start button reaches the 48pt Android minimum', () => {
  const start = button(render({ days: [day(3, 'next')] }), 'Start Day 3');
  expect(36 + 2 * (start.props.hitSlop ?? 0)).toBeGreaterThanOrEqual(48);
});

import { act, create } from 'react-test-renderer';

import { logSummary } from '../history-model';
import { WorkoutSummaryView, type WorkoutSummaryViewProps } from './WorkoutSummaryView';

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));

const content = JSON.stringify({ version: 2, planDayNumber: 2, exercises: [
  { name: 'Back squat', tracking: 'weight-reps', sets: [1, 2, 3, 4].map((n) => ({ setNumber: n, weight: '100', reps: '5', rpe: '', completed: true })) },
  { name: 'Leg curl', tracking: 'weight-reps', sets: [1, 2, 3].map((n) => ({ setNumber: n, weight: '40', reps: '12', rpe: '', completed: n < 3 })) },
] });
const ready: WorkoutSummaryViewProps['state'] = { kind: 'ready', title: 'Day 2 — Lower', date: '2026-12-01', summary: logSummary(content) };
const render = (props: Partial<WorkoutSummaryViewProps>) => {
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<WorkoutSummaryView state={ready} onBack={jest.fn()} onEdit={jest.fn()} {...props} />); });
  return tree;
};
const texts = (tree: ReturnType<typeof create>) => [...new Set(tree.root.findAll((node) => typeof node.props.children === 'string').map((node) => node.props.children as string))];

it('shows sets and volume, with no duration or effort yet', () => {
  const tree = render({});
  expect(texts(tree)).toEqual(expect.arrayContaining(['WORKOUT SUMMARY', 'Day 2 — Lower', 'COMPLETED · 1 DECEMBER', 'Sets done', '6', 'Volume · kg', '2,960']));
  expect(texts(tree)).not.toContain('Duration');
  expect(texts(tree)).not.toContain('Session effort');
});

it('lists each exercise with done of total sets', () => {
  expect(texts(render({}))).toEqual(expect.arrayContaining(['01', 'Back squat', '4 of 4 sets', '02', 'Leg curl', '2 of 3 sets']));
});

it('Edit workout opens the logger for that log', () => {
  const onEdit = jest.fn();
  const tree = render({ onEdit });
  act(() => tree.root.findAll((node) => node.props.accessibilityLabel === 'Edit workout' && typeof node.props.onPress === 'function')[0].props.onPress());
  expect(onEdit).toHaveBeenCalled();
});

it('a missing log explains and offers Back', () => {
  const onBack = jest.fn();
  const tree = render({ state: { kind: 'missing' }, onBack });
  expect(texts(tree)).toEqual(expect.arrayContaining(['This workout isn’t available.', 'It may have been deleted.']));
  act(() => tree.root.findAll((node) => node.props.accessibilityLabel === 'Back to history' && typeof node.props.onPress === 'function')[0].props.onPress());
  expect(onBack).toHaveBeenCalled();
});

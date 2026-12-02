import * as WebBrowser from 'expo-web-browser';
import { act, create } from 'react-test-renderer';

import type { PlanExercise } from '@/hooks/usePlans';
import { ExerciseSheet } from './ExerciseSheet';

jest.mock('@gorhom/bottom-sheet', () => {
  const React = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const Modal = React.forwardRef(({ children, handleComponent: Handle }: Record<string, any>, ref: any) => {
    React.useImperativeHandle(ref, () => ({ present: jest.fn(), dismiss: jest.fn() }));
    return React.createElement(View, null, Handle ? React.createElement(Handle, {}) : null, children);
  });
  Modal.displayName = 'MockModal';
  return { BottomSheetModal: Modal, BottomSheetBackdrop: View, BottomSheetScrollView: View, useBottomSheetTimingConfigs: (config: unknown) => config };
});
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

const squat: PlanExercise = { name: 'Back squat', sets: 4, reps: '8', warmupSets: 1, restSeconds: 90, notes: 'Brace before every rep.', videoLink: 'https://video.example.com/squat', substitutions: [{ name: 'Goblet squat', sets: 3, reps: '10', warmupSets: 0, substitutions: [] }] };
const render = (exercise: PlanExercise) => {
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<ExerciseSheet exercise={exercise} coachName="Riya Shah" onClose={jest.fn()} />); });
  return tree;
};
const texts = (tree: ReturnType<typeof create>) => [...new Set(tree.root.findAll((node) => typeof node.props.children === 'string').map((node) => node.props.children as string))];

it('shows only the prescription fields the plan has', () => {
  const tree = render(squat);
  expect(texts(tree)).toEqual(expect.arrayContaining(['EXERCISE DETAILS', 'Back squat', 'Sets × reps', '3 × 8', 'Rest', '90 sec', 'Warm-up', '1 set', 'RIYA’S NOTES', 'Brace before every rep.']));
  expect(texts(tree)).not.toEqual(expect.arrayContaining(['Load']));
  expect(texts(tree)).not.toContain('Tempo');
  const bare = render({ name: 'Plank', sets: 3, reps: '', duration: '45 sec', warmupSets: 0, substitutions: [] });
  expect(texts(bare)).not.toContain('Rest');
  expect(texts(bare)).not.toContain('Warm-up');
});

it('the technique video opens its link and is hidden without one', () => {
  const tree = render(squat);
  act(() => tree.root.findAll((node) => node.props.accessibilityLabel === 'Watch the technique video for Back squat' && typeof node.props.onPress === 'function')[0].props.onPress());
  expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith('https://video.example.com/squat');
  expect(render({ ...squat, videoLink: undefined }).root.findAll((node) => node.props.accessibilityLabel === 'Watch the technique video for Back squat')).toHaveLength(0);
});

it('lists alternatives', () => {
  expect(texts(render(squat))).toEqual(expect.arrayContaining(['Alternatives', 'Goblet squat', '3 × 10']));
});

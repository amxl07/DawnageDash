import { fireEvent, render, screen } from '@testing-library/react-native';

import { loggerFixture, dockFixture } from './loggerFixtures';
import { LoggerDock, LoggerView } from './LoggerView';
import { LoggerSaved } from './LoggerFinish';
import { SetEditorSheet } from './SetEditorSheet';

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
jest.mock('react-native-gesture-handler', () => {
  const chain: any = {};
  for (const key of ['runOnJS', 'enabled', 'activeOffsetX', 'failOffsetY', 'onStart', 'onUpdate', 'onEnd', 'onFinalize']) chain[key] = () => chain;
  return { Gesture: { Pan: () => chain }, GestureDetector: ({ children }: any) => children };
});
jest.mock('@/components/logger/SwipeableSlide', () => ({ SwipeableSlide: ({ children }: any) => children }));
jest.mock('@gorhom/bottom-sheet', () => {
  const React = jest.requireActual('react');
  const { View, TextInput } = jest.requireActual('react-native');
  const Modal = React.forwardRef(function MockModal({ children }: any, ref: any) { React.useImperativeHandle(ref, () => ({ present: () => {}, dismiss: () => {} })); return React.createElement(View, null, children); });
  return { BottomSheetModal: Modal, BottomSheetBackdrop: View, BottomSheetScrollView: View, BottomSheetTextInput: TextInput, useBottomSheetTimingConfigs: (config: unknown) => config };
});

test('the current set is the first undone and its check completes it', async () => {
  const onCheck = jest.fn();
  await render(<LoggerView {...loggerFixture} onCheck={onCheck} />);
  await fireEvent.press(screen.getByTestId('logger-check-current'));
  expect(onCheck).toHaveBeenCalledWith('s3');
  expect(screen.getByRole('button', { name: 'Complete set 3' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Mark set 2 incomplete' })).toBeTruthy();
  expect(screen.getByText('Last time: 60 kg × 8, 8, 7')).toBeTruthy();
});

test('elapsed shows from the start; no clock without one', async () => {
  const { rerender } = await render(<LoggerView {...loggerFixture} />);
  expect(screen.getByLabelText('Time so far 19:02')).toBeTruthy();
  await rerender(<LoggerView {...loggerFixture} elapsed={null} />);
  expect(screen.queryByLabelText(/Time so far/)).toBeNull();
});

test('best yet shows only on the set that earned it', async () => {
  await render(<LoggerView {...loggerFixture} />);
  expect(screen.getAllByText('Best yet')).toHaveLength(1);
});

test('remove keeps one set: the action exists only with two or more', async () => {
  const onRemoveSet = jest.fn();
  const { rerender } = await render(<LoggerView {...loggerFixture} onRemoveSet={onRemoveSet} />);
  await fireEvent(screen.getByRole('button', { name: 'Complete set 3' }), 'accessibilityAction', { nativeEvent: { actionName: 'remove' } });
  expect(onRemoveSet).toHaveBeenCalledWith('s3');
  await rerender(<LoggerView {...loggerFixture} sets={[loggerFixture.sets[3]]} onRemoveSet={onRemoveSet} />);
  expect(screen.getByRole('button', { name: 'Complete set 3' }).props.accessibilityActions).toEqual([]);
});

test('effort chips select, and the dock offers Undo after a removal', async () => {
  const onEffort = jest.fn();
  const onUndo = jest.fn();
  await render(<LoggerDock {...dockFixture} undo onEffort={onEffort} onUndo={onUndo} />);
  expect(screen.getByRole('radio', { name: 'Hard' }).props.accessibilityState.selected).toBe(true);
  await fireEvent.press(screen.getByRole('radio', { name: 'Max' }));
  expect(onEffort).toHaveBeenCalledWith('max');
  await fireEvent.press(screen.getByRole('button', { name: 'Undo remove set' }));
  expect(onUndo).toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Skip rest' })).toBeTruthy();
});

test('nothing floats when there is no effort, rest or undo', async () => {
  await render(<LoggerDock {...dockFixture} effort={null} rest={null} />);
  expect(screen.queryByText('Effort')).toBeNull();
});

test('set editor: the stepper clamps, Use BW and Remove are there', async () => {
  const onUse = jest.fn();
  const onBodyweight = jest.fn();
  await render(<SetEditorSheet target={{ setId: 's3', field: 'weight', setName: 'Set 3', value: 999, last: null, canRemove: true }} onUse={onUse} onBodyweight={onBodyweight} onRemove={jest.fn()} onClose={jest.fn()} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Increase Weight' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Use this value' }));
  expect(onUse).toHaveBeenCalledWith(1000);
  await fireEvent.press(screen.getByRole('button', { name: 'Use BW' }));
  expect(onBodyweight).toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Remove this set' })).toBeTruthy();
});

test('a queued save that synced later says so and offers Back to Training', async () => {
  const onDone = jest.fn();
  await render(<LoggerSaved status="synced" dayLabel="Day 1" summary="2 sets" time={null} error={null} onDone={onDone} onRetry={jest.fn()} onEdit={jest.fn()} />);
  expect(screen.getByText('Workout saved and synced')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Back to Training' }));
  expect(onDone).toHaveBeenCalled();
});

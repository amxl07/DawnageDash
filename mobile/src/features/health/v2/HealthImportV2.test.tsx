import { fireEvent, render, screen } from '@testing-library/react-native';

import { EMPTY_FORM } from '@/features/checkin/model';
import { healthDayWindow } from '../health-model';
import type { HealthReviewState } from '../health-review';
import { HealthReviewSheetV2 } from './HealthImportV2';

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
jest.mock('@gorhom/bottom-sheet', () => {
  const React = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const Modal = React.forwardRef(function MockModal({ children }: any, ref: any) {
    const [open, setOpen] = React.useState(false);
    React.useImperativeHandle(ref, () => ({ present: () => setOpen(true), dismiss: () => setOpen(false) }));
    return open ? React.createElement(View, null, children) : null;
  });
  return { BottomSheetModal: Modal, BottomSheetBackdrop: View, BottomSheetScrollView: View, useBottomSheetTimingConfigs: (config: unknown) => config };
});

const state: HealthReviewState = { stage: 'result', scope: { identity: {}, accountId: 'fictional', date: '2026-09-24', timezone: 'UTC', revision: 0, form: { ...EMPTY_FORM, calorieIntake: 2200 } }, result: { status: 'ready', provider: 'Apple Health', window: healthDayWindow('2026-09-24', new Date(2026, 8, 25)), measurements: [{ field: 'calorieIntake', value: 1800, sources: ['Fictional food log'] }, { field: 'morningWeight', value: 74, sources: ['Fictional scale'], observedAt: new Date('2026-09-24T07:30:00Z') }], issues: [] }, selected: ['morningWeight'], error: null };
const noop = () => {};

test('the intro explains coach sharing, then reads on request', async () => {
  const read = jest.fn();
  await render(<HealthReviewSheetV2 state={{ ...state, stage: 'intro', result: null, selected: [] }} onRead={read} onClose={noop} onToggle={noop} onApply={noop} />);
  expect(screen.getByText(/shared with your coach when you submit/)).toBeTruthy();
  expect(read).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByTestId('health-read'));
  expect(read).toHaveBeenCalledTimes(1);
});

test('results are checkboxes; an existing entry needs an explicit Replace', async () => {
  const toggle = jest.fn();
  await render(<HealthReviewSheetV2 state={state} onRead={noop} onClose={noop} onToggle={toggle} onApply={noop} />);
  const replace = screen.getByRole('checkbox', { name: /Replace Food calories/ });
  expect(replace.props.accessibilityState).toMatchObject({ checked: false });
  expect(replace.props.accessibilityLabel).toMatch(/current entry/);
  await fireEvent.press(replace);
  expect(toggle).toHaveBeenCalledWith('calorieIntake');
  expect(screen.getByRole('checkbox', { name: /Use Morning weight/ }).props.accessibilityState).toMatchObject({ checked: true });
});

test('Apply waits for a selection', async () => {
  const apply = jest.fn();
  const view = await render(<HealthReviewSheetV2 state={{ ...state, selected: [] }} onRead={noop} onClose={noop} onToggle={noop} onApply={apply} />);
  expect(screen.getByTestId('health-apply').props.accessibilityState).toMatchObject({ disabled: true });
  await view.rerender(<HealthReviewSheetV2 state={state} onRead={noop} onClose={noop} onToggle={noop} onApply={apply} />);
  await fireEvent.press(screen.getByTestId('health-apply'));
  expect(apply).toHaveBeenCalled();
});

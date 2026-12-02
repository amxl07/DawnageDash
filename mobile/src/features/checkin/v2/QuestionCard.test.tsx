import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { CHECK_IN_NUMBERS, CHECK_IN_QUESTIONS } from './checkin-questions';
import { NumberStepper, parseTyped } from '@/design/NumberStepper';
import { QuestionCard } from './QuestionCard';

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));

const energy = CHECK_IN_QUESTIONS[0];
const row = (id: string) => CHECK_IN_NUMBERS.find((entry) => entry.id === id)!;

test('the selected word is announced', async () => {
  const onChoose = jest.fn();
  await render(<QuestionCard question={energy} value={7} onChoose={onChoose} confirming={false} />);
  expect(screen.getByRole('radio', { name: /^Good/ }).props.accessibilityState.selected).toBe(true);
  expect(screen.getByRole('radio', { name: /^Low/ }).props.accessibilityState.selected).toBe(false);
  await fireEvent.press(screen.getByRole('radio', { name: /^High/ }));
  expect(onChoose).toHaveBeenCalledWith(9);
});

test('an older value selects the nearest word', async () => {
  await render(<QuestionCard question={energy} value={6} onChoose={jest.fn()} confirming={false} />);
  expect(screen.getByRole('radio', { name: /^Steady/ }).props.accessibilityState.selected).toBe(true);
});

test('stepper clamps and rounds', async () => {
  const onUse = jest.fn();
  const { rerender } = await render(<NumberStepper row={row('morningWeight')} value={399.95} last={null} onUse={onUse} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Increase Weight' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Use this value' }));
  expect(onUse).toHaveBeenLastCalledWith(400);
  await rerender(<NumberStepper key="steps" row={row('dailySteps')} value={0} last={null} onUse={onUse} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Decrease Steps' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Use this value' }));
  expect(onUse).toHaveBeenLastCalledWith(0);
});

test('typed text commits only on Use this value', async () => {
  const onUse = jest.fn();
  await render(<NumberStepper row={row('waterLiters')} value={null} last={null} onUse={onUse} />);
  await fireEvent.changeText(screen.getByLabelText('Water in L'), '2,6');
  expect(onUse).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Use this value' }));
  expect(onUse).toHaveBeenCalledWith(2.6);
  await fireEvent.changeText(screen.getByLabelText('Water in L'), '99');
  await fireEvent.press(screen.getByRole('button', { name: 'Use this value' }));
  expect(screen.getByText('Enter a number from 0 to 20.')).toBeTruthy();
  expect(onUse).toHaveBeenCalledTimes(1);
});

test('holding + repeats', async () => {
  jest.useFakeTimers();
  const onUse = jest.fn();
  await render(<NumberStepper row={row('dailySteps')} value={8000} last={null} onUse={onUse} />);
  const plus = screen.getByRole('button', { name: 'Increase Steps' });
  await fireEvent(plus, 'pressIn');
  await act(async () => { jest.advanceTimersByTime(390); });
  await fireEvent(plus, 'pressOut');
  await fireEvent(plus, 'press');
  await act(async () => { jest.advanceTimersByTime(500); });
  await fireEvent.press(screen.getByRole('button', { name: 'Use this value' }));
  expect(onUse).toHaveBeenCalledWith(10000);
  jest.useRealTimers();
});

test('typed numbers: grouping commas, decimal commas, and no silent rounding', async () => {
  expect(parseTyped('12,500', 0)).toBe(12500);
  expect(parseTyped('72,4', 1)).toBe(72.4);
  expect(parseTyped('1,234.5', 1)).toBe(1234.5);
  expect(parseTyped(' ', 1)).toBeNull();
  expect(parseTyped('7..5', 1)).toBeNaN();
  const onUse = jest.fn();
  await render(<NumberStepper row={row('dailySteps')} value={null} last={null} onUse={onUse} />);
  await fireEvent.changeText(screen.getByLabelText('Steps in steps'), '12,500');
  await fireEvent.press(screen.getByRole('button', { name: 'Use this value' }));
  expect(onUse).toHaveBeenLastCalledWith(12500);
  await fireEvent.changeText(screen.getByLabelText('Steps in steps'), '8500.5');
  await fireEvent.press(screen.getByRole('button', { name: 'Use this value' }));
  expect(screen.getByText('Enter a whole number.')).toBeTruthy();
  expect(onUse).toHaveBeenCalledTimes(1);
});

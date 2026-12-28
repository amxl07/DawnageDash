import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { EffortPicker } from './EffortPicker';

jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));

const names = () => screen.getAllByRole('radio').map((button) => button.props.accessibilityLabel as string);

it('has ten buttons in two rows of five, each at least 44 pt, with nothing chosen', async () => {
  await render(<EffortPicker value={null} target={4} onChange={jest.fn()} />);
  expect(names()).toEqual(['1, very easy', '2, very easy', '3, easy', '4, easy, your target', '5, moderate', '6, moderate', '7, hard', '8, hard', '9, max', '10, max']);
  expect(screen.getAllByTestId('effort-row')).toHaveLength(2);
  for (const button of screen.getAllByRole('radio')) {
    expect(button.props.accessibilityState).toMatchObject({ checked: false });
    expect(StyleSheet.flatten(button.props.style).minHeight).toBeGreaterThanOrEqual(44);
  }
  expect(screen.getByText('Comfortable')).toBeOnTheScreen();
  expect(screen.getByText('Max effort')).toBeOnTheScreen();
  expect(screen.getByText('Target 4')).toBeOnTheScreen();
});

it('says which one is chosen, and names no target when there is none', async () => {
  const onChange = jest.fn();
  await render(<EffortPicker value={7} target={null} onChange={onChange} />);
  expect(screen.getAllByRole('radio').filter((button) => button.props.accessibilityState.checked).map((button) => button.props.accessibilityLabel)).toEqual(['7, hard']);
  expect(screen.queryByText(/Target/)).toBeNull();
  await fireEvent.press(screen.getByRole('radio', { name: '10, max' }));
  expect(onChange).toHaveBeenCalledWith(10);
});

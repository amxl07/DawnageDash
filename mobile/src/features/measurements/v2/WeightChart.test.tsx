import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';

import { WeightChart } from './WeightChart';

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }) }));

const points = [{ key: 'a', label: '16 Nov', value: 74.2 }, { key: 'b', label: '23 Nov', value: 73.4 }, { key: 'c', label: 'This week', value: 72.5 }];
function Harness() {
  const [selected, setSelected] = useState<number | null>(null);
  return <WeightChart points={points} change={-1.7} selected={selected} onSelect={setSelected} />;
}

test('the latest point is shown first; tapping a point selects it', async () => {
  await render(<Harness />);
  expect(screen.getByText('72.5 kg')).toBeTruthy();
  expect(screen.getByLabelText('Change −1.7 kg')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: '16 Nov: 74.2 kg' }));
  expect(screen.getByText('74.2 kg')).toBeTruthy();
  expect(screen.getByRole('button', { name: '16 Nov: 74.2 kg' }).props.accessibilityState.selected).toBe(true);
});

test('under two points shows the trend hint and no badge', async () => {
  await render(<WeightChart points={[points[0]]} change={null} selected={null} onSelect={jest.fn()} />);
  expect(screen.getByText('Log your morning weight in the check-in to see a trend.')).toBeTruthy();
  expect(screen.queryByLabelText(/Change/)).toBeNull();
});

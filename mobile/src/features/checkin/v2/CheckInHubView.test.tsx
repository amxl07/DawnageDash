import { fireEvent, render, screen } from '@testing-library/react-native';

import { CheckInCalendar } from './CheckInCalendar';
import { hubFixture } from './checkinFixtures';
import { CheckInHubView, pastDayDetail } from './CheckInHubView';

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('@/lib/offline-state', () => ({ useAppOffline: () => false }));

test('resume shows how many answers are saved', async () => {
  const onStart = jest.fn();
  await render(<CheckInHubView {...hubFixture} state={{ kind: 'resume', answered: 3, total: 8 }} onStart={onStart} />);
  expect(screen.getByText('3 of 8 answered')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Continue check-in' }));
  expect(onStart).toHaveBeenCalled();
});

test('recorded today offers edit and the session', async () => {
  const onEdit = jest.fn();
  const onSession = jest.fn();
  await render(<CheckInHubView {...hubFixture} state={{ kind: 'recorded', dayNumber: 12, pending: null }} onEdit={onEdit} onSession={onSession} />);
  expect(screen.getByText('Today is recorded.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Edit today’s check-in' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Start today’s session' }));
  expect(onEdit).toHaveBeenCalled();
  expect(onSession).toHaveBeenCalled();
});

test('a record waiting on this phone says so', async () => {
  await render(<CheckInHubView {...hubFixture} state={{ kind: 'recorded', dayNumber: 12, pending: 'queued' }} />);
  expect(screen.getByText('Saved on this device. It sends when you’re back online.')).toBeTruthy();
});

test('a blocked record does not read as delivered', async () => {
  const onStart = jest.fn();
  await render(<CheckInHubView {...hubFixture} state={{ kind: 'recorded', dayNumber: 12, pending: 'blocked' }} onStart={onStart} />);
  expect(screen.getByText('Today is saved on this phone.')).toBeTruthy();
  expect(screen.getByText('It hasn’t reached your coach yet.')).toBeTruthy();
  expect(screen.queryByText('Your check-in is ready for your coach.')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Review' }));
  expect(onStart).toHaveBeenCalled();
});

test('calendar never goes past this month or before the first record', async () => {
  const onMonth = jest.fn();
  const onSelect = jest.fn();
  const props = { month: '2026-12', today: '2026-12-02', minMonth: '2026-11', marked: { '2026-12-01': 'done' as const }, onMonth, onSelect };
  const { rerender } = await render(<CheckInCalendar {...props} />);
  expect(screen.getByRole('button', { name: 'Next month' }).props.accessibilityState.disabled).toBe(true);
  await fireEvent.press(screen.getByRole('button', { name: 'Previous month' }));
  expect(onMonth).toHaveBeenCalledWith('2026-11');
  await fireEvent.press(screen.getByLabelText('Tuesday 1 December, checked in'));
  expect(onSelect).toHaveBeenCalledWith('2026-12-01');
  expect(screen.getByLabelText('Thursday 3 December, upcoming').props.accessibilityState.disabled).toBe(true);
  await rerender(<CheckInCalendar {...props} month="2026-11" />);
  expect(screen.getByRole('button', { name: 'Previous month' }).props.accessibilityState.disabled).toBe(true);
});

test('past days use the nearest word', async () => {
  expect(pastDayDetail({ energy_level: 6, morning_weight: '72.6' })).toBe('Steady energy · 72.6 kg');
  expect(pastDayDetail({ energy_level: null, morning_weight: null })).toBe('Saved check-in');
  await render(<CheckInHubView {...hubFixture} />);
  expect(screen.getByText('Steady energy · 72.6 kg · Synced')).toBeTruthy();
});

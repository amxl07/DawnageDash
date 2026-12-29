import { fireEvent, render, screen } from '@testing-library/react-native';

import { homeFixture } from './homeFixture';
import { HomeView } from './HomeView';

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('@/lib/offline-state', () => ({ useAppOffline: () => false }));

test('shows the week goal and the next session', async () => {
  const onStart = jest.fn();
  await render(<HomeView {...homeFixture} session={{ ...homeFixture.session!, onStart }} />);
  expect(screen.getByText("You're 3 of 4 sessions into this week")).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Start session' }));
  expect(onStart).toHaveBeenCalled();
});

test('coach card only for an unread plan update', async () => {
  const { rerender } = await render(<HomeView {...homeFixture} coach={null} />);
  expect(screen.queryByText('Open plan')).toBeNull();
  const onDismiss = jest.fn();
  await rerender(<HomeView {...homeFixture} coach={{ name: 'Riya', onDismiss, onOpen: jest.fn() }} />);
  expect(screen.getByText('Riya, your coach')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Not now' }));
  expect(onDismiss).toHaveBeenCalled();
});

test('a blocked record needs attention first', async () => {
  const onOpen = jest.fn();
  await render(<HomeView {...homeFixture} attention={{ title: 'A saved record needs attention', message: 'Open it to review and retry.', onOpen }} />);
  const texts = screen.getAllByText(/./).map((node) => node.props.children).filter((text): text is string => typeof text === 'string');
  expect(texts.indexOf('A saved record needs attention')).toBeLessThan(texts.indexOf("You're 3 of 4 sessions into this week"));
  await fireEvent.press(screen.getByRole('button', { name: 'Review' }));
  expect(onOpen).toHaveBeenCalled();
});

test('week strip states are labelled', async () => {
  await render(<HomeView {...homeFixture} />);
  for (const label of ['Monday 10, Checked in', 'Thursday 13, Missed', 'Friday 14, Today', 'Saturday 15, Upcoming']) {
    expect(screen.getByLabelText(label)).toBeTruthy();
  }
  await render(<HomeView {...homeFixture} week={homeFixture.week.map((day, index) => index === 3 ? { ...day, state: 'attention' } : day)} />);
  expect(screen.getByLabelText('Thursday 13, Needs attention')).toBeTruthy();
});

test('no numbers are invented', async () => {
  await render(<HomeView {...homeFixture} metrics={{ steps: null, weight: null }} />);
  expect(screen.queryByText('Steps')).toBeNull();
  expect(screen.queryByText('Morning weight')).toBeNull();
  expect(screen.queryByText(/%/)).toBeNull();
});

test('loading and error states replace the page', async () => {
  const onRetry = jest.fn();
  const onCheckIn = jest.fn();
  const { rerender } = await render(<HomeView {...homeFixture} state={{ kind: 'loading' }} />);
  expect(screen.queryByText('Start session')).toBeNull();
  await rerender(<HomeView {...homeFixture} onCheckIn={onCheckIn} state={{ kind: 'error', onRetry }} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Open daily record' }));
  expect(onCheckIn).toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
  expect(onRetry).toHaveBeenCalled();
});

test('today’s run stands under the next session, and alone when there is no session', async () => {
  const onLog = jest.fn();
  const run = { type: 'Zone 2', target: '25 min', onLog };
  const { rerender } = await render(<HomeView {...homeFixture} run={run} />);
  const texts = screen.getAllByText(/./).map((node) => node.props.children).filter((text): text is string => typeof text === 'string');
  expect(texts.indexOf('Next session')).toBeLessThan(texts.indexOf('Today’s run'));
  expect(screen.getByText('Zone 2')).toBeTruthy();
  expect(screen.getByText('25 min')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Log run' }));
  expect(onLog).toHaveBeenCalledTimes(1);
  await rerender(<HomeView {...homeFixture} session={null} run={run} />);
  expect(screen.getAllByText('Your training')).toHaveLength(1);
  await rerender(<HomeView {...homeFixture} session={null} run={null} />);
  expect(screen.queryByText('Your training')).toBeNull();
  expect(screen.queryByText('Today’s run')).toBeNull();
});

test('today’s meals stand under the quick actions, before what the coach says', async () => {
  const onLog = jest.fn();
  const { rerender } = await render(<HomeView {...homeFixture} meals={{ ...homeFixture.meals!, onLog }} />);
  const texts = screen.getAllByText(/./).map((node) => node.props.children).filter((text): text is string => typeof text === 'string');
  const [actions, line, coach] = ['Progress', '3 of 5 meals logged · 2 on plan', 'Riya, your coach'].map((text) => texts.indexOf(text));
  expect(actions).toBeGreaterThan(-1);
  expect(line).toBeGreaterThan(actions);
  expect(coach).toBeGreaterThan(line);
  await fireEvent.press(screen.getByRole('button', { name: 'Log, Evening snack' }));
  expect(onLog).toHaveBeenCalledWith('Evening Snack');
  await rerender(<HomeView {...homeFixture} meals={null} />);
  expect(screen.queryByTestId('home-meals')).toBeNull();
});

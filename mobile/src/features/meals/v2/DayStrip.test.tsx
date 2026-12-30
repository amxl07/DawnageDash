import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { DayStrip } from './DayStrip';

let mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

const onChoose = jest.fn();
const open = (day = '2026-12-29', complete: string[] = []) => render(<DayStrip today="2026-12-29" day={day} complete={new Set(complete)} onChoose={onChoose} />);
const names = () => screen.getAllByRole('button').map((cell) => cell.props.accessibilityLabel as string);

beforeEach(() => { jest.clearAllMocks(); mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 }; });

it('seven days, today last, across a month', async () => {
  await render(<DayStrip today="2027-01-02" day="2027-01-02" complete={new Set()} onChoose={onChoose} />);
  expect(names()).toEqual(['Sunday 27 December', 'Monday 28 December', 'Tuesday 29 December', 'Wednesday 30 December', 'Thursday 31 December', 'Friday 1 January', 'Saturday 2 January, today']);
  for (const text of ['Sun', '27', 'Sat', '2']) expect(screen.getByText(text)).toBeOnTheScreen();
});

it('says which day is open, and opens another', async () => {
  await open('2026-12-26');
  expect(screen.getAllByRole('button').filter((cell) => cell.props.accessibilityState.selected)).toEqual([screen.getByRole('button', { name: 'Saturday 26 December' })]);
  await fireEvent.press(screen.getByRole('button', { name: 'Thursday 24 December' }));
  expect(onChoose).toHaveBeenLastCalledWith('2026-12-24');
  await fireEvent.press(screen.getByRole('button', { name: 'Tuesday 29 December, today' }));
  expect(onChoose).toHaveBeenLastCalledWith('2026-12-29');
});

it('a dot under a day whose meals are all logged, also in words', async () => {
  await open('2026-12-29', ['2026-12-24', '2026-12-29']);
  expect(screen.getAllByTestId('day-complete', { includeHiddenElements: true })).toHaveLength(2);
  expect(names()).toEqual(expect.arrayContaining(['Thursday 24 December, all meals logged', 'Friday 25 December', 'Tuesday 29 December, today, all meals logged']));
});

it.each([[320, 1], [320, 1.6], [360, 1], [390, 1.6]])('at %i px with text at %f every day can be tapped, and none is beyond the edge', async (width, fontScale) => {
  mockWindow = { width, height: 640, scale: 2, fontScale };
  await open();
  const strip = StyleSheet.flatten(screen.getByTestId('day-strip').props.style);
  const gutter = width < 360 || fontScale >= 1.3 ? 16 : 20;
  const edge = gutter + strip.marginHorizontal;
  expect(edge).toBeGreaterThanOrEqual(0);
  expect((width - 2 * edge - 2 * strip.padding) / 7).toBeGreaterThanOrEqual(44);
  for (const cell of screen.getAllByRole('button')) expect(StyleSheet.flatten(cell.props.style).minHeight).toBeGreaterThanOrEqual(44);
});

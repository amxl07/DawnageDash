import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { dayFacts, type DayPlan, type MealLog } from '../../../../../shared/meal-log';
import { dayPlan, food, mealId, mealLog, typedFood } from '../mealFixture';
import { DaySummary } from './DaySummary';

let mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));

const lunch = (change: Partial<MealLog> = {}) => mealLog({ id: mealId(2), meal_type: 'Lunch', status: 'other', items: [food(), typedFood()], calories: 840, protein: 42, carbs: 54, fats: 18.5, ...change });
const LOGS = [mealLog(), lunch()];
const open = (logs: MealLog[], plan: DayPlan | null = dayPlan()) => render(<DaySummary logs={logs} plan={plan} />);
const bars = () => screen.queryAllByTestId('progress-fill', { includeHiddenElements: true });
const spoken = () => screen.getByTestId('day-summary').props.accessibilityLabel as string;

beforeEach(() => { mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 }; });

it('the numbers of dayFacts, in a ring and two lines', async () => {
  await open(LOGS);
  expect(dayFacts(LOGS)).toMatchObject({ onPlan: 1, meals: 5, calories: 1240, protein: 62, target: { calories: 1800, protein: 100 } });
  for (const text of ['1 of 5', 'On plan', '1,240 of 1,800 kcal', '62 of 100 g protein', 'Your coach sees your meals.']) expect(screen.getByText(text)).toBeOnTheScreen();
  expect(screen.getByTestId('on-plan-ring', { includeHiddenElements: true })).toBeOnTheScreen();
  expect(spoken()).toBe('1 of 5 on plan. 1,240 of 1,800 kcal. 62 of 100 g protein. Your coach sees your meals.');
});

it('a bar for each number that has a target; they say nothing by themselves to a screen reader', async () => {
  await open(LOGS);
  expect(screen.queryAllByTestId('progress-fill')).toHaveLength(0);
  expect(bars().map((bar) => StyleSheet.flatten(bar.props.style).width)).toEqual(['69%', '62%']);
});

it('a meal without numbers is said, not counted as 0', async () => {
  await open([mealLog(), lunch({ items: null, calories: null, protein: null, carbs: null, fats: null })]);
  expect(screen.getByText('1 meal without numbers')).toBeOnTheScreen();
  expect(spoken()).toBe('1 of 5 on plan. 400 of 1,800 kcal. 20 of 100 g protein. 1 meal without numbers. Your coach sees your meals.');
});

it('without a plan: the sums alone, no ring and no "of"', async () => {
  await open([lunch({ planned: null })], null);
  for (const text of ['1 meal logged', '840 kcal', '42 g protein']) expect(screen.getByText(text)).toBeOnTheScreen();
  expect(screen.queryByTestId('on-plan-ring', { includeHiddenElements: true })).toBeNull();
  expect(bars()).toHaveLength(0);
  expect(spoken()).not.toMatch(/ of | plan/);
});

it('with large text the words stand beside the ring instead of in it', async () => {
  mockWindow = { width: 320, height: 640, scale: 2, fontScale: 1.6 };
  await open(LOGS);
  expect(screen.getByText('1 of 5 on plan')).toBeOnTheScreen();
  expect(screen.queryByText('On plan')).toBeNull();
  expect(screen.getByText('1,240 of 1,800 kcal')).toBeOnTheScreen();
});

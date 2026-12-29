/* eslint-disable @typescript-eslint/no-require-imports */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import type { LoggedMealType } from '../../../../../shared/meal-log';
import { mealsOfDay } from '../day-model';
import { dayPlan, mealId, mealLog, planMeal, TODAY } from '../mealFixture';
import type { ShownMeal } from '../useMeals';
import { CheckInOffer } from './CheckInOffer';

const mockPush = jest.fn();
let mockUser = 'asha';
let mockCheckIns: { data?: { date: string; calorie_intake: number | string | null }[] };
let mockLocal: { data?: { checkIns: { payload: { date: string } }[] } };
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: mockUser } }) }));
jest.mock('@/hooks/useDashboardData', () => ({ useRecentCheckIns: () => mockCheckIns }));
jest.mock('@/features/home/useHomeLocal', () => ({ useHomeLocal: () => mockLocal }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }) }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

const SUNDAY = '2026-12-27';
const FIVE: LoggedMealType[] = ['Breakfast', 'Mid Morning Snack', 'Lunch', 'Evening Snack', 'Dinner'];
const wholeDay = (date: string) => FIVE.map((meal_type, index): ShownMeal => {
  const { calories, protein, carbs, fats } = planMeal(meal_type);
  return { ...mealLog(), id: mealId(index + 1), date, meal_type, calories, protein, carbs, fats, delivery: 'synced' };
});
let client: QueryClient;
const settled = () => act(async () => { do await new Promise((resolve) => { setTimeout(resolve, 5); }); while (client.isFetching()); });
const press = async (name: string) => { await fireEvent.press(screen.getByRole('button', { name })); await settled(); };
const open = async (date = TODAY, logs = wholeDay(date)) => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = await render(<QueryClientProvider client={client}><CheckInOffer date={date} today={TODAY} day={mealsOfDay(date, dayPlan(), logs, new Map(), TODAY)} /></QueryClientProvider>);
  await settled();
  return view;
};
const question = () => screen.queryByText(/^Add .*\?$/);

beforeEach(async () => {
  jest.clearAllMocks();
  mockUser = 'asha';
  mockCheckIns = { data: [{ date: TODAY, calorie_intake: null }, { date: SUNDAY, calorie_intake: null }] };
  mockLocal = { data: { checkIns: [] } };
  await AsyncStorage.clear();
});
afterEach(async () => { await cleanup(); client.clear(); });

it('asks for a check-in that was sent without calories, and opens it with the number', async () => {
  await open();
  expect(screen.getByText('Add 1,445 kcal to today’s check-in?')).toBeOnTheScreen();
  await press('Add, 1,445 kcal to today’s check-in');
  expect(mockPush.mock.calls).toEqual([[{ pathname: '/(app)/daily-check-in', params: { date: TODAY, edit: '1', meals: '1' } }]]);
  expect(question()).toBeNull();
});

it('asks once for a day: "Not now" is kept on this phone, for this client', async () => {
  const view = await open();
  await press('Not now');
  expect(question()).toBeNull();
  expect(mockPush).not.toHaveBeenCalled();
  await view.unmount();

  const again = await open();
  expect(question()).toBeNull();
  await again.unmount();
  const sunday = await open(SUNDAY);
  expect(screen.getByText('Add 1,445 kcal to Sunday’s check-in?')).toBeOnTheScreen();
  await press('Not now');
  await sunday.unmount();
  const today = await open();
  expect(question()).toBeNull();
  await today.unmount();
  mockUser = 'ben';
  await open();
  expect(question()).toBeOnTheScreen();
});

it('keeps no more days than Nutrition shows', async () => {
  await AsyncStorage.setItem('checkin-offer:asha', JSON.stringify(['2026-11-02', SUNDAY]));
  await open();
  await press('Not now');
  await waitFor(async () => expect(JSON.parse((await AsyncStorage.getItem('checkin-offer:asha'))!)).toEqual([SUNDAY, TODAY]));
});

it.each<[string, () => void]>([
  ['the check-in has calories', () => { mockCheckIns.data![0].calorie_intake = 1800; }],
  ['it says 0', () => { mockCheckIns.data![0].calorie_intake = '0'; }],
  ['there is no check-in for this day', () => { mockCheckIns.data = [{ date: SUNDAY, calorie_intake: null }]; }],
  ['the check-ins aren’t known', () => { mockCheckIns = {}; }],
  ['one still waits on the phone: it may have them', () => { mockLocal.data!.checkIns = [{ payload: { date: TODAY } }]; }],
  ['nobody knows yet what waits on the phone', () => { mockLocal = {}; }],
])('asks nothing when %s', async (_when, set) => {
  set();
  await open();
  expect(question()).toBeNull();
});

it('asks nothing while a meal of the day is missing, or has no calories', async () => {
  const view = await open(TODAY, wholeDay(TODAY).slice(1));
  expect(question()).toBeNull();
  await view.unmount();
  await open(TODAY, wholeDay(TODAY).map((log, index) => (index ? log : { ...log, status: 'other', photo: 'a', calories: null })));
  expect(question()).toBeNull();
});

it('asks nothing when the phone can’t say whether it has asked before', async () => {
  jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('no storage'));
  await open();
  expect(question()).toBeNull();
});

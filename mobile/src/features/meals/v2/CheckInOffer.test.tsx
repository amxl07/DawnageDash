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
let mockCheckIns: { data?: { date: string; calorie_intake: number | string | null; updated_at?: string | null }[]; isFetching?: boolean };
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
const update = () => screen.queryByText(/^Your meals now add up to /);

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

describe('below the card of a meal', () => {
  const WORDS = 'Add 1,445 kcal to today’s check-in?';
  const onShown = jest.fn();
  const onMoved = jest.fn();
  const below = (logs = wholeDay(TODAY)) => (
    <QueryClientProvider client={client}><CheckInOffer date={TODAY} today={TODAY} day={mealsOfDay(TODAY, dayPlan(), logs, new Map(), TODAY)} onShown={onShown} onMoved={onMoved} /></QueryClientProvider>
  );
  beforeEach(() => { client = new QueryClient({ defaultOptions: { queries: { retry: false } } }); });

  it('tells when it is there, with its box and its words, and that what is below it has moved', async () => {
    const view = await render(below(wholeDay(TODAY).slice(1)));
    await settled();
    expect(question()).toBeNull();
    expect([onShown.mock.calls, onMoved.mock.calls]).toEqual([[], []]);
    await view.rerender(below());
    expect(question()).toBeOnTheScreen();
    expect(onShown.mock.calls).toEqual([[expect.objectContaining({ measureLayout: expect.any(Function) }), WORDS]]);
    expect(onMoved).toHaveBeenCalledTimes(1);
    await view.rerender(below());
    expect(onShown).toHaveBeenCalledTimes(1);
  });

  it('tells when it says another number, and that what is below it has moved when it goes', async () => {
    const view = await render(below());
    await settled();
    await view.rerender(below(wholeDay(TODAY).map((log) => (log.meal_type === 'Dinner' ? { ...log, status: 'other', calories: 700 } : log))));
    expect(onShown.mock.calls.map(([, words]) => words)).toEqual([WORDS, 'Add 1,545 kcal to today’s check-in?']);
    expect(onMoved).toHaveBeenCalledTimes(1);
    await press('Not now');
    expect(question()).toBeNull();
    expect(onMoved).toHaveBeenCalledTimes(2);
  });
});

describe('a check-in that has calories', () => {
  const SENT = `${TODAY}T15:00:00.123456+00:00`;
  /** The server's time, in minutes before or after the check-in was sent. */
  const at = (minutes: number) => new Date(Date.parse(SENT) + minutes * 60_000).toISOString();
  const says = (calorie_intake: number | string | null, change: { date?: string; updated_at?: string | null } = {}) => { mockCheckIns = { data: [{ date: TODAY, calorie_intake, updated_at: SENT, ...change }] }; };
  /** The whole day of 1,445 kcal: all of it logged an hour before the check-in, and `last` as it is given. */
  const day = (last: Partial<ShownMeal> = {}, date = TODAY) => wholeDay(date).map((log, index) => ({ ...log, updated_at: at(-60), ...(index === 4 ? last : {}) }));
  const extra = (calories: number, minutes: number): ShownMeal => ({ ...mealLog(), id: mealId(9), date: TODAY, meal_type: 'Extra', status: 'other', planned: null, calories, updated_at: at(minutes), delivery: 'synced' });

  it('asks when dinner was logged after it, and opens it with the new numbers in place of the old', async () => {
    says(695);
    await open(TODAY, day({ updated_at: at(60) }));
    expect(screen.getByText('Your meals now add up to 1,445 kcal. Today’s check-in says 695.')).toBeOnTheScreen();
    expect(question()).toBeNull();
    await press('Update, today’s check-in to 1,445 kcal');
    expect(mockPush.mock.calls).toEqual([[{ pathname: '/(app)/daily-check-in', params: { date: TODAY, edit: '1', meals: 'replace' } }]]);
    expect(update()).toBeNull();
  });

  it('asks for another day too', async () => {
    says('1240', { date: SUNDAY });
    await open(SUNDAY, day({ updated_at: at(1) }, SUNDAY));
    expect(screen.getByText('Your meals now add up to 1,445 kcal. Sunday’s check-in says 1,240.')).toBeOnTheScreen();
  });

  it.each<[string, number, boolean]>([['49 more', 1396, false], ['50 more', 1395, true], ['49 less', 1494, false], ['50 less', 1495, true]])('a difference of %s', async (_what, calories, asks) => {
    says(calories);
    await open(TODAY, day({ updated_at: at(60) }));
    expect(update() !== null).toBe(asks);
  });

  it('asks when there is less than before: a planned meal was taken back, and logged again with less', async () => {
    says(1445);
    await open(TODAY, day({ status: 'other', calories: 150, created_at: at(30), updated_at: at(30) }));
    expect(screen.getByText('Your meals now add up to 995 kcal. Today’s check-in says 1,445.')).toBeOnTheScreen();
  });

  it.each<[string, () => ShownMeal[]]>([
    ['every meal was logged before it: they typed another number knowing that', () => { says(1900); return day(); }],
    ['it was sent at noon, and changed by hand after dinner', () => { says(1900, { updated_at: at(120) }); return day({ updated_at: at(60) }); }],
    ['the last meal has the very same time', () => { says(695); return day({ updated_at: SENT }); }],
    ['nobody knows when it was sent', () => { says(695, { updated_at: null }); return day({ updated_at: at(60) }); }],
    ['it is read anew just now: it may have been changed', () => { says(695); mockCheckIns.isFetching = true; return day({ updated_at: at(60) }); }],
    ['it still waits on the phone', () => { says(695); mockLocal.data!.checkIns = [{ payload: { date: TODAY } }]; return day({ updated_at: at(60) }); }],
    ['nobody knows yet what waits on the phone', () => { says(695); mockLocal = {}; return day({ updated_at: at(60) }); }],
    ['the meal still waits on the phone', () => { says(695); return day({ updated_at: at(60), delivery: 'queued' }); }],
    ['another meal wasn’t taken by the server', () => { says(695); return day({ updated_at: at(60) }).map((log, index) => (index ? log : { ...log, delivery: 'blocked' as const })); }],
    ['a meal is missing', () => { says(400); return day({ updated_at: at(60) }).slice(1); }],
    ['a meal has no calories', () => { says(695); return day({ updated_at: at(60), status: 'other', photo: 'a', calories: null }); }],
  ])('asks nothing when %s', async (_when, set) => {
    await open(TODAY, set());
    expect(update()).toBeNull();
    expect(question()).toBeNull();
  });

  it('"Not now" holds until the meals add up to something else: a note or a photo alone never asks again', async () => {
    says(695);
    let view = await open(TODAY, day({ updated_at: at(60) }));
    await press('Not now');
    expect(update()).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();
    await view.unmount();

    view = await open(TODAY, day({ updated_at: at(90), note: 'At home', photo: 'a' }));
    expect(update()).toBeNull();
    await view.unmount();

    view = await open(TODAY, [...day({ updated_at: at(90) }), extra(200, 100)]);
    expect(screen.getByText('Your meals now add up to 1,645 kcal. Today’s check-in says 695.')).toBeOnTheScreen();
    await press('Not now');
    await view.unmount();
    await open(TODAY, [...day({ updated_at: at(90) }), extra(200, 110)]);
    expect(update()).toBeNull();
    expect(JSON.parse((await AsyncStorage.getItem('checkin-offer:asha'))!)).toEqual([`${TODAY} 1645`]);
  });

  it('"Update" is remembered in the same way, also when they leave without sending', async () => {
    says(695);
    const view = await open(TODAY, day({ updated_at: at(60) }));
    await press('Update, today’s check-in to 1,445 kcal');
    await view.unmount();
    await open(TODAY, day({ updated_at: at(60) }));
    expect(update()).toBeNull();
  });

  it('is asked about though the phone asked once to add calories, and that isn’t asked again', async () => {
    await AsyncStorage.setItem('checkin-offer:asha', JSON.stringify([SUNDAY, TODAY]));
    says(695);
    const view = await open(TODAY, day({ updated_at: at(60) }));
    expect(update()).toBeOnTheScreen();
    await press('Not now');
    await view.unmount();
    says(null);
    await open(TODAY, day({ updated_at: at(60) }));
    expect(question()).toBeNull();
    expect(JSON.parse((await AsyncStorage.getItem('checkin-offer:asha'))!)).toEqual([SUNDAY, TODAY, `${TODAY} 1445`]);
  });
});

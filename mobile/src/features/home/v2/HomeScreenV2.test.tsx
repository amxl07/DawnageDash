import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState, StyleSheet, type AppStateStatus, type ScrollView } from 'react-native';

import { dayPlan, mealId, mealLog, otherMeal, plannedMeal, planMeal } from '@/features/meals/mealFixture';
import type { DayPlanRead } from '@/features/meals/useDayPlan';
import type { Meals, ShownMeal } from '@/features/meals/useMeals';
import { log, PLAN, plan, runId } from '@/features/running/runningFixture';
import type { Running, ShownLog } from '@/features/running/useRunning';
import type { HomeModel } from '../useHomeModel';
import { HomeScreenV2 } from './HomeScreenV2';

const mockPush = jest.fn();
const mockRefreshHome = jest.fn();
let mockRunning: Running;
let mockMeals: Meals;
let mockDayPlan: DayPlanRead;
let mockBlocked: HomeModel['needsAttention'];
const mockLoading = { state: 'loading' };
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }), useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]) }));
jest.mock('expo-router/react-navigation', () => ({ useScrollToTop: () => undefined }));
jest.mock('@/features/install/InstallCard', () => ({ InstallCard: () => null }));
jest.mock('../useCoachPlanNotice', () => ({ useCoachPlanNotice: () => ({ notice: null, dismiss: jest.fn() }) }));
jest.mock('@/features/running/useRunning', () => ({ useRunning: () => mockRunning }));
jest.mock('@/features/meals/useMeals', () => ({ DAYS_READ: 30, useMeals: () => mockMeals }));
jest.mock('@/features/meals/useDayPlan', () => ({ useDayPlan: () => mockDayPlan }));
jest.mock('../useHomeModel', () => ({
  useHomeModel: (): Partial<HomeModel> => ({
    today: '2026-12-17', data: { profile: mockLoading, checkIns: { state: 'ready', data: [] }, plan: mockLoading, coach: mockLoading, assessment: mockLoading, loggedPlanDays: mockLoading, refreshing: false } as unknown as HomeModel['data'],
    profile: null, rows: [], assigned: [], pendingDays: [], trainingCurrent: false, program: { kind: 'unknown' } as HomeModel['program'], action: null, week: [], refresh: mockRefreshHome, needsAttention: mockBlocked,
  }),
}));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('@/lib/offline-state', () => ({ useAppOffline: () => false, useInlineOfflineNotice: () => false }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

const shown = (week: number, place: number, change: Partial<ShownLog> = {}): ShownLog => ({ ...log(week, place), delivery: 'synced', ...change });
const open = (change: Partial<Running>) => {
  mockRunning = { state: 'ready', plan: plan(), earlier: [], logs: [shown(3, 1)], replies: new Map(), refresh: jest.fn(), ...change };
  return render(<HomeScreenV2 />);
};
/** Home reads more than one thing again when the app comes back. */
const appListeners = new Set<(state: AppStateStatus) => void>();
const appChanged = (state: AppStateStatus) => appListeners.forEach((listener) => listener(state));
beforeEach(() => {
  jest.clearAllMocks();
  mockBlocked = undefined;
  mockMeals = { state: 'ready', isTrying: false, logs: [], answers: new Map(), refresh: jest.fn() };
  mockDayPlan = { kind: 'known', plan: null };
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
    const heard = listener as (state: AppStateStatus) => void;
    appListeners.add(heard);
    return { remove: () => { appListeners.delete(heard); } } as ReturnType<typeof AppState.addEventListener>;
  });
});

it('has today’s run, and opens its page', async () => {
  await open({});
  expect(screen.getByText('Today’s run')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: 'Log run' }));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/(app)/run', params: { plan: PLAN, run: runId(3, 2) } });
});

it.each<[string, Partial<Running>]>([
  ['once it is logged', { logs: [shown(3, 2)] }],
  ['once it waits on the phone', { logs: [shown(3, 2, { delivery: 'queued' })] }],
  ['when the plan has ended', { plan: plan({ status: 'ended', ended_on: '2026-12-16' }) }],
  ['before the plan starts', { plan: plan({ first_monday: '2026-12-21' }) }],
  ['without a running plan', { state: 'none', plan: null }],
  ['while the runs are read: it may be logged already', { state: 'loading' }],
  ['when the runs couldn’t be read', { state: 'error' }],
])('has none %s', async (_when, change) => {
  await open(change);
  expect(screen.queryByText('Today’s run')).toBeNull();
});

it('pulling down reads the runs again too', async () => {
  await open({});
  jest.mocked(mockRunning.refresh).mockClear();
  const list = screen.getByTestId('home-screen') as unknown as { props: React.ComponentProps<typeof ScrollView> };
  await act(async () => { list.props.refreshControl!.props.onRefresh!(); });
  expect(mockRefreshHome).toHaveBeenCalledTimes(1);
  expect(mockRunning.refresh).toHaveBeenCalledTimes(1);
});

it('a run that was refused needs attention, and opens; a check-in that was refused comes first', async () => {
  await open({ logs: [shown(3, 1), shown(1, 2, { delivery: 'blocked' })] });
  await fireEvent.press(screen.getByRole('button', { name: 'Review' }));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/(app)/run', params: { plan: PLAN, run: runId(1, 2) } });
  await screen.unmount();
  mockBlocked = { kind: 'check-in', id: 'x', date: '2026-12-16', queuedAt: 1 } as unknown as HomeModel['needsAttention'];
  await open({ logs: [shown(1, 2, { delivery: 'blocked' })] });
  await fireEvent.press(screen.getByRole('button', { name: 'Review' }));
  expect(mockPush).toHaveBeenLastCalledWith(expect.objectContaining({ params: expect.not.objectContaining({ run: runId(1, 2) }) }));
});

it('a run that only waits needs none', async () => {
  await open({ logs: [shown(3, 1, { delivery: 'queued' })] });
  expect(screen.queryByText('A saved record needs attention')).toBeNull();
});

it('reads the runs again when the client comes back to it: the coach may have made a plan', async () => {
  await open({ state: 'none', plan: null });
  expect(mockRunning.refresh).toHaveBeenCalledTimes(1);
  appChanged('background');
  expect(mockRunning.refresh).toHaveBeenCalledTimes(1);
  appChanged('active');
  expect(mockRunning.refresh).toHaveBeenCalledTimes(2);
});

describe('today’s meals', () => {
  const TODAY = '2026-12-17';
  const eaten = (change: Partial<ShownMeal> = {}): ShownMeal => ({ ...mealLog(), date: TODAY, delivery: 'synced', ...change });
  const breakfast = eaten();
  const snack = eaten({ ...otherMeal(), id: mealId(2), date: TODAY, meal_type: 'Mid Morning Snack' });
  const lunch = eaten({ id: mealId(3), meal_type: 'Lunch' });
  const evening = eaten({ id: mealId(4), meal_type: 'Evening Snack', status: 'skipped', calories: null });
  const dinner = eaten({ id: mealId(5), meal_type: 'Dinner' });
  const openHome = (logs: ShownMeal[] = [], change: Partial<Meals> = {}, read: DayPlanRead = { kind: 'known', plan: dayPlan() }) => {
    mockMeals = { ...mockMeals, logs, ...change };
    mockDayPlan = read;
    return open({ state: 'none', plan: null, logs: [] });
  };
  const card = () => screen.queryByTestId('home-meals');
  const dots = () => screen.queryAllByTestId('meal-dot', { includeHiddenElements: true }).map((dot) => {
    const { backgroundColor, borderColor } = StyleSheet.flatten(dot.props.style);
    return { filled: backgroundColor, line: borderColor };
  });

  it('how many are logged and on plan, a dot for each, and the next one with "Log"', async () => {
    await openHome([breakfast, snack, lunch]);
    expect(screen.getByText('3 of 5 meals logged · 2 on plan')).toBeOnTheScreen();
    const [onPlan, other, , open, last] = dots();
    expect(dots()).toHaveLength(5);
    expect(dots()[2]).toEqual(onPlan);
    expect(onPlan.filled).not.toBe(other.filled);
    expect([open.filled, last.filled]).toEqual(['transparent', 'transparent']);
    // The one that is something else is as grey as the line of one that is open: no colour says that it was wrong.
    expect(other.filled).toBe(open.line);
    expect(screen.getByRole('img', { name: 'Breakfast: As planned. Mid-morning snack: Different. Lunch: As planned. Evening snack: Not logged. Dinner: Not logged.' })).toBeOnTheScreen();
    expect(screen.getByText('Evening snack · Yoghurt')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Log, Evening snack' }));
    expect(mockPush.mock.calls).toEqual([[{ pathname: '/(app)/(tabs)/nutrition', params: { meal: 'Evening Snack' } }]]);
  });

  it('none is logged: the first one is next', async () => {
    await openHome([eaten({ date: '2026-12-16' })]);
    expect(screen.getByText('0 of 5 meals logged · 0 on plan')).toBeOnTheScreen();
    expect(screen.getByText('Breakfast · Oats with milk')).toBeOnTheScreen();
  });

  it('all are logged: only the line stays', async () => {
    await openHome([breakfast, snack, lunch, evening, dinner]);
    expect(screen.getByText('5 of 5 meals logged · 3 on plan')).toBeOnTheScreen();
    expect(dots()).toEqual([]);
    expect(screen.queryByRole('button', { name: /^Log/ })).toBeNull();
  });

  it('counts by the plan of the day, as Nutrition and the coach do; "Anything else" is no meal of the plan', async () => {
    const planned = plannedMeal({ day: { meals: 2, calories: 1000, protein: 50 } });
    await openHome([{ ...breakfast, planned }, eaten({ id: mealId(6), meal_type: 'Extra', status: 'other', planned: null })]);
    expect(screen.getByText('1 of 2 meals logged · 1 on plan')).toBeOnTheScreen();
    await screen.unmount();
    await openHome([{ ...breakfast, planned }, { ...dinner, planned }]);
    expect(screen.getByText('2 of 2 meals logged · 2 on plan')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^Log/ })).toBeNull();
  });

  it('the next meal is made of foods, or says nothing at all', async () => {
    const foods = dayPlan({ meals: [{ ...planMeal('Lunch'), description: null }, { ...planMeal('Dinner'), description: null }] });
    await openHome([], {}, { kind: 'known', plan: foods });
    expect(screen.getByText(/^Lunch · Rice, white, cooked/)).toBeOnTheScreen();
    await screen.unmount();
    await openHome([lunch], {}, { kind: 'known', plan: foods });
    expect(screen.getByText('Dinner')).toBeOnTheScreen();
  });

  it.each<[string, Partial<Meals>, DayPlanRead]>([
    ['without a meal plan', {}, { kind: 'known', plan: null }],
    ['while the plan is read', {}, { kind: 'loading' }],
    ['when the plan couldn’t be read', {}, { kind: 'error', title: 'Meal plan didn’t load', onRetry: jest.fn() }],
    ['while the meals are read: more may be logged already', { state: 'loading' }, { kind: 'known', plan: dayPlan() }],
    ['when the meals couldn’t be read', { state: 'error' }, { kind: 'known', plan: dayPlan() }],
  ])('has no card %s', async (_when, change, read) => {
    await openHome([breakfast], change, read);
    expect(card()).toBeNull();
    expect(screen.queryByText(/meals logged/)).toBeNull();
  });

  it('are read again when the client comes back, and when they pull down', async () => {
    const onRetry = jest.fn();
    await openHome([], {}, { kind: 'error', title: 'Meal plan didn’t load', onRetry });
    expect(mockMeals.refresh).toHaveBeenCalledTimes(1);
    appChanged('active');
    expect(mockMeals.refresh).toHaveBeenCalledTimes(2);
    expect(onRetry).not.toHaveBeenCalled();
    const list = screen.getByTestId('home-screen') as unknown as { props: React.ComponentProps<typeof ScrollView> };
    await act(async () => { list.props.refreshControl!.props.onRefresh!(); });
    expect(mockMeals.refresh).toHaveBeenCalledTimes(3);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('one that was refused needs attention, and opens, also when it isn’t of today', async () => {
    await openHome([breakfast, eaten({ id: mealId(8), date: '2026-12-02', meal_type: 'Dinner', delivery: 'blocked' })]);
    expect(screen.getByText('A saved record needs attention')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Review' }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/(app)/meal', params: { day: '2026-12-02', meal: 'Dinner' } });
  });

  it('a check-in and a run that were refused come first', async () => {
    mockMeals.logs = [eaten({ delivery: 'blocked' })];
    await open({ logs: [shown(1, 2, { delivery: 'blocked' })] });
    await fireEvent.press(screen.getByRole('button', { name: 'Review' }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/(app)/run', params: { plan: PLAN, run: runId(1, 2) } });
    await screen.unmount();
    mockBlocked = { kind: 'check-in', id: 'x', date: '2026-12-16', queuedAt: 1 };
    await open({ logs: [shown(1, 2, { delivery: 'blocked' })] });
    await fireEvent.press(screen.getByRole('button', { name: 'Review' }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/(app)/daily-check-in', params: { date: '2026-12-16' } });
  });

  it.each<[string, Partial<ShownMeal>]>([
    ['only waits', { delivery: 'queued' }],
    ['is older than the meals the app reads: it has no page', { date: '2026-11-17', delivery: 'blocked' }],
  ])('one that %s needs no attention', async (_what, change) => {
    await openHome([eaten(change)]);
    expect(screen.queryByText('A saved record needs attention')).toBeNull();
  });
});

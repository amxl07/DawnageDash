import { act, fireEvent, render, screen, within } from '@testing-library/react-native';

import { CoachContext } from '@/features/coach/coachContext';
import { FULL_VIEW } from '@/features/coach/coachFixture';
import type { DayPlan, LoggedMealType } from '../../../../../shared/meal-log';
import { CLIENT, dayPlan, mealId, mealLog, otherMeal, plannedMeal, TODAY } from '../mealFixture';
import type { MealPhoto } from '../useMealPhotos';
import type { Meals, ShownMeal } from '../useMeals';
import { TodayView, type TodayViewProps } from './TodayView';

const mockPush = jest.fn();
const mockSaveMeal = jest.fn(async (_userId: string, _meal: unknown) => ({ status: 'synced', value: null }));
const mockPhotosOf = jest.fn((_log: ShownMeal): MealPhoto => ({ kind: 'none' }));
const mockPhotosFor = jest.fn();
const mockRetryPhotos = jest.fn();
const mockOffer = jest.fn();
let mockToday = '2026-12-29';
let mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('expo-image', () => ({ Image: 'ExpoImage' }));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: '11111111-1111-4111-8111-111111111111' } }) }));
jest.mock('@/features/home/useHomeDate', () => ({ useHomeDate: () => mockToday }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('@/lib/haptics', () => ({ selectionAsync: jest.fn(async () => undefined) }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('./CheckInOffer', () => ({ CheckInOffer: (props: object) => { mockOffer(props); return null; } }));
jest.mock('../mealOutbox', () => ({ saveMeal: (userId: string, meal: unknown) => mockSaveMeal(userId, meal) }));
jest.mock('../useMealPhotos', () => ({ useMealPhotos: (logs: unknown) => { mockPhotosFor(logs); return { of: mockPhotosOf, retry: mockRetryPhotos }; } }));

const shown = (change: Partial<ShownMeal> = {}): ShownMeal => ({ ...mealLog(), delivery: 'synced', ...change });
const other = (change: Partial<ShownMeal> = {}) => shown({ ...otherMeal(), ...change });
const FIVE: LoggedMealType[] = ['Breakfast', 'Mid Morning Snack', 'Lunch', 'Evening Snack', 'Dinner'];
const wholeDay = (date: string) => FIVE.map((meal_type, index) => shown({ id: mealId(100 + index), date, meal_type }));

const refresh = jest.fn();
const onDay = jest.fn();
const meals = (change: Partial<Meals> = {}): Meals => ({ state: 'ready', isTrying: false, logs: [], answers: new Map(), refresh, ...change });
const known = (plan: DayPlan | null = dayPlan()): TodayViewProps['plan'] => ({ kind: 'known', plan });
const onAskedCard = jest.fn();
const view = (change: Partial<TodayViewProps> = {}) => (
  <CoachContext value={{ view: FULL_VIEW, small: null, open: null }}>
    <TodayView plan={known()} meals={meals()} day={null} onDay={onDay} askedMeal={null} onAskedCard={onAskedCard} {...change} />
  </CoachContext>
);
const open = (change: Partial<TodayViewProps> = {}) => render(view(change));
const press = (name: string | RegExp) => fireEvent.press(screen.getByRole('button', { name }));
const names = () => screen.getAllByRole('button').map((one) => one.props.accessibilityLabel as string);
/** The names of the cards, in their order. */
const cards = () => screen.getAllByText(/^(Breakfast|Mid-morning snack|Lunch|Evening snack|Dinner|Anything else)$/).map((name) => name.children[0]);
const chosen = () => screen.getAllByRole('button').filter((one) => one.props.accessibilityState?.selected).map((one) => one.props.accessibilityLabel as string);

beforeEach(() => {
  jest.clearAllMocks();
  mockPhotosOf.mockReturnValue({ kind: 'none' });
  mockToday = TODAY;
  mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
});

describe('a day', () => {
  it('opens on today: its numbers, and a card for each meal of the plan and one more', async () => {
    const logs = [shown(), other({ id: mealId(2), meal_type: 'Mid Morning Snack' })];
    await open({ meals: meals({ logs, answers: new Map([[mealId(1), { liked: true, body: null }]]) }) });
    expect(chosen()).toEqual(['Tuesday 29 December, today']);
    expect(screen.getByRole('header', { name: 'Today’s meals' })).toBeOnTheScreen();
    for (const text of ['2 of 5 logged', '1 of 5', '915 of 1,800 kcal', '48 of 100 g protein', 'Riya liked this']) expect(screen.getByText(text)).toBeOnTheScreen();
    expect(cards()).toEqual(['Breakfast', 'Mid-morning snack', 'Lunch', 'Evening snack', 'Dinner', 'Anything else']);
    expect(screen.getAllByText('Next')).toHaveLength(1);
    expect(names()).toContain('Ate as planned, Lunch');
  });

  it('that was chosen: its own meals, and nothing is "next" on it', async () => {
    await open({ day: '2026-12-26', meals: meals({ logs: [shown(), shown({ id: mealId(5), date: '2026-12-26', meal_type: 'Dinner', status: 'skipped', calories: null })] }) });
    expect(chosen()).toEqual(['Saturday 26 December']);
    expect(screen.getByRole('header', { name: 'Saturday’s meals' })).toBeOnTheScreen();
    expect(screen.getByText('1 of 5 logged')).toBeOnTheScreen();
    expect(screen.queryByText('Next')).toBeNull();
    expect(mockPhotosFor.mock.lastCall[0]).toEqual([expect.objectContaining({ id: mealId(5) })]);
  });

  it.each(['2026-12-22', '2026-12-30', '2026-02-30', 'yesterday', ''])('that isn’t one of the seven opens today: "%s"', async (day) => {
    await open({ day });
    expect(chosen()).toEqual(['Tuesday 29 December, today']);
  });

  it('is chosen from the strip; today is chosen as "today", so that it moves on with the days', async () => {
    await open({ day: '2026-12-26' });
    await press('Thursday 24 December');
    expect(onDay).toHaveBeenLastCalledWith('2026-12-24');
    await press('Tuesday 29 December, today');
    expect(onDay).toHaveBeenLastCalledWith(null);
  });

  it('has a dot once all its meals are logged, whatever else was eaten', async () => {
    const logs = [...wholeDay('2026-12-24'), ...wholeDay('2026-12-25').slice(1), shown({ id: mealId(9), date: '2026-12-25', meal_type: 'Extra', status: 'other', planned: null })];
    await open({ meals: meals({ logs }) });
    expect(names().filter((name) => /all meals logged/.test(name))).toEqual(['Thursday 24 December, all meals logged']);
  });
});

describe('a day of an older plan is counted by the plan of then', () => {
  const DAY = '2026-12-24';
  const THREE: LoggedMealType[] = ['Breakfast', 'Lunch', 'Dinner'];
  const planOf = (types: LoggedMealType[]) => known(dayPlan({ meals: dayPlan().meals.filter(({ meal_type }) => types.includes(meal_type)) }));
  const logsOf = (types: LoggedMealType[], count: number, date = DAY) => types.map((meal_type, index) => shown({ id: mealId(200 + index), date, meal_type, planned: plannedMeal({ day: { meals: count, calories: 1800, protein: 100 } }) }));
  const dots = () => names().filter((name) => /all meals logged/.test(name));

  it('five meals then, three now: three of them aren’t all', async () => {
    await open({ plan: planOf(THREE), day: DAY, meals: meals({ logs: logsOf(THREE, 5) }) });
    for (const text of ['3 of 5', '3 of 5 logged']) expect(screen.getByText(text)).toBeOnTheScreen();
    expect(dots()).toEqual([]);
  });

  it('three meals then, five now: all three are all', async () => {
    await open({ day: DAY, meals: meals({ logs: logsOf(THREE, 3) }) });
    for (const text of ['3 of 3', '3 of 3 logged']) expect(screen.getByText(text)).toBeOnTheScreen();
    expect(dots()).toEqual(['Thursday 24 December, all meals logged']);
  });

  it('today it became shorter: never more than all of them', async () => {
    const [breakfast, snack] = logsOf(['Breakfast', 'Mid Morning Snack'], 5, TODAY);
    await open({ plan: planOf(['Breakfast']), meals: meals({ logs: [breakfast, snack] }) });
    for (const text of ['2 of 5', '2 of 5 logged']) expect(screen.getByText(text)).toBeOnTheScreen();
    expect(dots()).toEqual([]);
    const short = plannedMeal({ day: { meals: 1, calories: 400, protein: 20 } });
    await screen.rerender(view({ plan: planOf(['Breakfast']), meals: meals({ logs: [{ ...breakfast, planned: short }, { ...snack, planned: short }] }) }));
    for (const text of ['2 of 2', '2 of 2 logged']) expect(screen.getByText(text)).toBeOnTheScreen();
    expect(dots()).toEqual(['Tuesday 29 December, today, all meals logged']);
  });

  it('there is no plan any more: the day keeps the one it had', async () => {
    await open({ plan: known(null), day: DAY, meals: meals({ logs: logsOf(THREE, 5) }) });
    for (const text of ['3 of 5', '3 of 5 logged']) expect(screen.getByText(text)).toBeOnTheScreen();
    expect(dots()).toEqual([]);
  });

  it('there never was one: a day with all five meals has its dot', async () => {
    const logs = logsOf(FIVE, 0).map((log) => ({ ...log, status: 'other' as const, planned: null }));
    await open({ plan: known(null), day: DAY, meals: meals({ logs }) });
    expect(dots()).toEqual(['Thursday 24 December, all meals logged']);
    expect(screen.queryByText(/ of /)).toBeNull();
  });
});

describe('at midnight', () => {
  const logs = [shown(), shown({ id: mealId(5), date: '2026-12-26' })];

  it('the strip moves on, and today is the new day', async () => {
    await open({ meals: meals({ logs }) });
    expect(screen.getByText('1 of 5 logged')).toBeOnTheScreen();
    mockToday = '2026-12-30';
    await screen.rerender(view({ meals: meals({ logs }) }));
    expect(chosen()).toEqual(['Wednesday 30 December, today']);
    expect(names()).not.toContain('Wednesday 23 December');
    expect(screen.getByText('0 of 5 logged')).toBeOnTheScreen();
  });

  it('a day that was chosen stays chosen', async () => {
    await open({ day: '2026-12-26', meals: meals({ logs }) });
    mockToday = '2026-12-30';
    await screen.rerender(view({ day: '2026-12-26', meals: meals({ logs }) }));
    expect(chosen()).toEqual(['Saturday 26 December']);
  });
});

describe('logging', () => {
  it('"Ate as planned" and "Skipped" save the meal of the open day with what was planned', async () => {
    await open({ day: '2026-12-26' });
    await press(/^Breakfast/);
    await press('Ate as planned, Breakfast');
    expect(mockSaveMeal.mock.calls).toEqual([[CLIENT, {
      id: expect.stringMatching(/^[0-9a-f-]{36}$/), user_id: CLIENT, date: '2026-12-26', meal_type: 'Breakfast', status: 'as_planned', planned: plannedMeal(),
      items: null, calories: null, protein: null, carbs: null, fats: null, photo: null, note: null,
    }]]);
    await screen.unmount();
    await open({ day: '2026-12-26' });
    await press(/^Dinner/);
    await press('Skipped, Dinner');
    expect(mockSaveMeal.mock.lastCall?.[1]).toMatchObject({ meal_type: 'Dinner', status: 'skipped', planned: { description: 'Dal and roti' } });
  });

  it('the second tap of a double one falls on another card, because they move up: it does nothing there', async () => {
    jest.useFakeTimers();
    try {
      await open();
      await press('Skipped, Breakfast');
      await screen.rerender(view({ meals: meals({ logs: [shown({ status: 'skipped', calories: null })] }) }));
      await press('Ate as planned, Mid-morning snack');
      await press(/^Anything else/);
      expect(mockSaveMeal).toHaveBeenCalledTimes(1);
      expect(mockPush).not.toHaveBeenCalled();
      // A moment later it is a tap of its own.
      await act(async () => { jest.advanceTimersByTime(600); });
      await press('Ate as planned, Mid-morning snack');
      expect(mockSaveMeal).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });

  it('"Something else", a logged meal and "Anything else" open the page of that meal and day', async () => {
    await open({ meals: meals({ logs: [shown()] }) });
    await press('Something else, Mid-morning snack');
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/meal', params: { day: TODAY, meal: 'Mid Morning Snack' } });
    await press(/^Breakfast\. As planned/);
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/meal', params: { day: TODAY, meal: 'Breakfast' } });
    await press(/^Anything else/);
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/meal', params: { day: TODAY, meal: 'Extra' } });
    expect(mockSaveMeal).not.toHaveBeenCalled();
  });

  it('a refused meal is sent again as it is', async () => {
    const log = other({ delivery: 'blocked', note: 'Lovely' });
    await open({ meals: meals({ logs: [log] }) });
    await press('Try again, Breakfast');
    expect(mockSaveMeal.mock.calls).toEqual([[CLIENT, otherMeal({ note: 'Lovely' })]]);
  });

  it('a photo is asked for again', async () => {
    mockPhotosOf.mockReturnValue({ kind: 'unavailable' });
    await open({ meals: meals({ logs: [other({ photo: 'a' })] }) });
    await press('Try again, photo of Breakfast');
    expect(mockRetryPhotos).toHaveBeenCalledTimes(1);
  });
});

it('the shown day is offered to its check-in, and only when its meals could be read', async () => {
  const logs = wholeDay('2026-12-26');
  await open({ day: '2026-12-26', meals: meals({ logs }) });
  expect(mockOffer).toHaveBeenLastCalledWith(expect.objectContaining({ date: '2026-12-26', today: TODAY }));
  expect((mockOffer.mock.lastCall[0].day as { log: ShownMeal | null }[]).flatMap(({ log }) => log ?? [])).toEqual(logs);
  await screen.unmount();
  mockOffer.mockClear();
  await open({ day: '2026-12-26', meals: meals({ logs, state: 'error' }) });
  expect(mockOffer).not.toHaveBeenCalled();
});

describe('a meal that was asked for, as by "Log" on Home', () => {
  /** The cards that were to be brought into view. */
  const cardsShown = () => onAskedCard.mock.calls.map(([card]) => card && card.props.testID);
  const expanded = () => screen.getAllByRole('button').filter((one) => one.props.accessibilityState?.expanded).map((one) => one.props.accessibilityLabel as string);
  const nextFrame = () => act(async () => { await new Promise((resolve) => { requestAnimationFrame(resolve); }); });

  it('is open and is brought into view; then it is the client’s to close', async () => {
    await open({ askedMeal: 'Dinner' });
    await nextFrame();
    expect(expanded()).toEqual([expect.stringMatching(/^Dinner\./)]);
    expect(names()).toContain('Ate as planned, Dinner');
    expect(cardsShown()).toEqual(['meal-Dinner']);

    await screen.rerender(view());   // it has left the address
    expect(expanded()).toHaveLength(1);
    await press(/^Dinner\./);
    await nextFrame();
    expect(expanded()).toEqual([]);
    expect(cardsShown()).toHaveLength(1);

    await screen.rerender(view({ askedMeal: 'Dinner' }));   // "Log" once more
    await nextFrame();
    expect(expanded()).toHaveLength(1);
    expect(cardsShown()).toHaveLength(2);
  });

  it('waits until the plan and the meals are there', async () => {
    await open({ askedMeal: 'Dinner', plan: { kind: 'loading' } });
    await nextFrame();
    await screen.rerender(view({ askedMeal: 'Dinner', meals: meals({ state: 'loading' }) }));
    await nextFrame();
    expect(onAskedCard).not.toHaveBeenCalled();
    await screen.rerender(view({ askedMeal: 'Dinner' }));
    await nextFrame();
    expect(cardsShown()).toEqual(['meal-Dinner']);
  });

  it('that is logged by now is brought into view, and isn’t opened by itself; one that isn’t in the plan is nowhere', async () => {
    await open({ askedMeal: 'Dinner', meals: meals({ logs: [shown({ meal_type: 'Dinner' })] }) });
    await nextFrame();
    expect(expanded()).toEqual([]);
    expect(mockPush).not.toHaveBeenCalled();
    await screen.unmount();
    await open({ askedMeal: 'Dinner', plan: known(dayPlan({ meals: dayPlan().meals.slice(0, 2) })) });
    await nextFrame();
    expect(expanded()).toEqual([]);
    expect(cardsShown()).toEqual(['meal-Dinner', null]);
  });
});

describe('without a plan', () => {
  it('five meals and one more, each with "Log meal"; the sums alone', async () => {
    await open({ plan: known(null), meals: meals({ logs: [other({ planned: null })] }) });
    expect(screen.getByTestId('day-summary').props.accessibilityLabel).toBe('1 meal logged. 515 kcal. 28 g protein. Your coach sees your meals.');
    expect(cards()).toHaveLength(6);
    expect(names().filter((name) => name.startsWith('Log meal'))).toEqual(['Log meal, Mid-morning snack', 'Log meal, Lunch', 'Log meal, Evening snack', 'Log meal, Dinner', 'Log meal, Anything else']);
    expect(screen.queryByText(/ of |plan|Next/)).toBeNull();
    await press('Log meal, Lunch');
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/meal', params: { day: TODAY, meal: 'Lunch' } });
  });
});

describe('until it is known', () => {
  it.each([['the plan', { plan: { kind: 'loading' } as const }], ['the meals', { meals: meals({ state: 'loading' }) }]])('%s is being read: nothing says that there is no plan or no meal', async (_name, change) => {
    await open(change);
    expect(screen.getByTestId('meals-loading', { includeHiddenElements: true })).toBeOnTheScreen();
    expect(screen.queryByText(/plan|logged|kcal|Log meal|Next/i)).toBeNull();
    expect(names()).toHaveLength(7);   // only the days
    expect(names().join()).not.toMatch(/logged/);
  });

  it('the plan couldn’t be read: it can be tried again, and no meal is logged as if there were none', async () => {
    const onRetry = jest.fn();
    await open({ plan: { kind: 'error', title: 'Meal plan didn’t load', onRetry } });
    expect(screen.getByText('Meal plan didn’t load')).toBeOnTheScreen();
    expect(screen.queryByText(/Log meal|logged/)).toBeNull();
    await press('Try again');
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('the meals couldn’t be read: it says so, nothing is called empty, and logging works', async () => {
    const waiting = shown({ meal_type: 'Lunch', delivery: 'queued' });
    await open({ meals: meals({ state: 'error', logs: [waiting] }) });
    expect(screen.getByText('Your logged meals couldn’t be loaded')).toBeOnTheScreen();
    expect(screen.queryByText(/of 5|1,800|Next/)).toBeNull();
    expect(names().join()).not.toMatch(/all meals logged/);
    expect(names()).toContain('Lunch. As planned: Oats with milk, 400 kcal.');
    await press('Try again');
    expect(refresh).toHaveBeenCalledTimes(1);
    await press(/^Breakfast/);
    await press('Ate as planned, Breakfast');
    expect(mockSaveMeal).toHaveBeenCalledTimes(1);
  });
});

it('at 320 px with large text everything is there', async () => {
  mockWindow = { width: 320, height: 640, scale: 2, fontScale: 1.6 };
  await open({ meals: meals({ logs: [other()] }) });
  for (const text of ['0 of 5 on plan', '515 of 1,800 kcal', '1 of 5 logged', 'Different', 'Next']) expect(screen.getByText(text)).toBeOnTheScreen();
  expect(within(screen.getByTestId('meal-answers')).getAllByRole('button')).toHaveLength(3);
});

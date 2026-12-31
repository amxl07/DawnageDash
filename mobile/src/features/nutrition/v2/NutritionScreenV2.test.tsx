/* eslint-disable @typescript-eslint/no-require-imports */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AppState, ScrollView, View } from 'react-native';

import { FloatingTabBarContext } from '@/components/navigation/NavigationChrome';
import { CLIENT, mealId, mealLog, mealServer, otherMeal, plannedMeal, reply, TODAY } from '@/features/meals/mealFixture';
import { flushMealOutbox, keepMeal, removeMeal, subscribeMealDelivery } from '@/features/meals/mealOutbox';
import { photoPath, photoServer } from '@/features/meals/photoFixture';
import { afterMealDelivery } from '@/features/meals/useMeals';
import type { Meal, MealPointer } from '@/hooks/usePlans';
import { NutritionScreenV2, type NutritionScreenProps } from './NutritionScreenV2';

const mockServer = mealServer();
const mockPhotos = photoServer();
type Read<Data> = { data?: Data; isLoading: boolean; isError: boolean; refetch: () => void };
const read = <Data,>(data: Data): Read<Data> => ({ data, isLoading: false, isError: false, refetch: jest.fn() });
const mockFoodList = jest.fn();
let mockMeal: Read<{ meals: Meal[]; pointer: MealPointer | null }>;
let mockProfile: Read<object | null>;
let mockCheckIns: { date: string; calorie_intake: number | null }[] = [];
let mockReduced = true;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }) }));
jest.mock('@/hooks/usePlans', () => ({ useMealPlan: () => mockMeal, useUserProfile: () => mockProfile }));
jest.mock('@/hooks/useDashboardData', () => ({ useRecentCheckIns: () => ({ data: mockCheckIns }) }));
jest.mock('@/lib/query-client', () => ({ useIsOnline: () => true }));
jest.mock('@/features/meals/useFoodList', () => ({ useFoodList: (wanted: boolean) => mockFoodList(wanted) }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: '11111111-1111-4111-8111-111111111111' } }) }));
jest.mock('@/lib/env', () => ({ supabaseUrl: 'https://fixture.supabase.co' }));
jest.mock('@/lib/supabase', () => ({ supabase: { auth: { refreshSession: async () => ({ error: null }) }, from: (table: string) => mockServer.from(table), storage: { from: (bucket: string) => mockPhotos.storage.from(bucket) } } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: mockReduced, enabled: !mockReduced }) }));
jest.mock('@/lib/haptics', () => ({ selectionAsync: jest.fn(async () => undefined) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }), useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]) }));
jest.mock('expo-router/react-navigation', () => ({
  useScrollToTop: () => undefined, useIsFocused: () => true, useRoute: () => ({ key: 'nutrition' }),
  useNavigationState: (pick: (state: object) => unknown) => pick({ index: 0, routes: [{ key: 'nutrition' }] }),
}));

const MEALS: Meal[] = [
  { meal_type: 'Breakfast', description: 'Oats with milk\nOats · 60 g', calories: 400, protein: 20, carbs: 50, fats: 9, items: null },
  { meal_type: 'Dinner', description: 'Dal and roti', calories: 600, protein: 30, carbs: 70, fats: 15, items: null },
];
const NOTHING_READ = { data: undefined, isLoading: true, isError: false, refetch: jest.fn() };
const onView = jest.fn();
let client: QueryClient;
let stop: () => void;
const open = (props: Partial<NutritionScreenProps> = {}) => render(
  <QueryClientProvider client={client}><NutritionScreenV2 view="today" day={null} onView={onView} onDay={jest.fn()} askedMeal={null} onMealShown={jest.fn()} {...props} /></QueryClientProvider>,
);
const names = () => screen.getAllByRole('button').map((one) => one.props.accessibilityLabel as string);
/** Until nothing is read any more, and once more: the page is told a moment after a read has ended. */
const settled = () => act(async () => {
  for (let quiet = 0; quiet < 2; quiet = client.isFetching() ? 0 : quiet + 1) await new Promise((resolve) => { setTimeout(resolve, 5); });
});
/** The day is there, and the offer below it has read what it needs, too. */
const ready = async () => { await waitFor(() => expect(screen.getByText('Today’s meals')).toBeOnTheScreen()); await settled(); };

beforeEach(async () => {
  jest.clearAllMocks();
  jest.useFakeTimers({ doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'nextTick', 'queueMicrotask'], now: new Date(2026, 11, 29, 18, 0) });
  jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove: jest.fn() } as never);
  await require('@react-native-async-storage/async-storage').clear();
  Object.assign(mockServer, { logs: [], replies: [], calls: [], trouble: () => null });
  Object.assign(mockPhotos, { photos: new Map(), calls: [] });
  mockCheckIns = [];
  mockReduced = true;
  mockMeal = read({ pointer: { calories: 1000, dietType: 'Vegetarian' }, meals: MEALS });
  mockProfile = read<object | null>({ supplements_data: JSON.stringify([{ id: 's1', name: 'Creatine', serving: '5 g', timing: 'With breakfast' }]), nutrition_note: 'Keep meals simple this week.' });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: 'always' } } });
  stop = subscribeMealDelivery((event) => afterMealDelivery(client, event));   // as useOutboxFlusher does
});
afterEach(async () => { await settled(); await cleanup(); stop(); client.clear(); jest.useRealTimers(); });

it('today: the meals of the plan, and nothing of the plan’s own page', async () => {
  await open();
  await ready();
  for (const text of ['Nutrition', 'MEAL CHECK-IN', '0 of 1,000 kcal', '0 of 50 g protein']) expect(screen.getByText(text)).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Today' })).toBeSelected();
  expect(screen.queryByText(/Daily target|Creatine|Keep meals simple|Your meals/)).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Plan' }));
  expect(onView).toHaveBeenLastCalledWith('plan');
});

it('the plan: the page as it was', async () => {
  await open({ view: 'plan' });
  await settled();
  for (const text of ['Nutrition', 'TUESDAY’S PLAN', 'Daily target', 'Vegetarian', 'Your meals', 'Oats with milk', '1,000 kcal · 50 g protein', 'Supplements', 'Creatine', 'Coach notes', 'Keep meals simple this week.']) expect(screen.getByText(text)).toBeOnTheScreen();
  expect(screen.getByLabelText('Daily target, 1,000 kcal, Vegetarian')).toBeOnTheScreen();
  expect(names()).toEqual(['Today', 'Plan', 'Breakfast, 400 kcal']);
  expect(screen.queryByText(/logged|Next|Ate as planned/)).toBeNull();
});

it('one tap: the meal is there at once, and with the coach', async () => {
  await open();
  await ready();
  await fireEvent.press(screen.getByRole('button', { name: 'Ate as planned, Breakfast' }));
  await waitFor(() => expect(screen.getByText('1 of 2 logged')).toBeOnTheScreen());
  await settled();
  expect(mockServer.logs).toMatchObject([{ user_id: CLIENT, date: TODAY, meal_type: 'Breakfast', status: 'as_planned', calories: 400, planned: { day: { meals: 2, calories: 1000, protein: 50 } } }]);
  for (const text of ['400 of 1,000 kcal', '20 of 50 g protein', '1 of 2']) expect(screen.getByText(text)).toBeOnTheScreen();
  expect(names()).toContain('Breakfast. As planned: Oats with milk, 400 kcal.');
  expect(names()).toContain('Ate as planned, Dinner');
});

it('before the plan is read nothing says that there is none, also once the meals are there', async () => {
  mockMeal = NOTHING_READ;
  await open();
  await settled();
  expect(screen.getByTestId('meals-loading', { includeHiddenElements: true })).toBeOnTheScreen();
  expect(screen.queryByText(/no meal plan|log meal|logged/i)).toBeNull();
});

it('the profile isn’t read, so nobody knows whether there is a plan', async () => {
  mockMeal = { data: undefined, isLoading: false, isError: false, refetch: jest.fn() };
  mockProfile = { data: undefined, isLoading: false, isError: true, refetch: jest.fn() };
  await open();
  await settled();
  expect(screen.getByText('Nutrition couldn’t load')).toBeOnTheScreen();
  expect(screen.queryByText(/log meal/i)).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
  expect(mockProfile.refetch).toHaveBeenCalledTimes(1);
});

it('without a signal, and neither the profile nor the plan was ever read: nobody is taken for a client without a plan, though the meals are known', async () => {
  const NEVER_READ = { data: undefined, isLoading: false, isError: false, refetch: jest.fn() };   // it waits, so it isn't "loading"
  mockMeal = NEVER_READ;
  mockProfile = NEVER_READ;
  mockServer.logs = [mealLog()];
  await open();
  await settled();
  expect(client.getQueryData(['meals', CLIENT, 'logs'])).toHaveLength(1);
  expect(screen.queryAllByText(/log meal|logged|Today’s meals/i).map((one) => one.props.children)).toEqual([]);
  expect(screen.getByTestId('meals-loading', { includeHiddenElements: true })).toBeOnTheScreen();
  expect(mockFoodList).not.toHaveBeenCalledWith(true);
});

it('a client without a plan can log, too', async () => {
  mockMeal = { data: undefined, isLoading: false, isError: false, refetch: jest.fn() };
  mockProfile = read<object | null>({ supplements_data: null, nutrition_note: null });
  await open();
  await ready();
  expect(names().filter((name) => name.startsWith('Log meal'))).toHaveLength(6);
});

it('the meals couldn’t be read, and then they are', async () => {
  mockServer.trouble = () => 'no signal';
  await open();
  await waitFor(() => expect(screen.getByText('Your logged meals couldn’t be loaded')).toBeOnTheScreen());
  mockServer.trouble = () => null;
  await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(screen.queryByText('Your logged meals couldn’t be loaded')).toBeNull());
  await settled();
  expect(screen.getByText('0 of 2 logged')).toBeOnTheScreen();
});

it('the meals can’t be read, but one can be saved: it stays logged, and the page stays while they are asked for again', async () => {
  const skeleton = () => screen.queryByTestId('meals-loading', { includeHiddenElements: true });
  const couldnt = () => screen.queryByText('Your logged meals couldn’t be loaded');
  const logged = 'Breakfast. As planned: Oats with milk, 400 kcal.';
  let answer!: () => void;
  mockServer.trouble = ({ table, method }) => (table === 'meal_logs' && method === 'select' ? 'no signal' : null);
  await open();
  await waitFor(() => expect(couldnt()).toBeOnTheScreen());

  // Once it is sent the meals are asked for again: held here, and then it fails.
  mockServer.trouble = ({ table, method }) => (table === 'meal_logs' && method === 'select' ? new Promise((resolve) => { answer = () => resolve('no signal'); }) : null);
  await fireEvent.press(screen.getByRole('button', { name: /^Breakfast/ }));
  await fireEvent.press(screen.getByRole('button', { name: 'Ate as planned, Breakfast' }));
  await waitFor(() => expect(mockServer.logs).toHaveLength(1));
  await waitFor(() => expect(client.isFetching({ queryKey: ['meals', CLIENT, 'logs'] })).toBe(1));
  expect(skeleton()).toBeNull();
  expect(couldnt()).toBeOnTheScreen();
  expect(names()).toContain(logged);
  expect(names()).toContain('Trying again…');
  await act(async () => { answer(); });
  await settled();
  expect(skeleton()).toBeNull();
  expect(couldnt()).toBeOnTheScreen();
  expect(names()).toContain(logged);
  expect(screen.queryByText(/ of \d/)).toBeNull();   // it isn't the whole day

  mockServer.trouble = () => null;
  await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(screen.getByText('1 of 2 logged')).toBeOnTheScreen());
  await settled();
  expect(couldnt()).toBeNull();
  expect(names()).toContain(logged);
});

describe('a meal that is logged with foods, a photo and a note, and that Today doesn’t know of', () => {
  const PHOTO = photoPath('breakfast_1.webp');
  const there = mealLog({ ...otherMeal(), photo: PHOTO, note: 'Lunch out' });
  const itsCard = 'Breakfast. Different. Eaten: Rice, white, cooked · Chicken curry, 515 kcal. Planned: Oats with milk, 400 kcal. With a photo. Your coach replied: Good start.';
  const isUntouched = () => {
    expect(mockServer.logs).toEqual([there]);
    expect(mockServer.replies).toEqual([reply()]);
    expect([...mockPhotos.photos.keys()]).toEqual([PHOTO]);
    expect(mockPhotos.calls.filter((call) => call.what === 'remove')).toEqual([]);
  };
  beforeEach(() => {
    mockServer.logs = [there];
    mockServer.replies = [reply()];
    mockPhotos.photos = new Map([[PHOTO, { type: 'image/webp', bytes: 100 }]]);
  });

  it.each(['Ate as planned', 'Skipped'])('because the meals couldn’t be read: "%s" leaves it as it is, and it is shown', async (words) => {
    mockServer.trouble = ({ table, method, from }) => (table === 'meal_logs' && method === 'select' && 'date' in from ? 'no signal' : null);
    await open();
    await waitFor(() => expect(screen.getByText('Your logged meals couldn’t be loaded')).toBeOnTheScreen());
    await fireEvent.press(screen.getByRole('button', { name: /^Breakfast/ }));
    await fireEvent.press(screen.getByRole('button', { name: `${words}, Breakfast` }));
    await waitFor(() => expect(names()).toContain(itsCard));
    await settled();
    isUntouched();
    expect(names()).toContain(itsCard);
  });

  it.each(['Ate as planned', 'Skipped'])('because the app began without a signal and what it kept is older: "%s" leaves it as it is, and it is shown once the signal is back', async (words) => {
    client.setQueryData(['meals', CLIENT, 'logs'], []);
    client.setQueryData(['meals', CLIENT, 'answers'], []);
    mockServer.trouble = () => 'no signal';
    await open();
    await ready();
    expect(screen.getByText('0 of 2 logged')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: `${words}, Breakfast` }));
    await waitFor(() => expect(screen.getByText('1 of 2 logged')).toBeOnTheScreen());
    await settled();
    expect(names()).not.toContain(itsCard);
    mockServer.trouble = () => null;
    await act(async () => { await flushMealOutbox(CLIENT); });   // as useOutboxFlusher does
    await waitFor(() => expect(names()).toContain(itsCard));
    await settled();
    isUntouched();
  });
});

it('a meal with foods that was taken back without a signal, and then "Ate as planned": the foods go', async () => {
  mockServer.logs = [mealLog({ ...otherMeal(), id: mealId(7) })];
  await open();
  await ready();
  mockServer.trouble = () => 'no signal';
  const { created_at: _created, updated_at: seen, photo_removed_at: _removed, ...shown } = mockServer.logs[0];
  await act(async () => { await removeMeal(CLIENT, shown, seen); });   // as the page of the meal does
  await waitFor(() => expect(names()).toContain('Ate as planned, Breakfast'));
  await fireEvent.press(screen.getByRole('button', { name: 'Ate as planned, Breakfast' }));
  await settled();
  mockServer.trouble = () => null;
  await act(async () => { await flushMealOutbox(CLIENT); });
  await settled();
  expect(mockServer.logs).toMatchObject([{ id: mealId(7), status: 'as_planned', items: null, calories: 400 }]);
  expect(names()).toContain('Breakfast. As planned: Oats with milk, 400 kcal.');
});

it('the food list is fetched only after Nutrition’s own things', async () => {
  let arrive!: () => void;
  const held = new Promise<null>((resolve) => { arrive = () => resolve(null); });
  mockServer.trouble = () => held;
  await open();
  expect(mockFoodList.mock.calls.every(([wanted]) => wanted === false)).toBe(true);
  await act(async () => { arrive(); });
  await ready();
  expect(mockFoodList).toHaveBeenLastCalledWith(true);
});

it('a meal that was asked for opens and comes into view once everything is read, and is told so once', async () => {
  // The test renderer has no places of its own: here every card stands 500 down the page.
  const measure = jest.spyOn(View.prototype, 'measureLayout').mockImplementation((_page, tell) => tell(0, 500, 350, 160));
  const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo');
  const onMealShown = jest.fn();
  await open({ askedMeal: 'Dinner', onMealShown });
  await ready();
  await waitFor(() => expect(onMealShown).toHaveBeenCalledTimes(1));
  expect(names()).toContain('Skipped, Dinner');
  expect(scrollTo.mock.calls).toEqual([[{ y: 420, animated: false }]]);
  measure.mockRestore();
});

describe('the question about the check-in', () => {
  const breakfast = () => mealLog({ planned: plannedMeal({ day: { meals: 2, calories: 1000, protein: 50 } }) });
  /** From the top: the question, and the cards by their meals. */
  const order = () => screen.getAllByTestId(/^(check-in-question|meal-(Breakfast|Dinner|Extra))$/).map(({ props }) => props.testID);
  /** 700 of the page are on the screen, and the bar covers the last 80 of them: it lies 16 above the edge, and a page ends 32 above it. */
  const openHere = async (y: number) => {
    await render(
      <QueryClientProvider client={client}><FloatingTabBarContext value={112}>
        <NutritionScreenV2 view="today" day={null} onView={onView} onDay={jest.fn()} askedMeal={null} onMealShown={jest.fn()} />
      </FloatingTabBarContext></QueryClientProvider>,
    );
    await ready();
    const list = screen.getByTestId('nutrition');
    await fireEvent(list, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 700 } } });
    await fireEvent.scroll(list, { nativeEvent: { contentOffset: { x: 0, y }, layoutMeasurement: { width: 390, height: 700 } } });
  };
  // The test renderer has no places of its own: the question stands 600 down the page and is 98 high.
  let measure: jest.SpyInstance;
  let scrollTo: jest.SpyInstance;
  beforeEach(() => {
    measure = jest.spyOn(View.prototype, 'measureLayout').mockImplementation((_page, tell) => tell(0, 600, 350, 98));
    scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockClear();
    mockCheckIns = [{ date: TODAY, calorie_intake: null }];
    mockServer.logs = [breakfast()];
  });
  afterEach(() => { measure.mockRestore(); });
  const logDinner = async () => {
    await fireEvent.press(screen.getByRole('button', { name: 'Ate as planned, Dinner' }));
    await waitFor(() => expect(screen.getByText('Add 1,000 kcal to today’s check-in?')).toBeOnTheScreen());
    await settled();
    await act(async () => { await new Promise((resolve) => { requestAnimationFrame(resolve); }); });
  };

  it('comes up below the last meal’s card once that is logged, and the page scrolls just as far as it takes to show all of it', async () => {
    await openHere(0);
    expect(order()).toEqual(['meal-Breakfast', 'meal-Dinner', 'meal-Extra']);
    await logDinner();
    expect(order()).toEqual(['meal-Breakfast', 'meal-Dinner', 'check-in-question', 'meal-Extra']);
    // It ends at 4 + 600 + 98, and 8 stay free below it: 710, where the page showed 620.
    expect(scrollTo.mock.calls).toEqual([[{ y: 90, animated: false }]]);
  });

  it('moves there, unless Reduce Motion is on', async () => {
    mockReduced = false;
    await openHere(50);
    await logDinner();
    expect(scrollTo.mock.calls).toEqual([[{ y: 90, animated: true }]]);
  });

  it('nothing is scrolled when all of it is on the screen, or when the client has scrolled past it', async () => {
    await openHere(90);
    await logDinner();
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it('one that is higher than the screen is shown from its beginning', async () => {
    measure.mockImplementation((_page, tell) => tell(0, 600, 350, 900));
    await openHere(0);
    await logDinner();
    expect(scrollTo.mock.calls).toEqual([[{ y: 604, animated: false }]]);
  });

  it.each([[300, 188], [40, 0]])('was at the top, and then a meal is changed on its page: the cards stay where they were, scrolled %s', async (from, to) => {
    mockServer.logs = [breakfast(), mealLog({ ...breakfast(), id: mealId(2), meal_type: 'Dinner', calories: 600 })];
    measure.mockImplementation((_page, tell) => tell(0, 100, 350, 98));   // seen all the time
    await openHere(from);
    expect(order()).toEqual(['check-in-question', 'meal-Breakfast', 'meal-Dinner', 'meal-Extra']);
    await fireEvent(screen.getByTestId('question-at-the-top'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 350, height: 112 } } });
    await act(async () => { await keepMeal(CLIENT, otherMeal(), mockServer.logs[0].updated_at); });   // as the page of the meal does
    await settled();
    expect(order()).toEqual(['meal-Breakfast', 'check-in-question', 'meal-Dinner', 'meal-Extra']);
    expect(scrollTo.mock.calls).toEqual([[{ y: to, animated: false }]]);
  });
});

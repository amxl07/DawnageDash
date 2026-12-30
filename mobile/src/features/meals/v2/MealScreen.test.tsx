/* eslint-disable @typescript-eslint/no-require-imports */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { AccessibilityInfo, Alert, AppState, type AlertButton } from 'react-native';

import { CoachContext } from '@/features/coach/coachContext';
import { FULL_VIEW } from '@/features/coach/coachFixture';
import { NutritionScreenV2 } from '@/features/nutrition/v2/NutritionScreenV2';
import type { Meal, MealPointer } from '@/hooks/usePlans';
import type { LoggedMealType, MealLog } from '../../../../../shared/meal-log';
import { at, CLIENT, dayPlan, food, mealId, mealLog, mealServer, otherMeal, plannedMeal, reply, TODAY, typedFood } from '../mealFixture';
import { flushMealOutbox, readMealOutbox, saveMeal, subscribeMealDelivery } from '../mealOutbox';
import { find, keep } from '../mealPhotoFiles';
import { photoPath, photoPhone, photoServer } from '../photoFixture';
import { afterMealDelivery } from '../useMeals';
import { MealScreen } from './MealScreen';

const mockServer = mealServer();
const mockPhotos = photoServer();
const mockChoose = jest.fn<Promise<{ path: string; uri: string } | null>, unknown[]>();
type Read<Data> = { data?: Data; isLoading: boolean; isError: boolean; refetch: () => void };
const read = <Data,>(data: Data): Read<Data> => ({ data, isLoading: false, isError: false, refetch: jest.fn() });
let mockMeal: Read<{ meals: Meal[]; pointer: MealPointer | null }>;
let mockProfile: Read<object | null>;
let mockParams: Record<string, string | string[]>;
/** What asks before the page is left, when something does; as the navigation has it. */
let mockGuard: ((event: { data: { action: unknown } }) => void) | null = null;
const mockLeft = jest.fn();
const mockGo = (action: string) => () => (mockGuard ? mockGuard({ data: { action } }) : mockLeft(action));
const mockRouter = { canGoBack: jest.fn(() => true), back: mockGo('back'), replace: (to: unknown) => mockGo(String(to))(), push: jest.fn() };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }) }));
jest.mock('expo-router', () => {
  const React = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return {
    useRouter: () => mockRouter, useLocalSearchParams: () => mockParams, useFocusEffect: (effect: () => void) => React.useEffect(effect, [effect]),
    Redirect: ({ href }: { href: string }) => React.createElement(Text, null, `to ${href}`),
  };
});
jest.mock('expo-router/react-navigation', () => ({
  useScrollToTop: () => undefined, useNavigation: () => ({ dispatch: (action: unknown) => mockLeft(action) }),
  usePreventRemove: (prevents: boolean, asks: typeof mockGuard) => { mockGuard = prevents ? asks : null; },
  // For Today.
  useIsFocused: () => true, useRoute: () => ({ key: 'nutrition' }),
  useNavigationState: (pick: (state: object) => unknown) => pick({ index: 0, routes: [{ key: 'nutrition' }] }),
}));
jest.mock('@/hooks/usePlans', () => ({ useMealPlan: () => mockMeal, useUserProfile: () => mockProfile }));
jest.mock('@/hooks/useDashboardData', () => ({ useRecentCheckIns: () => ({ data: [] }) }));
jest.mock('@/lib/query-client', () => ({ useIsOnline: () => true }));
jest.mock('@/lib/offline-state', () => ({ useAppOffline: () => false, useInlineOfflineNotice: () => false }));
jest.mock('@/lib/haptics', () => ({ selectionAsync: jest.fn(async () => undefined), notificationAsync: jest.fn(async () => undefined), NotificationFeedbackType: { Success: 'success' } }));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: '11111111-1111-4111-8111-111111111111' } }) }));
jest.mock('@/lib/env', () => ({ supabaseUrl: 'https://fixture.supabase.co' }));
jest.mock('@/lib/supabase', () => ({ supabase: { auth: { refreshSession: async () => ({ error: null }) }, from: (table: string) => mockServer.from(table), storage: { from: (bucket: string) => mockPhotos.storage.from(bucket) } } }));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
// The number by which a phone finds a part of the page; here it is that part itself.
jest.mock('react-native', () => Object.defineProperty(Object.create(jest.requireActual('react-native')), 'findNodeHandle', { value: (part: unknown) => part }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('expo-image', () => ({ Image: 'ExpoImage' }));
jest.mock('../useFoodList', () => ({ useFoodList: () => ({ state: 'ready', foods: [], retry: () => undefined }) }));
jest.mock('../mealPhoto', () => ({ ...jest.requireActual('../mealPhoto'), chooseMealPhoto: (...args: unknown[]) => mockChoose(...args) }));
jest.mock('@gorhom/bottom-sheet', () => {
  const React = jest.requireActual('react');
  const { TextInput, View } = jest.requireActual('react-native');
  const Modal = React.forwardRef(function MockModal({ children, handleComponent, onDismiss }: any, ref: any) {
    const [open, setOpen] = React.useState(false);
    React.useImperativeHandle(ref, () => ({ present: () => setOpen(true), dismiss: () => { setOpen(false); onDismiss(); } }));
    return open ? React.createElement(View, { testID: 'sheet' }, handleComponent(), children) : null;
  });
  return { BottomSheetModal: Modal, BottomSheetBackdrop: View, BottomSheetScrollView: View, BottomSheetFlatList: () => null, BottomSheetTextInput: TextInput, useBottomSheetTimingConfigs: (config: unknown) => config };
});

const storage = () => require('@react-native-async-storage/async-storage') as { clear: () => Promise<void>; setItem: jest.Mock; getItem: jest.Mock; getAllKeys: () => Promise<string[]> };
const phone = photoPhone({ Directory, File, Paths } as typeof import('expo-file-system'));
const RICE = 'Rice, white, cooked';
const LUNCH = { ...otherMeal({ id: mealId(2), meal_type: 'Lunch' }), planned: plannedMeal({ description: 'Rice', calories: 195, protein: 4.1, items: [food()] }) };
const lunch = (change: Partial<MealLog> = {}) => mealLog({ ...LUNCH, ...change });
const NUTRITION = 'to /(app)/(tabs)/nutrition';
const LOGGED_SINCE = 'This meal was logged since you began. If you save, what you entered replaces it.';
const CHANGED_SINCE = 'This meal was changed since you began. If you save, what you entered replaces it.';
let client: QueryClient;
let stop: () => void;
let alert: jest.SpyInstance;
let clock = 0;

const settled = () => act(async () => { do await new Promise((resolve) => { setTimeout(resolve, 5); }); while (client.isFetching()); });
/** The page of that meal; `day` is today unless it is said. */
async function open(meal: string | string[], day: string | string[] = TODAY) {
  mockParams = { day, meal };
  const page = await render(<QueryClientProvider client={client}><CoachContext value={{ view: FULL_VIEW, small: null, open: null }}><MealScreen /></CoachContext></QueryClientProvider>);
  await settled();
  return page;
}
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = async (name: string | RegExp) => { await fireEvent.press(button(name)); await settled(); };
const has = (...texts: (string | RegExp)[]) => { for (const text of texts) expect(screen.getByText(text)).toBeOnTheScreen(); };
const hasNot = (...texts: (string | RegExp)[]) => { for (const text of texts) expect(screen.queryByText(text)).toBeNull(); };
const names = () => screen.getAllByRole('button').map((one) => one.props.accessibilityLabel as string);
const asked = () => alert.mock.calls.at(-1)?.[0] as string | undefined;
/** The question, and what it says will happen. */
const question = () => alert.mock.calls.at(-1)?.slice(0, 2) as string[] | undefined;
/** Another device wrote, and this one hears of it. */
const elsewhere = async (...logs: MealLog[]) => { mockServer.logs = logs; await act(async () => { void client.invalidateQueries(); }); await settled(); };
const answer = async (text: string) => { await act(async () => { (alert.mock.calls.at(-1)![2] as AlertButton[]).find((each) => each.text === text)!.onPress?.(); }); await settled(); };
const offline = () => { mockServer.trouble = () => 'no signal'; mockPhotos.trouble = () => 'no signal'; };
const online = () => { mockServer.trouble = () => null; mockPhotos.trouble = () => null; };
/** The app is closed at once, as by a phone that needs room, and opened again on the same page. */
async function reopened(meal: LoggedMealType, day = TODAY) { await cleanup(); mockGuard = null; await settled(); return open(meal, day); }
const drafts = async () => (await storage().getAllKeys()).filter((key) => key.startsWith('meal-draft:'));
async function taken(file = 'lunch_1.webp') {
  const path = photoPath(file);
  return { path, uri: await keep(phone.temporary('ImageManipulator', file), path) };
}
const addPhoto = async (photo: { path: string; uri: string }) => { mockChoose.mockResolvedValueOnce(photo); await press('Add a photo'); await answer('Take photo'); };
const planOf = (plan = dayPlan()) => ({ pointer: { calories: 1800, dietType: 'Vegetarian' } as MealPointer, meals: plan.meals as Meal[] });
const written = () => mockServer.calls.filter((call) => call.table === 'meal_logs' && call.method !== 'select').map((call) => call.method);

beforeEach(async () => {
  jest.clearAllMocks();
  jest.useFakeTimers({ doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'nextTick', 'queueMicrotask'], now: new Date(2026, 11, 29, 18, clock += 1) });
  jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove: jest.fn() } as never);
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await storage().clear();
  phone.empty();
  global.fetch = phone.fetch as unknown as typeof fetch;
  Object.assign(mockServer, { logs: [], replies: [], calls: [], now: at('09:30') });
  Object.assign(mockPhotos, { photos: new Map(), calls: [] });
  online();
  mockMeal = read({ ...planOf() });
  mockProfile = read<object | null>({});
  mockRouter.canGoBack.mockReturnValue(true);
  mockGuard = null;
  client = new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: 'always' } } });
  stop = subscribeMealDelivery((event) => afterMealDelivery(client, event));   // as useOutboxFlusher does
});
afterEach(async () => { await settled(); await cleanup(); await settled(); stop(); client.clear(); jest.useRealTimers(); });

describe('the address', () => {
  it.each<[string, string | string[], string | string[]]>([
    ['no day', '', 'Lunch'], ['not a day', 'yesterday', 'Lunch'], ['a day that isn’t in the calendar', '2026-02-30', 'Lunch'], ['tomorrow', '2026-12-30', 'Lunch'], ['longer ago than is read', '2026-11-29', 'Lunch'],
    ['no meal', TODAY, ''], ['a strange meal', TODAY, 'Brunch'], ['a word every object has', TODAY, 'constructor'],
  ])('%s leads back to Nutrition', async (_name, day, meal) => {
    await open(meal, day);
    has(NUTRITION);
    expect(mockServer.calls).toEqual([]);
  });

  it('a day of the last 30 is fine, and is named', async () => {
    await open(['Lunch'], '2026-11-30');
    has('Meal check-in · Mon 30 Nov', 'Lunch', RICE);
  });
});

describe('a meal that isn’t logged', () => {
  it('starts with the plan’s foods; once saved it is with the coach, and the page shows it', async () => {
    await open('Lunch');
    has('Meal check-in', 'Lunch', '150 g');
    await press(`More ${RICE}`);
    await fireEvent.changeText(screen.getByLabelText('Note for your coach, optional'), '  At a wedding ');
    await press('Save to lunch');
    expect(mockServer.logs).toMatchObject([{
      user_id: CLIENT, date: TODAY, meal_type: 'Lunch', status: 'other', items: [{ food_id: 'rice', quantity: 160 }], calories: 208, note: 'At a wedding', photo: null,
      planned: { description: 'Rice', calories: 195, day: { meals: 5, calories: 1800, protein: 100 } },
    }]);
    has(/^Logged /, '208 kcal · 4 g', '195 kcal · 4 g', 'Close to plan', 'At a wedding', 'Your coach will see this meal.');
    expect(names()).not.toContain('Save to lunch');
    await press('Back to meals');
    expect(alert).not.toHaveBeenCalled();
    expect(mockLeft).toHaveBeenCalledWith('back');
  });

  it('with a photo and without a signal: it is there at once, and goes later', async () => {
    offline();
    await open('Extra');
    await addPhoto(await taken('extra_1.webp'));
    await press('Save meal');
    has('Your coach will see this meal.');
    expect(screen.getByTestId('meal-picture').props.source.uri).toMatch(/^file:/);
    await expect(readMealOutbox(CLIENT)).resolves.toMatchObject([{ meal: { meal_type: 'Extra', status: 'other', items: null, calories: null, planned: null, photo: photoPath('extra_1.webp') } }]);
    await expect(find(photoPath('extra_1.webp'))).resolves.not.toBeNull();
    expect(await drafts()).toEqual([]);
  });

  it('is there as soon as it is on the phone, however long its photo takes', async () => {
    let arrive!: () => void;
    await open('Lunch');
    await addPhoto(await taken());
    mockPhotos.trouble = ({ what }) => (what === 'upload' ? new Promise((resolve) => { arrive = () => resolve(null); }) : null);
    await press('Save to lunch');
    has(/^Logged /);
    expect(mockServer.logs).toEqual([]);
    await act(async () => { arrive(); });
    await waitFor(() => expect(mockServer.logs).toHaveLength(1));
  });

  it('it arrives from another device while it is being entered: that is said, and Save replaces it', async () => {
    await open('Lunch');
    await press(`More ${RICE}`);
    await elsewhere(lunch({ items: [typedFood()] }));
    has('160 g', LOGGED_SINCE);
    await press('Save to lunch');
    expect(mockServer.logs).toMatchObject([{ id: mealId(2), items: [{ quantity: 160 }] }]);
    hasNot(LOGGED_SINCE);
  });

  it('it arrives before anything was entered: then it is shown', async () => {
    await open('Lunch');
    await elsewhere(lunch());
    has(/^Logged /);
  });

  it('while it is saved it is known already, and nobody says that somebody else logged it', async () => {
    await open('Lunch');
    await press(`More ${RICE}`);
    const said: boolean[] = [];
    const { getItem } = storage();
    const works = getItem.getMockImplementation()!;
    getItem.mockImplementation(async (key: string) => { await new Promise((resolve) => { setTimeout(resolve, 20); }); return works(key); });
    await fireEvent.press(button('Save to lunch'));
    await waitFor(() => { said.push(screen.queryByText(LOGGED_SINCE) !== null); expect(screen.getByText(/^Logged /)).toBeOnTheScreen(); }, { interval: 1 });
    getItem.mockImplementation(works);
    await settled();
    expect(said).not.toContain(true);
  });

  it('two taps on Save are one meal', async () => {
    await open('Lunch');
    const save = button('Save to lunch');
    await fireEvent.press(save);
    await fireEvent.press(save);
    await settled();
    expect(written()).toEqual(['insert']);
  });

  it('a phone that can’t keep it says so, and everything is still there', async () => {
    await open('Lunch');
    await press(`More ${RICE}`);
    const { setItem } = storage();
    const works = setItem.getMockImplementation();
    setItem.mockImplementation(async (key: string, value: string) => { if (key.includes('outbox')) throw new Error('full'); return works!(key, value); });
    await press('Save to lunch');
    setItem.mockImplementation(works);
    expect(screen.getByRole('alert')).toHaveTextContent('This meal couldn’t be saved on your phone. Try again.');
    has('160 g');
    expect(mockServer.logs).toEqual([]);
  });
});

describe('what was entered and not saved', () => {
  it('the draft comes back', async () => {
    const photo = await taken();
    await open('Lunch');
    await press(`More ${RICE}`);
    await fireEvent.press(screen.getByRole('radio', { name: '1 tsp' }));
    await addPhoto(photo);
    await reopened('Lunch');
    has('160 g', '+40 kcal');
    expect(screen.getByTestId('meal-picture').props.source.uri).toBe(photo.uri);
    await press('Save to lunch');
    expect(mockServer.logs).toMatchObject([{ photo: photo.path, items: [{ quantity: 160 }, { food_id: 'cooking-oil' }] }]);
  });

  it('isn’t there for another meal, or the same one of another day', async () => {
    await open('Lunch');
    await press(`More ${RICE}`);
    await reopened('Lunch', '2026-12-28');
    has('150 g');
    await reopened('Dinner');
    has('No foods yet', 'Dal and roti');
    await reopened('Lunch');
    has('160 g');
  });

  it('its photo is gone, as after the web page was loaded anew: that is said, and nothing is saved in its name', async () => {
    await open('Lunch');
    await addPhoto(await taken());
    await cleanup();
    phone.empty();
    await reopened('Lunch');
    has('The photo isn’t on this device any more. Take it again, or add what you ate.');
    await press('Save to lunch');
    expect(mockServer.logs).toMatchObject([{ photo: null, items: [{ quantity: 150 }] }]);
  });

  it('is gone once the meal is saved', async () => {
    await open('Lunch');
    await press(`More ${RICE}`);
    await waitFor(async () => expect(await drafts()).toHaveLength(1));
    await press('Save to lunch');
    expect(await drafts()).toEqual([]);
  });

  it('comes back also when the meal was logged since, and says so; without it there is the logged meal', async () => {
    await open('Lunch');
    await press(`More ${RICE}`);
    mockServer.logs = [lunch({ items: [typedFood()] })];
    await reopened('Lunch');
    has('160 g', LOGGED_SINCE);
    await press('Back');
    await answer('Discard');
    has(/^Logged /, 'Chicken curry');
    expect(mockLeft).not.toHaveBeenCalled();
    expect(await drafts()).toEqual([]);
  });

  it('changes come back also when only the note was changed elsewhere, and can be saved', async () => {
    mockServer.logs = [lunch({ planned: null })];
    await open('Lunch');
    await press('Change');
    await press(`More ${RICE}`);
    mockServer.logs = [lunch({ planned: null, note: 'From the other phone', updated_at: at('09:45') })];
    await reopened('Lunch');
    has('160 g', CHANGED_SINCE);
    await press('Save changes');
    expect(mockServer.logs).toMatchObject([{ id: mealId(2), items: [{ quantity: 160 }, {}] }]);
    has(/^Logged /);
  });

  it('changes of a meal that was taken back elsewhere come back too; its photo went with it, and nothing is saved in its name', async () => {
    mockServer.logs = [lunch({ planned: null, photo: photoPath('lunch_1.webp') })];
    await open('Lunch');
    await press('Change');
    await press(`More ${RICE}`);
    mockServer.logs = [];
    await reopened('Lunch');
    has('160 g', 'The photo isn’t on this device any more. Take it again, or add what you ate.');
    await press('Save changes');
    expect(mockServer.logs).toMatchObject([{ photo: null, items: [{ quantity: 160 }, {}] }]);
  });

  it('is none when everything is again as it was', async () => {
    await open('Lunch');
    await press(`More ${RICE}`);
    await waitFor(async () => expect(await drafts()).toHaveLength(1));
    await press(`Less ${RICE}`);
    await waitFor(async () => expect(await drafts()).toEqual([]));
  });
});

describe('leaving', () => {
  it('right after everything was put back as it was: what had been written down goes too', async () => {
    mockServer.logs = [lunch({ planned: null })];
    await open('Lunch');
    await press('Change');
    await press(`More ${RICE}`);
    await waitFor(async () => expect(await drafts()).toHaveLength(1));
    await press(`Less ${RICE}`);
    await press('Back');
    expect(alert).not.toHaveBeenCalled();
    has(/^Logged /);
    await waitFor(async () => expect(await drafts()).toEqual([]));
  });

  it('without changes: nothing is asked', async () => {
    await open('Lunch');
    await press('Back');
    expect(alert).not.toHaveBeenCalled();
    expect(mockLeft).toHaveBeenCalledWith('back');
  });

  it('with changes: asks, and either stays or lets everything go, the photo too', async () => {
    await open('Lunch');
    await addPhoto(await taken());
    await press('Back');
    expect(asked()).toBe('Discard this meal?');
    expect(mockLeft).not.toHaveBeenCalled();
    await answer('Keep editing');
    expect(screen.getByTestId('meal-picture')).toBeOnTheScreen();

    await press('Back');
    await answer('Discard');
    expect(mockLeft).toHaveBeenCalledWith('back');
    expect([await drafts(), phone.kept()]).toEqual([[], []]);
  });

  it('opened from outside the app, Back goes to Nutrition', async () => {
    mockRouter.canGoBack.mockReturnValue(false);
    await open('Lunch');
    await press('Back');
    expect(mockLeft).toHaveBeenCalledWith('/(app)/(tabs)/nutrition');
  });

  it('the editor of a logged meal goes back to that meal, and asks when there are changes', async () => {
    mockServer.logs = [lunch({ planned: null })];
    await open('Lunch');
    await press('Change');
    has('Change meal');
    await press('Back');
    expect(alert).not.toHaveBeenCalled();
    has(/^Logged /);

    await press('Change');
    await press(`More ${RICE}`);
    await press('Back');
    expect(asked()).toBe('Discard your changes?');
    await answer('Discard');
    has(/^Logged /);
    expect(mockLeft).not.toHaveBeenCalled();
    expect(mockServer.logs[0].items).toMatchObject([{ quantity: 150 }, {}]);
    expect(await drafts()).toEqual([]);
  });
});

describe('a logged meal', () => {
  it('something else: its photo, its foods, eaten beside planned, the note and the coach’s words', async () => {
    const path = photoPath('lunch_1.webp');
    mockServer.logs = [lunch({ photo: path, note: 'At a wedding' })];
    mockServer.replies = [reply({ meal_log_id: mealId(2), body: 'Nice swap.\nMore dal tomorrow?' })];
    mockPhotos.photos.set(path, { type: 'image/webp', bytes: 100 });
    await open('Lunch');
    has(/^Logged /, 'Different', RICE, '150 g · 195 kcal', 'Chicken curry', '320 kcal', 'Eaten', '515 kcal · 28 g', 'Planned', '195 kcal · 4 g', 'At a wedding', 'Riya · Coach', 'Nice swap.\nMore dal tomorrow?');
    expect(screen.getByTestId('meal-picture').props.source.uri).toMatch(/^https:/);
    expect(names()).toEqual(['Back', 'Change', 'Edit note', 'Change photo', 'Remove photo', 'Back to meals']);
  });

  it('as planned: what the plan was then, also when there is a newer one', async () => {
    mockServer.logs = [mealLog({ planned: plannedMeal({ description: 'Porridge\nHoney · 1 tsp' }) })];
    mockServer.replies = [reply({ liked: true, body: null })];
    await open('Breakfast');
    has('As planned', 'Porridge', 'Honey · 1 tsp', '400 kcal · 20 g protein', 'Riya liked this');
    hasNot('Oats with milk', 'Your coach will see this meal.');
    expect(names()).toEqual(['Back', 'Change', 'Add a note', 'Add a photo', 'Back to meals']);
  });

  it('a skipped one has no photo to add, and says what was planned', async () => {
    mockServer.logs = [mealLog({ status: 'skipped', calories: null, protein: null, carbs: null, fats: null })];
    await open('Breakfast');
    has('Skipped', 'Oats with milk', '400 kcal · 20 g', 'Your coach will see this meal.');
    expect(names()).toEqual(['Back', 'Change', 'Add a note', 'Take back', 'Back to meals']);
  });

  it('only a photo: no numbers, and no 0', async () => {
    mockServer.logs = [lunch({ items: null, calories: null, protein: null, carbs: null, fats: null, photo: photoPath() })];
    await open('Lunch');
    has('No numbers', 'Photo unavailable');
    hasNot(/^0 kcal/);
    expect(names()).not.toContain('Remove photo');
  });

  it('another day says which one', async () => {
    mockServer.logs = [mealLog({ date: '2026-12-28' })];
    await open('Breakfast', '2026-12-28');
    has(/^Mon 28 Dec · Logged Tue 29 Dec/);
  });

  it('is shown whatever became of the plan', async () => {
    mockMeal = { data: undefined, isLoading: false, isError: true, refetch: jest.fn() };
    mockServer.logs = [lunch()];
    await open('Lunch');
    has(/^Logged /, '515 kcal · 28 g');
  });

  it('refused for good: it isn’t with the coach, and can be sent again', async () => {
    mockServer.trouble = ({ method }) => (method === 'insert' ? { code: '42501', status: 403 } : null);
    await saveMeal(CLIENT, otherMeal());
    await open('Breakfast');
    has('This meal couldn’t be sent');
    hasNot('Your coach will see this meal.');
    online();
    await press('Try again, Breakfast');
    expect(mockServer.logs).toHaveLength(1);
    hasNot('This meal couldn’t be sent');
  });
});

describe('changing it', () => {
  it('a planned meal has its three answers. As planned counts by the copy it was logged with, not by a newer plan', async () => {
    mockServer.logs = [lunch({ planned: plannedMeal({ description: 'Millet', calories: 300, protein: 9 }), note: 'Late' })];
    await open('Lunch');
    await press('Change');
    expect(within(screen.getByTestId('sheet')).getAllByRole('button').map((one) => one.props.accessibilityLabel)).toEqual(['Close Change lunch', 'Ate as planned, Lunch', 'Something else, Lunch', 'Skipped, Lunch']);
    await press('Ate as planned, Lunch');
    await answer('Change');
    expect(mockServer.logs).toMatchObject([{ id: mealId(2), status: 'as_planned', items: null, calories: 300, protein: 9, planned: { description: 'Millet' }, note: 'Late' }]);
    has('As planned', 'Millet');
    await press('Change');
    await press('Skipped, Lunch');
    expect(mockServer.logs).toMatchObject([{ status: 'skipped', calories: null }]);
    has('Skipped');
  });

  const photo = photoPath('lunch_1.webp');
  it.each<[string, string, Partial<MealLog>, string, Partial<MealLog>]>([
    ['Skipped', 'foods and a photo', { photo }, 'The foods and the photo you logged will be removed.', { status: 'skipped', items: null, photo: null }],
    ['Skipped', 'foods', {}, 'The foods you logged will be removed.', { status: 'skipped', items: null }],
    ['Skipped', 'only a photo', { photo, items: null }, 'The photo you logged will be removed.', { status: 'skipped', photo: null }],
    ['Skipped', 'as planned with a photo', { photo, items: null, status: 'as_planned' }, 'The photo you logged will be removed.', { status: 'skipped', photo: null }],
    ['Ate as planned', 'foods and a photo', { photo }, 'The foods you logged will be removed.', { status: 'as_planned', items: null, photo }],
  ])('"%s" of a meal that has %s says what will be removed, and waits for the answer', async (words, _name, had, lost, then) => {
    const before = lunch(had);
    mockServer.logs = [before];
    await open('Lunch');
    await press('Change');
    await press(`${words}, Lunch`);
    expect(question()).toEqual([`Change to “${words}”?`, lost]);
    await answer('Keep it');
    expect(mockServer.logs).toEqual([before]);
    await press(`${words}, Lunch`);   // the answers are still there
    await answer('Change');
    expect(mockServer.logs).toMatchObject([then]);
    expect(screen.queryByTestId('sheet')).toBeNull();
  });

  it.each<[string, string, Partial<MealLog>]>([
    ['Ate as planned', 'only a photo, which stays', { photo, items: null }], ['Ate as planned', 'nothing, because it was skipped', { items: null, status: 'skipped' }],
    ['Skipped', 'nothing but the plan', { items: null, status: 'as_planned' }], ['Skipped', 'a photo that was deleted long ago', { items: null, status: 'as_planned', photo, photo_removed_at: at('08:00') }],
  ])('"%s" of a meal that has %s asks nothing', async (words, _name, had) => {
    mockServer.logs = [lunch(had)];
    await open('Lunch');
    await press('Change');
    await press(`${words}, Lunch`);
    expect(alert).not.toHaveBeenCalled();
    expect(mockServer.logs).toMatchObject([{ status: words === 'Skipped' ? 'skipped' : 'as_planned' }]);
  });

  it('foods whose answer was lost wait on the phone; "Ate as planned" after them counts, though nobody has told the phone that they arrived', async () => {
    await open('Lunch');
    mockServer.trouble = ({ method }) => (method === 'insert' ? 'answer lost' : null);
    await press('Save to lunch');
    const [{ id }] = mockServer.logs;
    expect(mockServer.logs).toMatchObject([{ status: 'other', items: [{ food_id: 'rice' }] }]);
    await expect(readMealOutbox(CLIENT)).resolves.toHaveLength(1);
    online();
    await press('Change');
    await press('Ate as planned, Lunch');
    await answer('Change');
    expect(mockServer.logs).toMatchObject([{ id, status: 'as_planned', items: null }]);
    await expect(readMealOutbox(CLIENT)).resolves.toEqual([]);
  });

  it('something else after "as planned": starts with what was planned, and keeps its row and its copy', async () => {
    const copy = plannedMeal({ description: 'Rice', calories: 260, items: [food({ quantity: 200 })] });
    mockServer.logs = [mealLog({ id: mealId(2), meal_type: 'Lunch', planned: copy })];
    await open('Lunch');
    await press('Change');
    await press('Something else, Lunch');
    has('Change meal', '200 g');
    await press(`Less ${RICE}`);
    await press('Save changes');
    expect(mockServer.logs).toMatchObject([{ id: mealId(2), status: 'other', items: [{ quantity: 190 }], calories: 247, planned: copy }]);
    has('Close to plan', '247 kcal · 5 g');
  });

  it('a meal the coach has answered keeps the answer', async () => {
    mockServer.logs = [lunch()];
    mockServer.replies = [reply({ meal_log_id: mealId(2), body: 'Nice swap.' })];
    await open('Lunch');
    await press('Change');
    await press('Something else, Lunch');
    await press(`More ${RICE}`);
    await press('Save changes');
    expect(mockServer.logs).toMatchObject([{ id: mealId(2), items: [{ quantity: 160 }, { name: 'Chicken curry' }] }]);
    has('Nice swap.', '160 g · 208 kcal');
  });

  it('what is known of it may change under the editor: what they entered stays, and that is said', async () => {
    mockServer.logs = [lunch({ planned: null })];
    await open('Lunch');
    await press('Change');
    await press(`More ${RICE}`);
    hasNot(CHANGED_SINCE);
    await elsewhere(lunch({ planned: null, items: [typedFood()], updated_at: at('09:45') }));
    has('160 g', CHANGED_SINCE);
    await press('Save changes');
    expect(mockServer.logs).toMatchObject([{ id: mealId(2), items: [{ quantity: 160 }, {}] }]);
    hasNot(CHANGED_SINCE);
  });

  it('a photo that another device put there meanwhile isn’t taken away with the older one', async () => {
    const [older, newer] = [photoPath('lunch_1.webp'), photoPath('lunch_2.webp')];
    mockServer.logs = [lunch({ planned: null, photo: older })];
    await open('Lunch');
    await press('Change');
    await press(`More ${RICE}`);
    mockPhotos.photos = new Map([[newer, { type: 'image/webp', bytes: 100 }]]);
    await elsewhere(lunch({ planned: null, photo: newer, updated_at: at('09:45') }));
    await press('Save changes');
    expect(mockServer.logs).toMatchObject([{ items: [{ quantity: 160 }, {}], photo: newer }]);
    expect([...mockPhotos.photos.keys()]).toEqual([newer]);
  });

  it('a note goes with every answer', async () => {
    mockServer.logs = [mealLog()];
    await open('Breakfast');
    await press('Add a note');
    await fireEvent.changeText(screen.getByLabelText('Note for your coach'), 'Half of it ');
    await press('Save note');
    expect(mockServer.logs).toMatchObject([{ status: 'as_planned', note: 'Half of it', calories: 400 }]);
    has('Half of it');
    await press('Edit note');
    await fireEvent.changeText(screen.getByLabelText('Note for your coach'), ' ');
    await press('Save note');
    expect(mockServer.logs).toMatchObject([{ note: null }]);
  });

  it('and so does a photo, which can be removed again', async () => {
    mockServer.logs = [mealLog()];
    await open('Breakfast');
    const photo = await taken('breakfast_1.webp');
    await addPhoto(photo);
    expect(mockServer.logs).toMatchObject([{ status: 'as_planned', photo: photo.path }]);
    expect(phone.kept()).toEqual([]);
    await press('Remove photo');
    expect(asked()).toBe('Remove this photo?');
    await answer('Remove');
    expect(mockServer.logs).toMatchObject([{ status: 'as_planned', photo: null }]);
    expect(mockPhotos.photos.size).toBe(0);
  });
});

describe('the reader, after a sheet is closed', () => {
  /** What the reader was led to, by its name. */
  const reader: (string | undefined)[] = [];
  beforeEach(() => {
    reader.length = 0;
    jest.spyOn(AccessibilityInfo, 'setAccessibilityFocus').mockImplementation((node) => { reader.push((node as unknown as { props: { accessibilityLabel?: string } }).props.accessibilityLabel); });
  });

  it('goes on at the button that opened it', async () => {
    mockServer.logs = [mealLog()];
    await open('Breakfast');
    await press('Change');
    await press('Skipped, Breakfast');
    expect(reader.at(-1)).toBe('Change');
    await press('Add a note');
    await press('Close Note for your coach');
    expect(reader.at(-1)).toBe('Add a note');
  });
});

describe('taking it back', () => {
  it('asks once; then the page is left, because there is nothing on it any more', async () => {
    mockServer.logs = [lunch()];
    await open('Lunch');
    await press('Take back');
    expect(asked()).toBe('Take this meal back?');
    await answer('Keep it');
    expect(mockServer.logs).toHaveLength(1);
    await press('Take back');
    await answer('Take back');
    expect(mockServer.logs).toEqual([]);
    expect(mockLeft).toHaveBeenCalledWith('back');
    has(/^Logged /);   // until it is left, it doesn't turn into an empty editor
  });

  it('without a signal it is gone here at once', async () => {
    mockServer.logs = [lunch()];
    await open('Lunch');
    offline();
    await press('Take back');
    await answer('Take back');
    expect(mockLeft).toHaveBeenCalledWith('back');
    await expect(readMealOutbox(CLIENT)).resolves.toMatchObject([{ back: true }]);
  });

  it('who leaves before the answer has come isn’t led back a second time', async () => {
    mockServer.logs = [lunch()];
    await open('Lunch');
    let go = () => {};
    mockServer.trouble = ({ method }) => (method === 'delete' ? new Promise((resolve) => { go = () => resolve(null); }) : null);
    await press('Take back');
    await answer('Take back');
    expect(button('Take back')).toBeDisabled();
    await press('Back');
    await cleanup();
    await act(async () => { go(); });
    await settled();
    expect(mockServer.logs).toEqual([]);
    expect(mockLeft).toHaveBeenCalledTimes(1);
  });

  it('isn’t there when the coach has answered', async () => {
    mockServer.logs = [lunch()];
    mockServer.replies = [reply({ meal_log_id: mealId(2), liked: true, body: null })];
    await open('Lunch');
    expect(names()).not.toContain('Take back');
  });

  it('the coach answered meanwhile: it stays, with the answer', async () => {
    mockServer.logs = [lunch()];
    await open('Lunch');
    mockServer.replies = [reply({ meal_log_id: mealId(2), body: 'Nice swap.' })];
    await press('Take back');
    await answer('Take back');
    has('Your coach has answered this meal, so it stays. You can still change it.', 'Nice swap.', /^Logged /);
    expect(mockLeft).not.toHaveBeenCalled();
    expect(names()).not.toContain('Take back');
  });

  it.each([['', () => undefined], [' and without the plan', () => { mockMeal = { data: undefined, isLoading: false, isError: true, refetch: jest.fn() }; }]])('and that is still said on a slow phone%s, where the meal is back on the page only later', async (_name, lose) => {
    lose();
    mockServer.logs = [lunch()];
    await open('Lunch');
    mockServer.replies = [reply({ meal_log_id: mealId(2), body: 'Nice swap.' })];
    await press('Take back');
    const { getItem } = storage();
    const works = getItem.getMockImplementation()!;
    getItem.mockImplementation(async (key: string) => { await new Promise((resolve) => { setTimeout(resolve, 40); }); return works(key); });
    await answer('Take back');
    const seen: boolean[] = [];
    await waitFor(() => { seen.push(screen.queryByText(/^Logged /) !== null); expect(screen.getByText('Nice swap.')).toBeOnTheScreen(); });
    getItem.mockImplementation(works);
    await settled();
    has('Your coach has answered this meal, so it stays. You can still change it.');
    expect(seen).not.toContain(false);   // it was never an empty editor in between
  });

  it('it was changed on another device meanwhile: nobody says that the coach answered', async () => {
    mockServer.logs = [lunch()];
    await open('Lunch');
    mockServer.logs = [lunch({ items: [typedFood()], calories: 320, protein: 24, updated_at: at('23:00') })];
    await press('Take back');
    await answer('Take back');
    has('This meal was changed on another device, so it stays. You can still take it back.', '320 kcal · 24 g');
    expect(mockLeft).not.toHaveBeenCalled();
    await press('Take back');
    await answer('Take back');
    expect(mockServer.logs).toEqual([]);
  });

  it('it stayed, and goes later on another device: then nobody shows it as logged any more', async () => {
    mockServer.logs = [lunch()];
    await open('Lunch');
    mockServer.replies = [reply({ meal_log_id: mealId(2), body: 'Nice swap.' })];
    await press('Take back');
    await answer('Take back');
    has(/^Logged /);
    mockServer.replies = [];
    await elsewhere();
    has('Meal check-in', '150 g');
    hasNot(/^Logged /);
  });

  it('refused: it stays, and that is said', async () => {
    mockServer.logs = [lunch()];
    await open('Lunch');
    mockServer.trouble = ({ method }) => (method === 'delete' ? { code: '42501', status: 403 } : null);
    await press('Take back');
    await answer('Take back');
    has('This meal couldn’t be taken back. Try again.', /^Logged /);
    expect(mockLeft).not.toHaveBeenCalled();
  });
});

describe('one tap in Today, and there is a meal with foods that this phone didn’t know of', () => {
  const PHOTO = photoPath('lunch_1.webp');
  const there = lunch({ id: mealId(7), photo: PHOTO, note: 'Lunch out' });
  const CHANGED = 'This meal was changed on another device, so it stays. You can still take it back.';
  const ITS_ANSWER = 'Your coach has answered this meal, so it stays. You can still change it.';
  /** The app began without a signal and from an older copy: Today shows lunch as open. It is tapped, and then opened. */
  async function tapped() {
    client.setQueryData(['meals', CLIENT, 'logs'], []);
    client.setQueryData(['meals', CLIENT, 'answers'], []);
    offline();
    await render(<QueryClientProvider client={client}><NutritionScreenV2 view="today" day={null} askedMeal={null} onView={jest.fn()} onDay={jest.fn()} onMealShown={jest.fn()} /></QueryClientProvider>);
    await settled();
    await press(/^Lunch/);
    await press('Skipped, Lunch');
    await cleanup();
    await open('Lunch');
    has('Skipped');
  }
  /** As useOutboxFlusher does once the signal is back. */
  const sent = async () => { await act(async () => { await flushMealOutbox(CLIENT); }); await settled(); };
  const isUntouched = () => {
    expect(mockServer.logs).toEqual([there]);
    expect([...mockPhotos.photos.keys()]).toEqual([PHOTO]);
    expect(mockPhotos.calls.filter((call) => call.what === 'remove')).toEqual([]);
    has(RICE, 'Chicken curry', 'Lunch out');
  };
  beforeEach(() => {
    mockServer.logs = [there];
    mockPhotos.photos = new Map([[PHOTO, { type: 'image/webp', bytes: 100 }]]);
  });

  it('it was a mistake and is changed on the meal’s page: the meal stays, and is shown there', async () => {
    await tapped();
    await press('Change');
    await press('Ate as planned, Lunch');
    has('As planned');
    online();
    await sent();
    isUntouched();
  });

  it.each([['', [], CHANGED], [', which the coach has answered', [reply({ meal_log_id: mealId(7), body: 'Nice swap.' })], ITS_ANSWER]])('it is taken back: the meal%s stays, is shown, and the page says why', async (_name, answers, words) => {
    mockServer.replies = answers;
    await tapped();
    online();   // and the phone hasn't noticed yet
    await press('Take back');
    await answer('Take back');
    isUntouched();
    has(words);
    expect(mockLeft).not.toHaveBeenCalled();
  });

  it('it was refused, and lies over the meal once that could be read: taken back it goes, and nobody says that the coach answered', async () => {
    await tapped();
    online();
    mockServer.trouble = ({ method }) => (method === 'insert' ? { code: '42501', status: 403 } : null);
    await sent();
    online();
    await elsewhere(there);
    expect(client.getQueryData(['meals', CLIENT, 'logs'])).toHaveLength(1);
    has('Skipped', 'This meal couldn’t be sent');
    hasNot('Chicken curry');
    await press('Take back');
    await answer('Take back');
    isUntouched();
    has(CHANGED);
  });

  it('it was refused, then taking it back was too, and the meals can’t be read: changed after that, it is still a tap by somebody who saw nothing', async () => {
    await tapped();
    mockServer.trouble = () => ({ code: '42501', status: 403 });
    await sent();
    has('This meal couldn’t be sent');
    await press('Take back');
    await answer('Take back');
    has('Skipped', 'This meal couldn’t be taken back. Try again.');
    await press('Change');
    online();   // so this tap is sent at once: what was refused before doesn't go by itself
    await press('Ate as planned, Lunch');
    isUntouched();
  });

  it('it is sent while the page still asks whether to take it back: the meal that came instead isn’t the one that was asked about', async () => {
    await tapped();
    await press('Take back');
    online();
    await sent();
    await answer('Take back');
    isUntouched();
    has(CHANGED);
  });
});

describe('what can’t be read', () => {
  it('the logged meals: nobody says that nothing was logged, and a meal can be', async () => {
    offline();
    await open('Lunch');
    has('Your logged meals couldn’t be loaded', RICE);
    online();
    await press('Try again');
    hasNot('Your logged meals couldn’t be loaded');
  });

  it('the plan: there is no empty meal in its place', async () => {
    mockMeal = { data: undefined, isLoading: false, isError: true, refetch: jest.fn() };
    await open('Lunch');
    has('Meal plan didn’t load');
    hasNot('No foods yet');
    await press('Try again');
    expect(mockMeal.refetch).toHaveBeenCalledTimes(1);
  });

  it('the profile, which says whether there is a plan: the same words as in Nutrition', async () => {
    mockProfile = { data: undefined, isLoading: false, isError: true, refetch: jest.fn() };
    mockMeal = { data: undefined, isLoading: false, isError: false, refetch: jest.fn() };
    await open('Lunch');
    has('Nutrition couldn’t load');
    hasNot('No foods yet');
    await press('Try again');
    expect(mockProfile.refetch).toHaveBeenCalledTimes(1);
  });

  it('is waited for', async () => {
    mockMeal = { data: undefined, isLoading: true, isError: false, refetch: jest.fn() };
    await open('Lunch');
    expect(screen.getByTestId('meal-loading', { includeHiddenElements: true })).toBeOnTheScreen();
    hasNot('No foods yet', /plan/i);
  });

  it('the profile was read and there is none: that is no plan, as in Nutrition, and nobody waits for one', async () => {
    mockProfile = read<object | null>(null);
    mockMeal = { data: undefined, isLoading: false, isError: false, refetch: jest.fn() };
    await open('Lunch');
    has('No foods yet');
  });

  it('a client without a plan logs what they like', async () => {
    mockMeal = { data: undefined, isLoading: false, isError: false, refetch: jest.fn() };
    await open('Lunch');
    has('No foods yet');
    hasNot('Your plan');
  });
});

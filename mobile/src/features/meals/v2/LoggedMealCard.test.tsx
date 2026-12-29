import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { setAppOffline } from '@/lib/offline-state';
import type { DayMeal } from '../day-model';
import { food, mealId, mealLog, planMeal, typedFood } from '../mealFixture';
import type { MealPhoto } from '../useMealPhotos';
import type { ShownMeal } from '../useMeals';
import { MealCard, type MealCardProps } from './MealCard';

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }) }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('expo-image', () => ({ Image: 'ExpoImage' }));
jest.mock('@/lib/haptics', () => ({ selectionAsync: jest.fn(async () => undefined) }));

const URL = 'https://fixture.supabase.co/breakfast.webp';
const none: MealPhoto = { kind: 'none' };
const breakfast = (change: Partial<DayMeal> = {}): DayMeal => ({ meal: 'Breakfast', plan: planMeal('Breakfast'), log: null, answer: null, next: false, ...change });
const extra = (change: Partial<DayMeal> = {}): DayMeal => breakfast({ meal: 'Extra', plan: null, ...change });
const shown = (change: Partial<ShownMeal> = {}): ShownMeal => ({ ...mealLog(), delivery: 'synced', ...change });
const other = (change: Partial<ShownMeal> = {}) => shown({ status: 'other', items: [food(), typedFood()], calories: 515, protein: 28.1, ...change });

const calls = { onAnswer: jest.fn<Promise<unknown>, [string]>(async () => undefined), onOpen: jest.fn(), onSendAgain: jest.fn(async () => undefined), onRetryPhoto: jest.fn() };
const card = (day: DayMeal, change: Partial<MealCardProps> = {}) => <MealCard day={day} hasPlan photo={none} coach="Riya Menon" {...calls} {...change} />;
const open = (day: DayMeal, change: Partial<MealCardProps> = {}) => render(card(day, change));
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = (name: string | RegExp) => fireEvent.press(button(name));
const names = () => screen.queryAllByRole('button').map((one) => one.props.accessibilityLabel as string);
const WAITS = 'Saved on this phone. It will be sent when you’re online.';

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
});
afterEach(async () => { await act(async () => { setAppOffline(false); }); jest.useRealTimers(); });

describe('a logged meal', () => {
  it.each<[string, DayMeal, string[], string]>([
    ['as planned', breakfast({ log: shown(), answer: { liked: true, body: null } }), ['As planned', '400 kcal', 'Oats with milk', 'Riya liked this'], 'Breakfast. As planned: Oats with milk, 400 kcal. Riya liked this.'],
    ['close to plan', breakfast({ log: other({ calories: 430 }) }), ['Close to plan', '430 kcal', 'Rice, white, cooked · Chicken curry'], 'Breakfast. Close to plan. Eaten: Rice, white, cooked · Chicken curry, 430 kcal. Planned: Oats with milk, 400 kcal.'],
    ['different', breakfast({ log: other(), answer: { liked: false, body: 'Nice swap.\nMore dal tomorrow?' } }), ['Different', '515 kcal', '400 kcal', 'Nice swap.'], 'Breakfast. Different. Eaten: Rice, white, cooked · Chicken curry, 515 kcal. Planned: Oats with milk, 400 kcal. Riya replied: Nice swap.'],
    ['skipped', breakfast({ log: shown({ status: 'skipped', calories: null }) }), ['Skipped'], 'Breakfast. Skipped. Planned: Oats with milk, 400 kcal.'],
    ['without numbers', breakfast({ log: other({ items: null, calories: null, photo: 'a' }) }), ['No numbers'], 'Breakfast. No numbers. Planned: Oats with milk, 400 kcal. With a photo.'],
    ['without a plan', breakfast({ plan: null, log: other({ planned: null }) }), ['Rice, white, cooked · Chicken curry', '515 kcal'], 'Breakfast. Eaten: Rice, white, cooked · Chicken curry, 515 kcal.'],
    ['outside the plan', extra({ log: other({ id: mealId(3), meal_type: 'Extra', planned: null, items: [typedFood()], calories: 320 }) }), ['Anything else', 'Chicken curry', '320 kcal'], 'Anything else. Eaten: Chicken curry, 320 kcal.'],
  ])('%s: all of it in words, and one tap opens it', async (_name, day, texts, label) => {
    await open(day);
    for (const text of texts) expect(screen.getAllByText(text).length).toBeGreaterThan(0);
    expect(names()).toEqual([label]);
    await press(label);
    expect(calls.onOpen).toHaveBeenCalledTimes(1);
  });

  it('keeps what was planned when it was logged, whatever the plan says now', async () => {
    await open(breakfast({ log: shown(), plan: { ...planMeal('Breakfast'), description: 'Poha', calories: 250 } }));
    expect(screen.getByText('Oats with milk')).toBeOnTheScreen();
    expect(screen.queryByText(/Poha|250/)).toBeNull();
  });

  it('its number isn’t known: nothing says 0', async () => {
    await open(breakfast({ log: other({ items: null, calories: null, planned: null }) }));
    expect(screen.queryByText(/0/)).toBeNull();
  });
});

describe('a meal that isn’t with the coach yet', () => {
  it('offline it says so at once', async () => {
    setAppOffline(true);
    await open(breakfast({ log: shown({ delivery: 'queued' }) }));
    expect(screen.getByText(WAITS)).toBeOnTheScreen();
  });

  it('online it is sent in a moment, and only one that isn’t says that it waits', async () => {
    await open(breakfast({ log: shown({ delivery: 'queued' }) }));
    expect(screen.queryByText(WAITS)).toBeNull();
    await act(async () => { jest.advanceTimersByTime(2000); });
    expect(screen.getByText(WAITS)).toBeOnTheScreen();
    await screen.rerender(card(breakfast({ log: shown() })));
    expect(screen.queryByText(WAITS)).toBeNull();
  });

  it('refused: it can be sent again from here', async () => {
    await open(breakfast({ log: shown({ delivery: 'blocked' }) }));
    expect(screen.getByText('This meal couldn’t be sent')).toBeOnTheScreen();
    await press('Try again, Breakfast');
    expect(calls.onSendAgain).toHaveBeenCalledTimes(1);
    expect(calls.onOpen).not.toHaveBeenCalled();
  });

  it('its only photo is gone from this device: sending it again wouldn’t help, so the meal is opened', async () => {
    await open(breakfast({ log: other({ items: null, calories: null, photo: 'a', delivery: 'blocked', photoGone: true }) }), { photo: { kind: 'unavailable' } });
    expect(screen.getByText('The photo isn’t on this device any more. Take it again, or add what you ate.')).toBeOnTheScreen();
    expect(screen.queryByText(/Try again|Photo unavailable|couldn’t be sent/)).toBeNull();
    await press('Open meal, Breakfast');
    expect(calls.onOpen).toHaveBeenCalledTimes(1);
  });

  describe('in the browser', () => {
    const system = Platform.OS;
    beforeEach(() => { Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' }); });
    afterEach(() => { Object.defineProperty(Platform, 'OS', { configurable: true, value: system }); });

    it('a photo is lost with the page: it doesn’t say that the meal is safe', async () => {
      setAppOffline(true);
      await open(breakfast({ log: other({ delivery: 'queued', photo: 'a' }) }), { photo: { kind: 'there', url: 'blob:a', waits: true } });
      expect(screen.getByText('Keep this page open until the photo is sent.')).toBeOnTheScreen();
      expect(screen.queryByText(WAITS)).toBeNull();
    });
  });

  it('on a phone its photo is safe too', async () => {
    setAppOffline(true);
    await open(breakfast({ log: other({ delivery: 'queued', photo: 'a' }) }), { photo: { kind: 'there', url: 'file:///a.webp', waits: true } });
    expect(screen.getByText(WAITS)).toBeOnTheScreen();
    expect(screen.queryByText(/Keep this page open/)).toBeNull();
  });
});

describe('the photo', () => {
  const day = breakfast({ log: other({ photo: 'a' }) });
  const picture = () => screen.queryByTestId('meal-photo', { includeHiddenElements: true });

  it('is shown', async () => {
    await open(day, { photo: { kind: 'there', url: URL } });
    expect(picture()).toHaveProp('source', { uri: URL, cacheKey: 'a' });
    expect(names()).toHaveLength(1);
  });

  it('is still being looked for: nothing says that it is missing', async () => {
    await open(day, { photo: { kind: 'loading' } });
    expect(picture()).toBeNull();
    expect(screen.queryByText(/Photo/)).toBeNull();
  });

  it('can’t be had now: it can be asked for again', async () => {
    await open(day, { photo: { kind: 'unavailable' } });
    expect(screen.getByText('Photo unavailable')).toBeOnTheScreen();
    await press('Try again, photo of Breakfast');
    expect(calls.onRetryPhoto).toHaveBeenCalledTimes(1);
  });

  it('that can’t be drawn is unavailable too, until it is asked for again', async () => {
    await open(day, { photo: { kind: 'there', url: URL } });
    await fireEvent(picture()!, 'error', { nativeEvent: { error: 'gone' } });
    expect(picture()).toBeNull();
    expect(screen.getByText('Photo unavailable')).toBeOnTheScreen();
    await press('Try again, photo of Breakfast');
    expect(calls.onRetryPhoto).toHaveBeenCalledTimes(1);
    expect(picture()).not.toBeNull();
  });

  it('was deleted after its 60 days', async () => {
    await open(day, { photo: { kind: 'deleted' } });
    expect(screen.getByText('Photo deleted after 60 days')).toBeOnTheScreen();
    expect(screen.queryByText('Try again')).toBeNull();
  });
});

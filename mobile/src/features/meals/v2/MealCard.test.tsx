import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import type { DayMeal } from '../day-model';
import { mealLog, planMeal } from '../mealFixture';
import type { MealPhoto } from '../useMealPhotos';
import type { ShownMeal } from '../useMeals';
import { MealCard, type MealCardProps } from './MealCard';

let mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('expo-image', () => ({ Image: 'ExpoImage' }));
jest.mock('@/lib/haptics', () => ({ selectionAsync: jest.fn(async () => undefined) }));

const LONG = 'Two rotis with paneer bhurji, dal tadka, a bowl of curd and a large mixed salad';
const none: MealPhoto = { kind: 'none' };
const breakfast = (change: Partial<DayMeal> = {}): DayMeal => ({ meal: 'Breakfast', plan: planMeal('Breakfast'), log: null, answer: null, next: false, ...change });
const extra = (change: Partial<DayMeal> = {}): DayMeal => breakfast({ meal: 'Extra', plan: null, ...change });
const shown = (change: Partial<ShownMeal> = {}): ShownMeal => ({ ...mealLog(), delivery: 'synced', ...change });

const calls = { onAnswer: jest.fn<Promise<unknown>, [string]>(async () => undefined), onOpen: jest.fn(), onSendAgain: jest.fn(async () => undefined), onRetryPhoto: jest.fn() };
const card = (day: DayMeal, change: Partial<MealCardProps> = {}) => <MealCard day={day} hasPlan photo={none} coach="Riya Menon" {...calls} {...change} />;
const open = (day: DayMeal, change: Partial<MealCardProps> = {}) => render(card(day, change));
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = (name: string | RegExp) => fireEvent.press(button(name));
const names = () => screen.queryAllByRole('button').map((one) => one.props.accessibilityLabel as string);

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
});
afterEach(() => { jest.useRealTimers(); });

describe('a meal of the plan that isn’t logged', () => {
  it('the next one says so, and has its three answers at once', async () => {
    await open(breakfast({ next: true }));
    for (const text of ['Next', 'Breakfast', '400 kcal', 'Oats with milk']) expect(screen.getByText(text)).toBeOnTheScreen();
    expect(names()).toEqual(['Breakfast. Next. Oats with milk, 400 kcal.', 'Ate as planned, Breakfast', 'Something else, Breakfast', 'Skipped, Breakfast']);
  });

  it('another one shows them, and the whole text of the plan, after a tap; a second tap hides them again', async () => {
    await open(breakfast());
    expect(screen.queryByText('Next')).toBeNull();
    expect(names()).toEqual(['Breakfast. Oats with milk, 400 kcal.']);
    expect(button(/^Breakfast/)).toHaveProp('accessibilityState', { expanded: false });
    await press(/^Breakfast/);
    expect(button(/^Breakfast/)).toHaveProp('accessibilityState', { expanded: true });
    expect(screen.getByText('Oats · 60 g')).toBeOnTheScreen();
    expect(names()).toHaveLength(4);
    await press(/^Breakfast/);
    expect(screen.queryByText('Oats · 60 g')).toBeNull();
    expect(names()).toHaveLength(1);
  });

  it('the next one keeps its answers when its text is opened and closed', async () => {
    await open(breakfast({ next: true }));
    await press(/^Breakfast\./);
    expect(screen.getByText('Oats · 60 g')).toBeOnTheScreen();
    await press(/^Breakfast\./);
    expect(screen.queryByText('Oats · 60 g')).toBeNull();
    expect(names()).toHaveLength(4);
  });

  it('nothing of the plan stays cut off: a card with one line shows all of it, and one with more shows all of it once it is open', async () => {
    const cut = () => screen.getByText(LONG).props.numberOfLines as number | undefined;
    await open(breakfast({ plan: { ...planMeal('Breakfast'), description: LONG }, next: true }));
    expect(names()).toEqual(['Ate as planned, Breakfast', 'Something else, Breakfast', 'Skipped, Breakfast']);   // nothing more to open
    expect(cut()).toBeUndefined();
    expect(screen.getByLabelText(`Breakfast. Next. ${LONG}, 400 kcal.`)).toBeOnTheScreen();

    for (const next of [true, false]) {
      await screen.rerender(<></>);
      await screen.rerender(card(breakfast({ plan: { ...planMeal('Breakfast'), description: `${LONG}\nSalad · 80 g` }, next })));
      expect(cut()).toBe(1);
      await press(/^Breakfast\./);
      expect(cut()).toBeUndefined();
    }
  });

  it('what a tap opens stands below the button: inside it a screen reader would hear only the button’s name', async () => {
    await open(breakfast({ next: true }));
    await press(/^Breakfast\./);
    expect(within(button(/^Breakfast\./)).queryByText('Oats · 60 g')).toBeNull();
    expect(screen.getByText('Oats · 60 g')).toBeOnTheScreen();
    expect(screen.getAllByText('Oats with milk')).toHaveLength(1);
  });

  it('calories that aren’t known are left out', async () => {
    await open(breakfast({ plan: { ...planMeal('Breakfast'), calories: null } }));
    expect(names()).toEqual(['Breakfast. Oats with milk.']);
    expect(screen.queryByText(/kcal|—/)).toBeNull();
  });

  it('"Ate as planned" and "Skipped" save at once, "Something else" opens the editor; all three look alike', async () => {
    await open(breakfast({ next: true }));
    await press('Something else, Breakfast');
    expect(calls.onOpen).toHaveBeenCalledTimes(1);
    expect(calls.onAnswer).not.toHaveBeenCalled();
    await press('Skipped, Breakfast');
    expect(calls.onAnswer.mock.calls).toEqual([['skipped']]);
    const look = (name: string) => StyleSheet.flatten(button(name).props.style);
    expect(look('Ate as planned, Breakfast')).toEqual(look('Something else, Breakfast'));
    expect(look('Skipped, Breakfast')).toEqual(look('Something else, Breakfast'));
    expect(look('Skipped, Breakfast').minHeight).toBeGreaterThanOrEqual(44);
  });

  it('tapped twice it is saved once, and the second tap doesn’t open the meal that is there by then', async () => {
    let arrive!: () => void;
    calls.onAnswer.mockImplementationOnce(() => new Promise<void>((resolve) => { arrive = resolve; }));
    await open(breakfast({ next: true }));
    await press('Ate as planned, Breakfast');
    await press('Ate as planned, Breakfast');
    await press('Skipped, Breakfast');
    expect(calls.onAnswer.mock.calls).toEqual([['as_planned']]);

    await screen.rerender(card(breakfast({ log: shown({ delivery: 'queued' }) })));
    await press(/^Breakfast\. As planned/);
    expect(calls.onOpen).not.toHaveBeenCalled();
    await act(async () => { arrive(); jest.advanceTimersByTime(700); });
    await press(/^Breakfast\. As planned/);
    expect(calls.onOpen).toHaveBeenCalledTimes(1);
  });

  it('taken back, it can be logged again', async () => {
    await open(breakfast({ next: true }));
    await press('Ate as planned, Breakfast');
    await screen.rerender(card(breakfast({ log: shown() })));
    await screen.rerender(card(breakfast({ next: true })));
    await press('Skipped, Breakfast');
    expect(calls.onAnswer.mock.calls).toEqual([['as_planned'], ['skipped']]);
  });

  it('when the phone can’t keep it, it says so and can be tapped again', async () => {
    calls.onAnswer.mockRejectedValueOnce(new Error('storage is full'));
    await open(breakfast({ next: true }));
    await press('Ate as planned, Breakfast');
    expect(screen.getByRole('alert')).toHaveTextContent('This meal couldn’t be saved on your phone. Try again.');
    expect(screen.getByRole('alert')).toHaveProp('accessibilityLiveRegion', 'polite');
    await press('Ate as planned, Breakfast');
    expect(calls.onAnswer).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('without a plan', () => {
  it('there is one button, "Log meal"', async () => {
    await open(breakfast({ plan: null, next: true }), { hasPlan: false });
    expect(names()).toEqual(['Log meal, Breakfast']);
    expect(screen.queryByText(/Next|plan|Skipped/i)).toBeNull();
    await press('Log meal, Breakfast');
    expect(calls.onOpen).toHaveBeenCalledTimes(1);
  });

  it('the last card is like the others: there is no plan to be outside of', async () => {
    await open(extra(), { hasPlan: false });
    expect(names()).toEqual(['Log meal, Anything else']);
    expect(screen.queryByText(/plan/)).toBeNull();
  });
});

it('"Anything else": one tap opens the editor', async () => {
  await open(extra());
  expect(screen.getByText('Something outside the plan?')).toBeOnTheScreen();
  expect(names()).toEqual(['Anything else. Something outside the plan?']);
  await press(/^Anything else/);
  expect(calls.onOpen).toHaveBeenCalledTimes(1);
});

it('at 320 px with large text the three answers stand below each other, each 44 high', async () => {
  mockWindow = { width: 320, height: 640, scale: 2, fontScale: 1.6 };
  await open(breakfast({ next: true }));
  expect(StyleSheet.flatten(screen.getByTestId('meal-answers').props.style).flexDirection).toBe('column');
  for (const name of ['Ate as planned, Breakfast', 'Something else, Breakfast', 'Skipped, Breakfast']) expect(StyleSheet.flatten(button(name).props.style).minHeight).toBeGreaterThanOrEqual(44);
});

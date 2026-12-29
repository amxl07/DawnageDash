import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { itemLine } from '../../../../../shared/nutrition/describe';
import type { EatenFood } from '../../../../../shared/meal-log';
import { listFood } from '../foodFixture';
import { food, mealId, mealLog, planMeal, typedFood } from '../mealFixture';
import { AddFoodSheet, type AddFoodSheetProps } from './AddFoodSheet';

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
jest.mock('@gorhom/bottom-sheet', () => {
  const React = jest.requireActual('react');
  const { FlatList, TextInput, View } = jest.requireActual('react-native');
  const Modal = React.forwardRef(function MockModal({ children, handleComponent, onDismiss }: any, ref: any) {
    const [open, setOpen] = React.useState(false);
    React.useImperativeHandle(ref, () => ({ present: () => setOpen(true), dismiss: () => { setOpen(false); onDismiss(); } }));
    return open ? React.createElement(View, null, handleComponent(), children) : null;
  });
  return { BottomSheetModal: Modal, BottomSheetBackdrop: View, BottomSheetScrollView: View, BottomSheetFlatList: FlatList, BottomSheetTextInput: TextInput, useBottomSheetTimingConfigs: (config: unknown) => config };
});

const RICE = listFood('Rice, white, cooked', { id: 'rice', calories: 130, portions: [{ label: 'cup', plural: 'cups', base_amount: 160, grams: 160 }] });
const IDLI = listFood('Idli', { calories: 140 });
const LUNCH = planMeal('Lunch');
/** Curry was typed in for yesterday's lunch. */
const earlier = [{ ...mealLog({ id: mealId(9), date: '2026-12-28', meal_type: 'Lunch', status: 'other', items: [typedFood()], planned: null }), delivery: 'synced' as const }];
const calls = { onClose: jest.fn(), onAdd: jest.fn<void, [EatenFood]>(), onType: jest.fn<void, [string]>() };
const retry = jest.fn();
const sheet = (change: Partial<AddFoodSheetProps> = {}) => <AddFoodSheet visible plan={LUNCH} logs={earlier} there={[]} list={{ state: 'ready', foods: [RICE, IDLI], retry }} {...calls} {...change} />;
const open = (change: Partial<AddFoodSheetProps> = {}) => render(sheet(change));
const later = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });
const type = (text: string) => fireEvent.changeText(screen.getByLabelText('Search foods'), text);
const search = async (text: string) => { await type(text); await later(150); };
const offered = () => screen.queryAllByRole('button', { name: /^Add / }).map((one) => one.props.accessibilityLabel as string);
const press = (name: string | RegExp) => fireEvent.press(screen.getByRole('button', { name }));

beforeEach(() => { jest.clearAllMocks(); jest.useFakeTimers(); });
afterEach(() => { jest.useRealTimers(); });

it('at first: the foods of the planned meal, then what they ate lately, without what the meal has', async () => {
  const { rerender } = await open();
  expect(offered()).toEqual(['Add Rice, white, cooked, 150 g, 195 kcal', 'Add Chicken curry, 320 kcal']);
  await rerender(sheet({ there: [food({ quantity: 80 })] }));
  expect(offered()).toEqual(['Add Chicken curry, 320 kcal']);
});

it('the search waits a moment after the last letter, and the letters don’t', async () => {
  await open();
  await type('id');
  await later(140);
  await type('idli');
  expect(screen.getByLabelText('Search foods').props.value).toBe('idli');
  await later(140);
  expect(offered()).toHaveLength(2);
  await later(10);
  expect(offered()).toEqual(['Add Idli, 100 g, 140 kcal']);
  await type('');
  expect(offered()).toHaveLength(2);
});

it('adds a food with the amount that was typed', async () => {
  await open();
  await search('200 g rice');
  await press('Add Rice, white, cooked, 200 g, 260 kcal');
  expect(calls.onAdd).toHaveBeenCalledTimes(1);
  expect(itemLine(calls.onAdd.mock.calls[0][0] as ReturnType<typeof food>)).toBe('Rice, white, cooked — 200 g');
});

it('an amount that can’t be used is said to be so', async () => {
  await open();
  await search('2 idli');
  expect(screen.getByText(/^You typed 2, but the weight of one/)).toBeOnTheScreen();
});

it('a food whose numbers aren’t all known isn’t offered: they would count as 0', async () => {
  await open({ list: { state: 'ready', foods: [{ ...IDLI, protein: 0, missing: ['protein'] }], retry } });
  await search('idli');
  expect(offered()).toEqual([]);
});

it('nothing found says so once the whole list is there, and not before', async () => {
  const { rerender } = await open({ list: { state: 'loading', foods: [RICE], retry } });
  await search('idli');
  expect(screen.getByText('The food list is still loading.')).toBeOnTheScreen();
  await rerender(sheet());
  expect(offered()).toEqual(['Add Idli, 100 g, 140 kcal']);
  await search('zzz');
  expect(screen.getByText('No food found for “zzz”.')).toBeOnTheScreen();
});

it('without the food list: says so, tries again, and still finds their own foods', async () => {
  await open({ list: { state: 'missing', foods: [], retry } });
  expect(screen.getByText('The food list isn’t on this phone yet. Connect once to get it.')).toBeOnTheScreen();
  await press('Try again, food list');
  expect(retry).toHaveBeenCalledTimes(1);
  await search('curry');
  expect(offered()).toEqual(['Add Chicken curry, 320 kcal']);
});

it('what isn’t on the list can be typed in, and starts with what was searched for', async () => {
  await open();
  await press('Not on the list? Type it in');
  expect(calls.onType).toHaveBeenLastCalledWith('');
  await search('200 g fish molee');
  await press('Not on the list? Type it in');
  expect(calls.onType).toHaveBeenLastCalledWith('Fish molee');
  await search('2 cups fish molee');
  await press('Not on the list? Type it in');
  expect(calls.onType).toHaveBeenLastCalledWith('Fish molee');
  await search('ചോറ്');
  await press('Not on the list? Type it in');
  expect(calls.onType).toHaveBeenLastCalledWith('ചോറ്');
});

it('is empty again when it is opened anew', async () => {
  const { rerender } = await open();
  await search('idli');
  await rerender(sheet({ visible: false }));
  await rerender(sheet());
  expect(screen.getByLabelText('Search foods').props.value).toBe('');
  expect(offered()).toHaveLength(2);
});

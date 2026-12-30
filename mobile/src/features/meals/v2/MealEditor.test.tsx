import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { useState } from 'react';
import { AccessibilityInfo, Alert, StyleSheet, type AlertButton } from 'react-native';

import { cookingOil, type EatenFood } from '../../../../../shared/meal-log';
import { listFood } from '../foodFixture';
import { startForm, type MealForm } from '../meal-form';
import { CLIENT, dayPlan, food, mealId, mealLog, otherMeal, plannedMeal, planMeal, TODAY, typedFood } from '../mealFixture';
import { keep } from '../mealPhotoFiles';
import { photoPath, photoPhone } from '../photoFixture';
import type { MealPhoto } from '../useMealPhotos';
import type { ShownMeal } from '../useMeals';
import { MealEditor, type MealEditorProps } from './MealEditor';

const mockChoose = jest.fn<Promise<{ path: string; uri: string } | null>, unknown[]>();
const mockRetryList = jest.fn();
let mockList: { state: 'loading' | 'ready' | 'missing'; foods: unknown[]; retry: () => void };
let mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
// The number by which a phone finds a part of the page; here it is that part itself.
jest.mock('react-native', () => Object.defineProperty(Object.create(jest.requireActual('react-native')), 'findNodeHandle', { value: (part: unknown) => part }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('expo-image', () => ({ Image: 'ExpoImage' }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
jest.mock('../mealPhoto', () => ({ ...jest.requireActual('../mealPhoto'), chooseMealPhoto: (...args: unknown[]) => mockChoose(...args) }));
jest.mock('../useFoodList', () => ({ useFoodList: () => mockList }));
jest.mock('@gorhom/bottom-sheet', () => {
  const React = jest.requireActual('react');
  const { TextInput, View } = jest.requireActual('react-native');
  const Modal = React.forwardRef(function MockModal({ children, handleComponent, onDismiss }: any, ref: any) {
    const [open, setOpen] = React.useState(false);
    React.useImperativeHandle(ref, () => ({ present: () => setOpen(true), dismiss: () => { setOpen(false); onDismiss(); } }));
    return open ? React.createElement(View, { testID: 'sheet' }, handleComponent(), children) : null;
  });
  const List = ({ data, renderItem, keyExtractor, ListHeaderComponent, ListEmptyComponent }: any) => React.createElement(View, null, ListHeaderComponent,
    data.length ? data.map((item: any) => React.createElement(React.Fragment, { key: keyExtractor(item) }, renderItem({ item }))) : ListEmptyComponent);
  return { BottomSheetModal: Modal, BottomSheetBackdrop: View, BottomSheetScrollView: View, BottomSheetFlatList: List, BottomSheetTextInput: TextInput, useBottomSheetTimingConfigs: (config: unknown) => config };
});

const phone = photoPhone({ Directory, File, Paths } as typeof import('expo-file-system'));
const RICE = 'Rice, white, cooked';
const PLAN = { ...dayPlan().meals[2], calories: 200, protein: 5 };
const shown = (change: Partial<ShownMeal> = {}): ShownMeal => ({ ...mealLog({ meal_type: 'Lunch' }), delivery: 'synced', ...change });
const onSave = jest.fn();
const keepDraft = jest.fn(async () => undefined);
let now: MealForm;
let alert: jest.SpyInstance;
let announce: jest.SpyInstance;
/** The editor on its page: what it changes comes back to it. */
function Page({ start, ...props }: { start: MealForm } & Partial<MealEditorProps>) {
  const [form, setForm] = useState(start);
  now = form;
  return (
    <MealEditor place={{ userId: CLIENT, date: TODAY, meal: 'Lunch' }} plan={PLAN} planned={plannedMeal({ calories: 200, protein: 5 })} log={null} logs={[]} form={form} onChange={(update) => setForm(update)}
      photoGone={false} logPhoto={{ kind: 'none' }} onRetryPhoto={jest.fn()} keepDraft={keepDraft} saving={false} failed={false} onSave={onSave} {...props} />
  );
}
const open = (form: Partial<MealForm> = {}, props: Partial<MealEditorProps> = {}) => render(<Page start={{ ...startForm(props.plan === undefined ? PLAN : props.plan, props.log ?? null), ...form }} {...props} />);
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = (name: string | RegExp) => fireEvent.press(button(name));
const has = (...texts: string[]) => { for (const text of texts) expect(screen.getByText(text)).toBeOnTheScreen(); };
const names = () => now.foods.map((each) => ('typed' in each ? each.name : each.food_name));
const later = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });
/** Answers the last question the app asked. */
const answer = (text: string) => act(async () => { (alert.mock.calls.at(-1)![2] as AlertButton[]).find((each) => each.text === text)!.onPress!(); });
async function taken(file: string) {
  const path = photoPath(file);
  return { path, uri: await keep(phone.temporary('ImageManipulator', file), path) };
}
/** The photos on the phone, by the end of their names. */
const files = () => phone.kept().map((name) => name.replace(/^.*(?=lunch_)/, ''));
const settled = () => act(async () => { for (let turn = 0; turn < 20; turn += 1) await Promise.resolve(); });

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  phone.empty();
  mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
  mockList = { state: 'ready', foods: [listFood(RICE, { id: 'rice', calories: 130 }), listFood('Idli', { calories: 140 })], retry: mockRetryList };
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
});
afterEach(() => { jest.useRealTimers(); });

describe('the foods', () => {
  it('starts with the foods of the plan, and only their amounts have to be changed', async () => {
    await open();
    has(RICE, '150 g', 'This meal', '195 kcal · 4 g protein', 'Planned 200 kcal · 5 g', 'Close to plan');
    for (let times = 0; times < 5; times += 1) await press(`More ${RICE}`);
    has('200 g', '260 kcal · 5 g protein', 'Different');
  });

  it('a plan written as text shows its text, above an empty list', async () => {
    await open({}, { plan: planMeal('Breakfast'), planned: plannedMeal() });
    has('Your plan', 'Oats with milk', 'Oats · 60 g', 'No foods yet');
    expect(screen.queryByText('This meal')).toBeNull();
    expect(screen.queryByText('Cooking oil')).toBeNull();
  });

  it('a changed meal without foods shows what was planned when it was logged', async () => {
    const log = shown({ planned: plannedMeal({ description: 'Millet bowl' }) });
    await open({}, { log, planned: log.planned });
    has('Millet bowl');
    expect(screen.queryByText(RICE)).toBeNull();
  });

  it('one that is taken out can come back to its place', async () => {
    await open({ foods: [food(), typedFood()] });
    await press(`Remove ${RICE}`);
    expect(names()).toEqual(['Chicken curry']);
    has(`${RICE} removed`);
    expect(announce).toHaveBeenCalledWith(`${RICE} removed`);
    await press(`Undo, ${RICE}`);
    expect(names()).toEqual([RICE, 'Chicken curry']);
    expect(screen.queryByText(`${RICE} removed`)).toBeNull();
  });

  it('the units of a food are those of the list', async () => {
    mockList.foods = [listFood(RICE, { id: 'rice', portions: [{ label: 'cup', plural: 'cups', base_amount: 160, grams: 160 }] })];
    await open();
    await press(`Amount of ${RICE}: 150 g`);
    await fireEvent.press(screen.getByRole('radio', { name: 'cup' }));
    has('1 cup', '160 g', '208 kcal');
  });

  it('one more comes from the sheet, which closes', async () => {
    await open();
    await press('Add food');
    await fireEvent.changeText(screen.getByLabelText('Search foods'), 'idli');
    await later(150);
    await press('Add Idli, 100 g, 140 kcal');
    expect(names()).toEqual([RICE, 'Idli']);
    expect(screen.queryByTestId('sheet')).toBeNull();
    expect(announce).toHaveBeenCalledWith('Idli added');
  });

  it('one that isn’t on the list is typed in, over the search; then both close', async () => {
    await open();
    await press('Add food');
    await fireEvent.changeText(screen.getByLabelText('Search foods'), 'fish molee');
    await press('Not on the list? Type it in');
    expect(screen.getAllByTestId('sheet')).toHaveLength(2);
    expect(screen.getByLabelText('Name').props.value).toBe('Fish molee');
    await fireEvent.changeText(screen.getByLabelText('Calories'), '300');
    await fireEvent.press(screen.getAllByRole('button', { name: 'Add food' }).at(-1)!);
    expect(now.foods.at(-1)).toEqual({ typed: true, name: 'Fish molee', calories: 300, protein: null, carbs: null, fats: null });
    expect(screen.queryByTestId('sheet')).toBeNull();
    has('495 kcal · protein not known');
  });

  it('what was typed in can be changed, in its place', async () => {
    await open({ foods: [typedFood(), food()] });
    await press('Change, Chicken curry');
    await fireEvent.changeText(screen.getByLabelText('Calories'), '400');
    await press('Save');
    expect(now.foods).toEqual([typedFood({ calories: 400 }), food()]);
  });

  it('oil is in the sum, and None adds nothing', async () => {
    await open();
    await fireEvent.press(screen.getByRole('radio', { name: '1 tbsp' }));
    expect(now.oil).toEqual(cookingOil('tbsp', 1));
    has('315 kcal · 4 g protein');
    await fireEvent.press(screen.getByRole('radio', { name: 'None' }));
    has('195 kcal · 4 g protein');
  });
});

describe('the photo', () => {
  const add = async (from: 'Take photo' | 'Choose from library' = 'Take photo') => { await press('Add a photo'); await answer(from); await settled(); };

  it('from the camera or the gallery; what was entered is safe before the app is left for it', async () => {
    const photo = await taken('lunch_1.webp');
    mockChoose.mockImplementation(async () => { expect(keepDraft).toHaveBeenCalledTimes(1); return photo; });
    await open();
    await add('Choose from library');
    expect(mockChoose).toHaveBeenCalledWith('gallery', CLIENT, TODAY, 'Lunch');
    expect(now.photo).toEqual(photo);
    expect(keepDraft).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('meal-picture').props.source).toMatchObject({ uri: photo.uri });
    expect(screen.queryByRole('button', { name: 'Add a photo' })).toBeNull();
  });

  it('changed or removed before it was saved, it goes from the phone', async () => {
    const [first, second] = [await taken('lunch_1.webp'), await taken('lunch_2.webp')];
    mockChoose.mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    await open();
    await add();
    await press('Change, photo');
    await answer('Take photo');
    await settled();
    expect([now.photo, files()]).toEqual([second, ['lunch_2.webp']]);
    await press('Remove, photo');
    await settled();
    expect([now.photo, files()]).toEqual([null, []]);
    expect(button('Add a photo')).toBeOnTheScreen();
  });

  it('the one of the logged meal isn’t dropped by its editor', async () => {
    const { path } = await taken('lunch_1.webp');
    const logPhoto: MealPhoto = { kind: 'there', url: 'https://fixture.supabase.co/lunch_1.webp' };
    const log = shown({ ...otherMeal({ meal_type: 'Lunch', photo: path }), delivery: 'queued' });
    await open({}, { log, logPhoto });
    expect(screen.getByTestId('meal-picture').props.source).toMatchObject({ uri: logPhoto.url });
    await press('Remove, photo');
    await settled();
    expect([now.photo, files()]).toEqual([null, ['lunch_1.webp']]);
  });

  it('they changed their mind, or it can’t be read: the meal stays as it is', async () => {
    mockChoose.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error('private text'));
    await open();
    await add();
    expect(screen.queryByRole('alert')).toBeNull();
    await add();
    expect(screen.getByRole('alert')).toHaveTextContent('This photo couldn’t be added. Try another one.');
    expect(now.photo).toBeNull();
  });

  it('that arrives after the editor was closed is dropped', async () => {
    const photo = await taken('lunch_1.webp');
    let arrive!: () => void;
    mockChoose.mockReturnValue(new Promise((resolve) => { arrive = () => resolve(photo); }));
    const { unmount } = await open();
    await add();
    expect(button('Save to lunch')).toBeDisabled();
    await unmount();
    arrive();
    await settled();
    expect(files()).toEqual([]);
  });

  it('is enough, and it is said that the meal won’t have numbers', async () => {
    await open({ foods: [], photo: await taken('lunch_1.webp') }, { plan: null, planned: null });
    has('Your coach sees the photo. This meal won’t have numbers.');
    expect(screen.queryByText('This meal')).toBeNull();
    await press('Save to lunch');
    expect(onSave).toHaveBeenCalledWith({ items: null, amounts: { calories: null, protein: null, carbs: null, fats: null } });
  });

  it('that isn’t on this device any more is said to be gone', async () => {
    await open({}, { photoGone: true });
    has('The photo isn’t on this device any more. Take it again, or add what you ate.');
    expect(button('Add a photo')).toBeOnTheScreen();
  });
});

describe('saving', () => {
  it('gives the foods and their numbers', async () => {
    await open({ oil: cookingOil('tsp', 1) });
    await press('Save to lunch');
    expect(onSave).toHaveBeenCalledWith({ items: [food(), cookingOil('tsp', 1)], amounts: { calories: 234.8, protein: 4.1, carbs: 42, fats: 5 } });
  });

  it('nothing is no meal; that is said after pressing Save, and until there is something', async () => {
    await open({ foods: [] }, { plan: null, planned: null });
    expect(screen.queryByRole('alert')).toBeNull();
    await press('Save to lunch');
    expect(screen.getByRole('alert')).toHaveTextContent('Add a food or a photo.');
    expect(onSave).not.toHaveBeenCalled();
    await press('Add food');
    await fireEvent.changeText(screen.getByLabelText('Search foods'), 'idli');
    await later(150);
    await press(/^Add Idli/);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each<[string, EatenFood[], string]>([
    ['the 41st food', Array.from({ length: 41 }, () => food({ quantity: 5 })), 'That’s more than 40 foods. Take some out.'],
    ['too many calories', [food({ quantity: 9999, base: { ...food().base, calories: 884 } })], 'That’s more than 20,000 kcal. Check the amounts.'],
  ])('%s is refused in plain words, without red', async (_name, foods, words) => {
    await open({ foods });
    await press('Save to lunch');
    const said = screen.getByRole('alert');
    expect(said).toHaveTextContent(words);
    expect(StyleSheet.flatten(said.props.style).color).toBe(StyleSheet.flatten(screen.getByText('This meal').props.style).color);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('the button says what it does', async () => {
    await open({}, { place: { userId: CLIENT, date: TODAY, meal: 'Extra' }, plan: null, planned: null });
    expect(button('Save meal')).toBeOnTheScreen();
    await screen.unmount();
    await open({}, { log: shown() });
    expect(button('Save changes')).toBeOnTheScreen();
    await screen.unmount();
    mockWindow = { ...mockWindow, fontScale: 1.6 };   // the long words don't fit in the button then
    await open();
    expect(button('Save meal')).toBeOnTheScreen();
  });

  it('while it is saved it can’t be pressed again, and a phone that can’t keep it says so', async () => {
    await open({}, { saving: true });
    expect(button('Saving…')).toBeDisabled();
    await screen.unmount();
    await open({}, { failed: true });
    expect(screen.getByRole('alert')).toHaveTextContent('This meal couldn’t be saved on your phone. Try again.');
  });
});

it('a note for the coach has at most 500 letters, counted as the database counts them', async () => {
  await open();
  const note = screen.getByLabelText('Note for your coach, optional');
  await fireEvent.changeText(note, 'At a wedding');
  expect(now.note).toBe('At a wedding');
  await fireEvent.changeText(note, 'x'.repeat(501));
  expect(now.note).toBe('x'.repeat(500));
  await fireEvent.changeText(note, `${'x'.repeat(499)}🍛🍛`);
  expect(now.note).toBe(`${'x'.repeat(499)}🍛`);
  // The field's own limit would stop after 250 of these.
  await fireEvent.changeText(note, '🍛'.repeat(499));
  expect(now.note).toBe('🍛'.repeat(499));
  expect(note.props.maxLength).toBeUndefined();
});

it('a full note takes no more letters: one that is typed in the middle doesn’t push out the end', async () => {
  const full = `${'x'.repeat(485)} and no curd it`;
  await open({ note: full });
  const note = screen.getByLabelText('Note for your coach, optional');
  await fireEvent.changeText(note, `${'x'.repeat(200)}y${'x'.repeat(285)} and no curd it`);
  expect(now.note).toBe(full);
});

it('what was eaten lately can be added again, also without the food list', async () => {
  mockList = { state: 'missing', foods: [], retry: mockRetryList };
  const earlier = shown({ id: mealId(8), date: '2026-12-28', status: 'other', items: [typedFood()] });
  await open({}, { logs: [earlier] });
  await press('Add food');
  await press('Add Chicken curry, 320 kcal');
  expect(names()).toEqual([RICE, 'Chicken curry']);
});

describe('the reader', () => {
  /** What the reader was led to, by its name. */
  const reader: (string | undefined)[] = [];
  const TYPE = 'Not on the list? Type it in';
  beforeEach(() => {
    reader.length = 0;
    jest.spyOn(AccessibilityInfo, 'setAccessibilityFocus').mockImplementation((node) => { reader.push((node as unknown as { props: { accessibilityLabel?: string } }).props.accessibilityLabel); });
  });

  it('goes on at "Add food" once the sheet is closed, with a food or without one', async () => {
    await open();
    await press('Add food');
    await press('Close Add food');
    expect(reader).toEqual(['Add food']);
    await press('Add food');
    await press(TYPE);
    await fireEvent.changeText(screen.getByLabelText('Name'), 'Fish molee');
    await fireEvent.changeText(screen.getByLabelText('Calories'), '320');
    await fireEvent.press(screen.getAllByRole('button', { name: 'Add food' }).at(-1)!);
    expect(names()).toEqual([RICE, 'Fish molee']);
    expect(reader.at(-1)).toBe('Add food');
  });

  it('is back at "Type it in" when nothing was typed in', async () => {
    await open();
    await press('Add food');
    await press(TYPE);
    await press('Close Type in a food');
    expect(reader).toEqual([TYPE]);
  });

  it('is back at "Change" of a food that was typed in, also when it has another name now', async () => {
    await open({ foods: [food(), typedFood()] });
    await press('Change, Chicken curry');
    await fireEvent.changeText(screen.getByLabelText('Name'), 'Fish molee');
    await press('Save');
    expect(reader).toEqual(['Change, Fish molee']);
  });

  it('is at the food again after "Undo"', async () => {
    await open({ foods: [food(), typedFood()] });
    await press('Remove Chicken curry');
    reader.length = 0;
    await press('Undo, Chicken curry');
    expect(reader).toEqual(['Remove Chicken curry']);
    await press(`Remove ${RICE}`);
    expect(reader.at(-1)).not.toBe('Remove Chicken curry');
  });
});

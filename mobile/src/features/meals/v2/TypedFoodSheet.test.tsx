import { fireEvent, render, screen } from '@testing-library/react-native';

import type { TypedFood } from '../../../../../shared/meal-log';
import { typedFood } from '../mealFixture';
import { TypedFoodSheet } from './TypedFoodSheet';

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
jest.mock('@gorhom/bottom-sheet', () => {
  const React = jest.requireActual('react');
  const { TextInput, View } = jest.requireActual('react-native');
  const Modal = React.forwardRef(function MockModal({ children, handleComponent, onDismiss }: any, ref: any) {
    const [open, setOpen] = React.useState(false);
    React.useImperativeHandle(ref, () => ({ present: () => setOpen(true), dismiss: () => { setOpen(false); onDismiss(); } }));
    return open ? React.createElement(View, null, handleComponent(), children) : null;
  });
  return { BottomSheetModal: Modal, BottomSheetBackdrop: View, BottomSheetScrollView: View, BottomSheetTextInput: TextInput, useBottomSheetTimingConfigs: (config: unknown) => config };
});

const onSave = jest.fn<void, [TypedFood]>();
const onClose = jest.fn();
const open = (start: { name: string } | { food: TypedFood }) => render(<TypedFoodSheet visible start={start} onClose={onClose} onSave={onSave} />);
const field = (label: string) => screen.getByLabelText(label);
const type = (label: string, text: string) => fireEvent.changeText(field(label), text);
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const said = () => screen.queryAllByRole('alert').map((each) => each.props.children as string);

beforeEach(() => jest.clearAllMocks());

it('a name and its calories are enough', async () => {
  await open({ name: 'Fish molee' });
  expect(field('Name').props.value).toBe('Fish molee');
  await type('Calories', '320,5');
  await press('Add food');
  expect(onSave).toHaveBeenCalledWith({ typed: true, name: 'Fish molee', calories: 320.5, protein: null, carbs: null, fats: null });
});

it('protein, carbs and fat go with it if they know them', async () => {
  await open({ name: '' });
  for (const [label, text] of [['Name', 'Chicken curry'], ['Calories', '320'], ['Protein, optional', '24'], ['Carbs, optional', '12'], ['Fat, optional', '18']]) await type(label, text);
  await press('Add food');
  expect(onSave).toHaveBeenCalledWith(typedFood());
});

it('says what is missing, beside its field, and saves nothing; typing there takes it away', async () => {
  await open({ name: '' });
  await type('Protein, optional', '2000');
  await press('Add food');
  expect(said()).toEqual(['Give it a name.', 'Enter the calories.', 'Enter a number from 0 to 1,000, or leave it empty.']);
  expect(onSave).not.toHaveBeenCalled();
  await type('Name', 'Curry');
  expect(said()).not.toContain('Give it a name.');
});

it('a name has at most 80 letters', async () => {
  await open({ name: 'x'.repeat(100) });
  expect(field('Name').props.value).toBe('x'.repeat(80));
  await type('Name', 'y'.repeat(81));
  expect(field('Name').props.value).toBe('y'.repeat(80));
});

it('a full name takes no more letters: one that is typed in the middle doesn’t push out the end', async () => {
  const name = `${'x'.repeat(76)} dal`;
  await open({ name });
  await type('Name', `${'x'.repeat(40)}y${'x'.repeat(36)} dal`);
  expect(field('Name').props.value).toBe(name);
});

it('an emoji is one of them, and is never cut in half: the database takes no half', async () => {
  await open({ name: `${'x'.repeat(79)}🍛🍛` });
  expect(field('Name').props.value).toBe(`${'x'.repeat(79)}🍛`);
  await type('Name', '🍛'.repeat(80));
  await type('Calories', '320');
  await press('Add food');
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ name: '🍛'.repeat(80) }));
});

it('changes one that is in the meal', async () => {
  await open({ food: typedFood({ protein: null, calories: 320.5 }) });
  expect([field('Name'), field('Calories'), field('Protein, optional'), field('Carbs, optional')].map((one) => one.props.value)).toEqual(['Chicken curry', '320.5', '', '12']);
  await type('Calories', '400');
  await press('Save');
  expect(onSave).toHaveBeenCalledWith(typedFood({ protein: null, calories: 400 }));
});

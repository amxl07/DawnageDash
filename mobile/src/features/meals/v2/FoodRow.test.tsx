import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';

import type { EatenFood } from '../../../../../shared/meal-log';
import type { Food } from '../../../../../shared/nutrition/types';
import { listFood } from '../foodFixture';
import { food, typedFood } from '../mealFixture';
import { FoodRow } from './FoodRow';

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const RICE = 'Rice, white, cooked';
const listed = listFood(RICE, { id: 'rice', calories: 130, protein: 2.7, carbs: 28, fats: 0.3, portions: [{ label: 'cup', plural: 'cups', base_amount: 160, grams: 160 }] });
const onRemove = jest.fn();
const onEdit = jest.fn();
let now: EatenFood;
/** The row as it stands in a meal: what it changes comes back to it. */
function Row({ start, of }: { start: EatenFood; of?: Food }) {
  const [shown, setShown] = useState(start);
  const [isOpen, setIsOpen] = useState(false);
  now = shown;
  return <FoodRow food={shown} listed={of} isFirst isOpen={isOpen} onOpen={() => setIsOpen(!isOpen)} onChange={setShown} onRemove={onRemove} onEdit={onEdit} />;
}
const open = (start: EatenFood = food(), of?: Food) => render(<Row start={start} of={of} />);
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = (name: string | RegExp) => fireEvent.press(button(name));
const unit = (name: string) => screen.getByRole('radio', { name });
const field = () => screen.getByLabelText(/^Amount in/);
const type = (text: string) => fireEvent.changeText(field(), text);

beforeEach(() => jest.clearAllMocks());

it('has its name, its amount and its calories', async () => {
  await open();
  for (const text of [RICE, '150 g', '195 kcal']) expect(screen.getByText(text)).toBeOnTheScreen();
  expect(screen.queryByLabelText(/^Amount in/)).toBeNull();
});

it('what is counted has its weight, too', async () => {
  await open(food({ quantity: 2, unit: 'cup', unit_plural: 'cups', unit_base_amount: 160, unit_grams: 160, unit_step: 0.5 }));
  for (const text of ['2 cups', '320 g', '416 kcal']) expect(screen.getByText(text)).toBeOnTheScreen();
});

it('− and + go by the step of the unit, and − stops before nothing is left', async () => {
  await open(food({ quantity: 10 }));
  await press(`More ${RICE}`);
  expect(now).toMatchObject({ quantity: 15 });
  await press(`Less ${RICE}`);
  await press(`Less ${RICE}`);
  expect(now).toMatchObject({ quantity: 5 });
  expect(button(`Less ${RICE}`)).toBeDisabled();
  expect(screen.getByText('7 kcal')).toBeOnTheScreen();
});

it('a tap on the amount opens the number and the units, and another one closes them', async () => {
  await open(food(), listed);
  await press(`Amount of ${RICE}: 150 g`);
  expect(button(`Amount of ${RICE}: 150 g`)).toBeExpanded();
  expect(field().props.value).toBe('150');
  expect(screen.getAllByRole('radio').map((one) => one.props.accessibilityLabel)).toEqual(['g', 'cup', 'oz']);
  expect(unit('g')).toBeChecked();
  await press(`Amount of ${RICE}: 150 g`);
  expect(screen.queryByLabelText(/^Amount in/)).toBeNull();
});

it.each([['1,5', 1.5], ['1.5', 1.5], ['1/2', 0.5]])('"%s" is %d', async (text, quantity) => {
  await open(food({ quantity: 1, unit: 'cup', unit_plural: 'cups', unit_base_amount: 160 }));
  await press(/^Amount of/);
  await type(text);
  expect(now).toMatchObject({ quantity, unit: 'cup' });
  expect(field().props.value).toBe(text);
});

it('40 g of a food that came in cups', async () => {
  await open(food({ quantity: 1, unit: 'cup', unit_plural: 'cups', unit_base_amount: 160, unit_step: 0.5 }), listed);
  await press(/^Amount of/);
  await fireEvent.press(unit('g'));
  expect(field().props.value).toBe('160');
  expect(unit('g')).toBeChecked();
  await type('40');
  expect(now).toMatchObject({ quantity: 40, unit: 'g', unit_base_amount: 1 });
  expect(screen.getByText('52 kcal')).toBeOnTheScreen();
});

it('an amount that can’t be is said to be so, and the last good one stays', async () => {
  await open();
  await press(/^Amount of/);
  await type('');
  expect(now).toMatchObject({ quantity: 150 });
  expect(screen.queryByRole('alert')).toBeNull();
  await type('10000');
  expect(screen.getByRole('alert')).toHaveTextContent('The most is 9,999.');
  expect(now).toMatchObject({ quantity: 150 });
  await fireEvent(field(), 'blur');
  expect(field().props.value).toBe('150');
  expect(screen.queryByRole('alert')).toBeNull();
});

it('+ beside the open field changes the number in it', async () => {
  await open();
  await press(/^Amount of/);
  await type('100');
  await press(`More ${RICE}`);
  expect(field().props.value).toBe('110');
});

it('without the food list it has its own unit, and grams', async () => {
  await open(food({ quantity: 1, unit: 'cup', unit_plural: 'cups', unit_base_amount: 160 }));
  await press(/^Amount of/);
  expect(screen.getAllByRole('radio').map((one) => one.props.accessibilityLabel)).toEqual(['g', 'oz', 'cup']);
});

it('can be taken out', async () => {
  await open();
  await press(`Remove ${RICE}`);
  expect(onRemove).toHaveBeenCalledTimes(1);
});

it('a food that was typed in has no amount: its numbers can be changed', async () => {
  await open(typedFood());
  for (const text of ['Chicken curry', '320 kcal', '24 g protein']) expect(screen.getByText(text)).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: /^(More|Less|Amount)/ })).toBeNull();
  await press('Change, Chicken curry');
  expect(onEdit).toHaveBeenCalledTimes(1);
  await press('Remove Chicken curry');
  expect(onRemove).toHaveBeenCalledTimes(1);
});

it('a protein nobody gave isn’t shown as 0', async () => {
  await open(typedFood({ protein: null }));
  expect(screen.queryByText(/protein/)).toBeNull();
});

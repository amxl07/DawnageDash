import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';

import { cookingOil } from '../../../../../shared/meal-log';
import type { MealForm } from '../meal-form';
import { CookingOil } from './CookingOil';

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));

type Oil = Pick<MealForm, 'oil' | 'noOil'>;
let now: Oil;
function Card({ start }: { start: Oil }) {
  const [shown, setShown] = useState(start);
  now = shown;
  return <CookingOil {...shown} onChange={setShown} />;
}
const open = (start: Partial<Oil> = {}) => render(<Card start={{ oil: null, noOil: false, ...start }} />);
const choose = (name: string) => fireEvent.press(screen.getByRole('radio', { name }));
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const chosen = () => screen.getAllByRole('radio').filter((one) => one.props.accessibilityState.checked).map((one) => one.props.accessibilityLabel);

it('nothing is chosen for them, and nothing is said about its calories', async () => {
  await open();
  expect(screen.getByLabelText('Cooking oil')).toBeOnTheScreen();
  expect(screen.getAllByRole('radio').map((one) => one.props.accessibilityLabel)).toEqual(['None', '1 tsp', '1 tbsp', 'More']);
  expect(chosen()).toEqual([]);
  expect(screen.queryByText(/kcal/)).toBeNull();
});

it('a spoon of it, with its calories', async () => {
  await open();
  await choose('1 tsp');
  expect(now).toEqual({ oil: cookingOil('tsp', 1), noOil: false });
  expect(screen.getByText('+40 kcal')).toBeOnTheScreen();
  await choose('1 tbsp');
  expect(now).toEqual({ oil: cookingOil('tbsp', 1), noOil: false });
  expect(chosen()).toEqual(['1 tbsp']);
  expect(screen.getByText('+120 kcal')).toBeOnTheScreen();
});

it('None is an answer: it takes the oil away', async () => {
  await open({ oil: cookingOil('tsp', 1) });
  await choose('None');
  expect(now).toEqual({ oil: null, noOil: true });
  expect(chosen()).toEqual(['None']);
  expect(screen.getByText('+0 kcal')).toBeOnTheScreen();
});

it('More starts at 2 tbsp, with − and +', async () => {
  await open();
  await choose('More');
  expect(now).toEqual({ oil: cookingOil('tbsp', 2), noOil: false });
  await press('More oil');
  expect(now.oil).toMatchObject({ quantity: 2.5, unit: 'tbsp' });
  expect(screen.getByText('2.5 tbsp')).toBeOnTheScreen();
  await choose('More');
  expect(now.oil).toMatchObject({ quantity: 2.5 });
});

it('More stays more than 1 tbsp', async () => {
  await open({ oil: cookingOil('tbsp', 2) });
  await press('Less oil');
  expect(now.oil).toMatchObject({ quantity: 1.5 });
  expect(screen.getByRole('button', { name: 'Less oil' })).toBeDisabled();
  expect(chosen()).toEqual(['More']);
});

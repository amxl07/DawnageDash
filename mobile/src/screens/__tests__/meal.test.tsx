import { act, render, screen } from '@testing-library/react-native';

import MealRoute from '../../../app/(app)/meal';

let mockDesign: 'v1' | 'v2' | null;
jest.mock('@/design/variant', () => ({ useKnownDesign: () => mockDesign }));
jest.mock('expo-router', () => {
  const { Text } = jest.requireActual('react-native');
  return { Redirect: ({ href }: { href: string }) => <Text>{`to ${href}`}</Text> };
});
jest.mock('@/features/meals/v2/MealPage', () => ({ MealScreen: () => { const { Text } = jest.requireActual('react-native'); return <Text>the meal</Text>; } }));

it('the page of a meal is only in the new design; the old one leads to Nutrition', async () => {
  mockDesign = 'v1';
  const { rerender } = await render(<MealRoute />);
  expect(screen.getByText('to /(app)/(tabs)/nutrition')).toBeOnTheScreen();
  mockDesign = 'v2';
  await rerender(<MealRoute />);
  expect(screen.getByText('the meal')).toBeOnTheScreen();
});

it('until it is known which design this device has, nobody is sent away', async () => {
  mockDesign = null;
  await render(<MealRoute />);
  await act(async () => undefined);
  expect(screen.queryByText(/./)).toBeNull();
});

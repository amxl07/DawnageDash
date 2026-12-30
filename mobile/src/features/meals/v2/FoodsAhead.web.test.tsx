import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { FoodsAhead } from './FoodsAhead.web';

const mockLoad = jest.fn();
const mockRoute = jest.fn();
jest.mock('./mealFile', () => ({ mealFileHere: () => null, loadMealFile: () => mockLoad(), loadMealRoute: () => mockRoute() }));

const open = async () => {
  await render(<><Text>today</Text><FoodsAhead wanted /></>);
  await act(async () => { for (let turns = 0; turns < 10; turns += 1) await Promise.resolve(); });
};
beforeEach(() => { jest.resetAllMocks(); mockRoute.mockResolvedValue({}); });

it('gets the food list once its file is there, and the page of a meal with it', async () => {
  mockLoad.mockResolvedValue({ FoodsAhead: ({ wanted }: { wanted: boolean }) => <Text>{`the list, ${wanted ? 'wanted' : 'not yet'}`}</Text> });
  await open();
  expect(screen.getByText('the list, wanted')).toBeOnTheScreen();
  expect(mockRoute).toHaveBeenCalledTimes(1);
});

it('Nutrition stays when the files can’t be loaded', async () => {
  mockLoad.mockRejectedValue(new Error('404'));
  mockRoute.mockRejectedValue(new Error('404'));
  await open();
  expect(screen.getByText('today')).toBeOnTheScreen();
});

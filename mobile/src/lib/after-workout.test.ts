import { rereadAfterWorkout } from './after-workout';

const read = (delivered: boolean) => {
  const invalidateQueries = jest.fn(async () => undefined);
  rereadAfterWorkout({ invalidateQueries }, 'user-1', delivered);
  return invalidateQueries.mock.calls.map(([filter]: any) => filter.queryKey);
};

it('a delivered workout reads the profile again', () => {
  expect(read(true)).toEqual([['workoutLogs'], ['userProfile', 'user-1']]);
});
it('a queued workout does not', () => {
  expect(read(false)).toEqual([['workoutLogs']]);
});

import { weekSessions } from './week-sessions';

const days = [1, 2, 3, 4].map((day_number) => ({ day_number }));

it('counts each session of the plan once, and none that isn’t in it', () => {
  expect(weekSessions(days, [2, 2, 4, 9])).toEqual({ done: 2, planned: 4 });
});

it('is no number until the week’s sessions are known, or without a plan', () => {
  expect(weekSessions(days, null)).toBeNull();
  expect(weekSessions([], [1])).toBeNull();
});

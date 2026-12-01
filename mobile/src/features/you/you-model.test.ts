import { programDayLabel } from './you-model';

it('counts the program day from the start date', () => {
  expect(programDayLabel('2026-11-20', '2026-11-20')).toBe('Day 1 of your program');
  expect(programDayLabel('2026-11-20', '2026-12-01')).toBe('Day 12 of your program');
});

it('says when a future program starts', () => {
  expect(programDayLabel('2026-12-07', '2026-12-02')).toBe('Your program starts 7 December');
});

it('has no program line without a valid start date', () => {
  expect(programDayLabel(null, '2026-12-02')).toBeNull();
  expect(programDayLabel('2026-02-30', '2026-12-02')).toBeNull();
  expect(programDayLabel('soon', '2026-12-02')).toBeNull();
});

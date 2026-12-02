import { isBestYet, type BestYetSet } from './bestYet';

const lift = (weight: string, reps: string, extra: Partial<BestYetSet> = {}): BestYetSet => ({ tracking: 'weight-reps', weight, reps, duration: '', kind: 'work', completed: true, ...extra });
const hold = (duration: string): BestYetSet => ({ tracking: 'duration', weight: '', reps: '', duration, kind: 'work', completed: true });

it('heavier beats, and the same weight needs more reps', () => {
  const earlier = [lift('100', '5'), lift('95', '8')];
  expect(isBestYet(lift('102.5', '1'), earlier, true)).toBe(true);
  expect(isBestYet(lift('100', '6'), earlier, true)).toBe(true);
  expect(isBestYet(lift('100', '5'), earlier, true)).toBe(false);
  expect(isBestYet(lift('97.5', '12'), earlier, true)).toBe(false);
});

it('the first ever session is never best yet', () => {
  expect(isBestYet(lift('100', '5'), [], false)).toBe(false);
  expect(isBestYet(lift('105', '5'), [lift('100', '5')], false)).toBe(false);
});

it('warm-ups and incomplete sets neither count nor are beaten', () => {
  const earlier = [lift('140', '3', { kind: 'warmup' }), lift('120', '5', { completed: false }), lift('100', '5')];
  expect(isBestYet(lift('105', '5'), earlier, true)).toBe(true);
  expect(isBestYet(lift('150', '5', { kind: 'warmup' }), earlier, true)).toBe(false);
  expect(isBestYet(lift('150', '5', { completed: false }), earlier, true)).toBe(false);
});

it('bodyweight sets compare reps', () => {
  expect(isBestYet(lift('', '21'), [lift('', '20')], true)).toBe(true);
  expect(isBestYet(lift('', ''), [lift('', '20')], true)).toBe(false);
});

it('timed sets compare duration', () => {
  expect(isBestYet(hold('65'), [hold('60'), hold('45')], true)).toBe(true);
  expect(isBestYet(hold('60'), [hold('60')], true)).toBe(false);
});

it('uses the database number rule: unreadable weights never count, assistance weights compare', () => {
  expect(isBestYet(lift('20kg', '10'), [lift('I0', '8')], true)).toBe(false);
  expect(isBestYet(lift('20', '8.5'), [lift('10', '8')], true)).toBe(false);
  expect(isBestYet(lift('-30', '8'), [lift('-32', '8')], true)).toBe(true);
  expect(isBestYet(lift('62.125', '8'), [lift('60', '8')], true)).toBe(false);
  expect(isBestYet(hold('60.4'), [hold('60')], true)).toBe(false);
  expect(isBestYet(lift('105', '5'), [lift('I0', '8')], true)).toBe(true);
});

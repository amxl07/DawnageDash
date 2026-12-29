/* eslint-disable @typescript-eslint/no-require-imports */
import { meal } from './mealFixture';

const mockStore = new Map<string, string>();
const mockWrite = jest.fn(async (key: string, value: string) => { mockStore.set(key, value); });
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: async (key: string) => mockStore.get(key) ?? null, setItem: (key: string, value: string) => mockWrite(key, value) }));

/** The app closed and opened again. */
const opened = () => { jest.resetModules(); return require('./ownWrites') as typeof import('./ownWrites'); };
const breakfast = meal();
const day = (n: number) => meal({ date: `2026-${String(Math.floor(n / 28) + 1).padStart(2, '0')}-${String((n % 28) + 1).padStart(2, '0')}` });

beforeEach(() => { mockStore.clear(); mockWrite.mockClear(); });

it('keeps the marks of each client, day and meal, also when the app is closed', async () => {
  const own = opened();
  await own.addMark(breakfast, 'a');
  await own.addMark(meal({ id: 'another id' }), 'b');
  await own.addMark(meal({ meal_type: 'Dinner' }), 'c');
  const later = opened();
  await expect(later.ownMarks(breakfast)).resolves.toEqual(['a', 'b']);
  await expect(later.ownMarks(meal({ date: '2026-12-28' }))).resolves.toEqual([]);
  await expect(later.ownMarks(meal({ user_id: 'someone-else' }))).resolves.toEqual([]);
});

it('writes a mark once', async () => {
  const own = opened();
  await own.addMark(breakfast, 'a');
  await own.addMark(breakfast, 'a');
  expect(mockWrite).toHaveBeenCalledTimes(1);
});

it('puts new marks in place of the old ones, and forgets a meal that is gone', async () => {
  const own = opened();
  await own.addMark(breakfast, 'a');
  await own.keepMarks(breakfast, ['b']);
  await expect(own.ownMarks(breakfast)).resolves.toEqual(['b']);
  await own.keepMarks(breakfast, []);
  expect(mockStore.get('meal-outbox:own')).toBe('{}');
});

it('loses none when several meals are sent at once', async () => {
  const own = opened();
  await Promise.all([0, 1, 2, 3].map((n) => own.addMark(day(n), String(n))));
  await expect(Promise.all([0, 1, 2, 3].map((n) => own.ownMarks(day(n))))).resolves.toEqual([['0'], ['1'], ['2'], ['3']]);
});

it('keeps the 100 meals that were written last', async () => {
  const own = opened();
  for (let n = 0; n < 100; n += 1) await own.addMark(day(n), 'a');
  await own.addMark(day(0), 'b');
  await own.addMark(day(100), 'a');
  await expect(Promise.all([0, 1, 2, 100].map((n) => own.ownMarks(day(n))))).resolves.toEqual([['a', 'b'], [], ['a'], ['a']]);
});

it('never stops a meal from being sent: when it can’t be read there are no marks, and when it can’t be written that is no error', async () => {
  mockStore.set('meal-outbox:own', '{broken');
  const own = opened();
  await expect(own.ownMarks(breakfast)).resolves.toEqual([]);
  mockWrite.mockRejectedValueOnce(new Error('The disk is full'));
  await expect(own.addMark(breakfast, 'a')).resolves.toBeUndefined();
  await own.addMark(breakfast, 'b');
  await expect(own.ownMarks(breakfast)).resolves.toEqual(['b']);
});

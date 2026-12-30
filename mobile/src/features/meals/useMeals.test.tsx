/* eslint-disable @typescript-eslint/no-require-imports */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { at, CLIENT, dayPlan, food, meal, mealId, mealLog, mealServer, otherMeal, plannedMeal, reply, TODAY } from './mealFixture';
import { mealsOfDay } from './day-model';
import { flushMealOutbox, removeMeal, saveMeal, subscribeMealDelivery } from './mealOutbox';
import { photoPath, photoServer } from './photoFixture';
import { afterMealDelivery, inputOf, useMeals } from './useMeals';

const mockServer = mealServer();
const mockPhotos = photoServer();
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: '11111111-1111-4111-8111-111111111111' } }) }));
jest.mock('@/lib/supabase', () => ({ supabase: { auth: { refreshSession: async () => ({ error: null }) }, from: (table: string) => mockServer.from(table), storage: { from: (bucket: string) => mockPhotos.storage.from(bucket) } } }));

let client: QueryClient;
let stop: () => void;
const open = () => renderHook(useMeals, { wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
const ready = async () => { const hook = await open(); await waitFor(() => expect(hook.result.current.state).toBe('ready')); return hook; };
const offline = () => { mockServer.trouble = () => 'no signal'; };
const online = () => { mockServer.trouble = () => null; };
/** Waits until nothing is being read any more, and the hook, which hears of it a moment later, knows too. */
const settled = () => {
  const moment = () => new Promise((resolve) => { setTimeout(resolve, 5); });
  return act(async () => { do await moment(); while (client.isFetching()); await moment(); });
};
/** The same, when the meals couldn't be read again. */
const failedAgain = async () => { await settled(); expect(client.getQueryState(['meals', CLIENT, 'logs'])?.status).toBe('error'); };
const LUNCH = mealLog({ ...otherMeal(), id: mealId(2), meal_type: 'Lunch', created_at: at('12:00'), updated_at: at('12:00') });

beforeEach(async () => {
  jest.useFakeTimers({ doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'nextTick', 'queueMicrotask'], now: new Date(2026, 11, 29, 18, 0) });
  await require('@react-native-async-storage/async-storage').clear();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: 'always' } } });
  stop = subscribeMealDelivery((event) => afterMealDelivery(client, event));   // as useOutboxFlusher does
  Object.assign(mockServer, { logs: [mealLog(), LUNCH], replies: [reply()], calls: [], now: at('18:00') });
  online();
});
afterEach(() => { stop(); client.clear(); jest.useRealTimers(); });

it('reads the meals of the last 30 days and the coach’s answers to them, of this client', async () => {
  mockServer.logs.push(mealLog({ id: mealId(3), date: '2026-11-30' }), mealLog({ id: mealId(4), date: '2026-11-29' }), mealLog({ id: mealId(5), user_id: 'someone-else' }));
  // The answer to a meal that was logged just after midnight in India: by the server's clock it is still the day before.
  mockServer.replies.push(reply({ meal_log_id: mealId(3), liked: true, body: null, created_at: '2026-11-29T19:00:00+00:00' }), reply({ meal_log_id: mealId(4), created_at: '2026-11-28T19:00:00+00:00' }), reply({ meal_log_id: mealId(5), client_id: 'someone-else' }));
  const { result } = await open();
  await waitFor(() => expect(result.current.state).toBe('ready'));
  expect(result.current.logs).toEqual([{ ...mealLog(), delivery: 'synced' }, { ...LUNCH, delivery: 'synced' }, { ...mealLog({ id: mealId(3), date: '2026-11-30' }), delivery: 'synced' }]);
  expect(result.current.answers).toEqual(new Map([[mealId(1), { liked: false, body: 'Good start.' }], [mealId(3), { liked: true, body: null }]]));
});

it('says "loading" until everything is read', async () => {
  let answer!: () => void;
  const held = new Promise<null>((resolve) => { answer = () => resolve(null); });
  mockServer.trouble = ({ table }) => (table === 'meal_replies' ? held : null);
  const { result } = await open();
  await waitFor(() => expect(result.current.logs).toHaveLength(2));
  expect(result.current.state).toBe('loading');
  await act(async () => { answer(); });
  await waitFor(() => expect(result.current.state).toBe('ready'));
});

it('a refresh that fails isn’t "error" while the rest is still being read', async () => {
  client.setQueryData(['meals', CLIENT, 'logs'], [mealLog()], { updatedAt: 1 });   // from the pack
  let answer!: () => void;
  const held = new Promise<null>((resolve) => { answer = () => resolve(null); });
  mockServer.trouble = ({ table }) => (table === 'meal_replies' ? held : 'no signal');
  const { result } = await open();
  await waitFor(() => expect(client.getQueryState(['meals', CLIENT, 'logs'])?.status).toBe('error'));
  await waitFor(() => expect(result.current).toMatchObject({ state: 'loading', logs: [{ id: mealId(1) }] }));
  answer();
  await settled();
  expect(result.current.state).toBe('ready');
});

it.each(['meal_logs', 'meal_replies'])('a failed read of %s is "error", not an empty day, and can be tried again', async (broken) => {
  mockServer.trouble = ({ table }) => (table === broken ? 'no signal' : null);
  const { result } = await open();
  await waitFor(() => expect(result.current.state).toBe('error'));
  online();
  await act(async () => { result.current.refresh(); });
  await waitFor(() => expect(result.current.state).toBe('ready'));
  expect(result.current.logs).toHaveLength(2);
});

it('when the meals can’t be read, one that is logged now is there all the same', async () => {
  offline();
  const { result } = await open();
  await waitFor(() => expect(result.current.state).toBe('error'));
  await act(async () => { await saveMeal(CLIENT, meal({ meal_type: 'Dinner' })); });
  await waitFor(() => expect(result.current.logs).toEqual([expect.objectContaining({ meal_type: 'Dinner', delivery: 'queued' })]));
  expect(result.current.state).toBe('error');
});

it('a refresh that fails keeps what was read', async () => {
  const { result } = await ready();
  offline();
  await act(async () => { result.current.refresh(); });
  await failedAgain();
  expect(result.current).toMatchObject({ state: 'ready', logs: [{ id: mealId(1) }, { id: mealId(2) }] });
});

it('counts with numbers, also when the database sends them as text', async () => {
  mockServer.logs = [{ ...mealLog(), calories: '400.0', protein: '20.0', carbs: '50.0', fats: null } as unknown as ReturnType<typeof mealLog>];
  const { result } = await ready();
  expect(result.current.logs).toEqual([{ ...mealLog({ fats: null }), delivery: 'synced' }]);
});

describe('what waits on the phone', () => {
  it('lies over what was read: a new meal is there, and a changed one keeps its id, its plan and its answer', async () => {
    mockServer.logs = [mealLog({ ...otherMeal(), planned: plannedMeal({ calories: 390 }), created_at: at('08:00') }), LUNCH];
    const { result } = await ready();
    offline();
    await act(async () => {
      await saveMeal(CLIENT, meal({ id: mealId(8), note: 'All of it' }), at('08:00'));
      await saveMeal(CLIENT, meal({ id: mealId(9), meal_type: 'Dinner' }));
    });
    await waitFor(() => expect(result.current.logs).toEqual([
      { ...mealLog({ planned: plannedMeal({ calories: 390 }), calories: 390, note: 'All of it' }), delivery: 'queued' },
      { ...LUNCH, delivery: 'synced' },
      { ...meal({ id: mealId(9), meal_type: 'Dinner' }), photo_removed_at: null, created_at: expect.any(String), updated_at: expect.any(String), delivery: 'queued', firstTap: true },
    ]));
    expect(result.current.answers.get(result.current.logs[0].id)).toEqual({ liked: false, body: 'Good start.' });
  });

  it('a change whose meal couldn’t be read says what the client had seen, so that the next change can too', async () => {
    offline();
    await saveMeal(CLIENT, meal({ note: 'All of it' }), at('08:00'));
    const { result } = await open();
    await waitFor(() => expect(result.current.logs).toEqual([expect.objectContaining({ note: 'All of it', updated_at: at('08:00') })]));
  });

  it('says that it is only a tap from a client who was shown no meal, until more is said, or when they had seen one', async () => {
    const { result } = await ready();
    offline();
    const dinner = meal({ id: mealId(9), meal_type: 'Dinner' });
    const marks = () => result.current.logs.map(({ meal_type, firstTap }) => [meal_type, firstTap]);
    await act(async () => {
      await saveMeal(CLIENT, meal({ status: 'skipped' }), at('08:00'));
      await saveMeal(CLIENT, dinner);
    });
    await waitFor(() => expect(marks()).toEqual([['Breakfast', undefined], ['Lunch', undefined], ['Dinner', true]]));
    expect(inputOf(result.current.logs[2])).toEqual(dinner);
    await act(async () => { await saveMeal(CLIENT, { ...dinner, note: 'All of it' }, result.current.logs[2].updated_at); });
    await waitFor(() => expect(marks()[2]).toEqual(['Dinner', undefined]));
  });

  it('says when the server refused one, and a shown meal can be sent again as it was', async () => {
    const { result } = await ready();
    mockServer.trouble = ({ method }) => (method === 'insert' ? { code: '23514', status: 400 } : null);
    await act(async () => { await saveMeal(CLIENT, meal({ id: mealId(9), meal_type: 'Dinner' })); });
    await waitFor(() => expect(result.current.logs[2]?.delivery).toBe('blocked'));
    online();
    await act(async () => { await saveMeal(CLIENT, inputOf(result.current.logs[2])); });
    await waitFor(() => expect(result.current.logs[2]).toEqual({ ...mealLog({ id: mealId(9), meal_type: 'Dinner', created_at: at('18:00'), updated_at: at('18:00') }), delivery: 'synced' }));
  });

  it('says when one stays because its photo is gone, and it can be sent once there is something to send', async () => {
    const { result } = await ready();
    const photo = photoPath('dinner_1.webp');
    await act(async () => { await saveMeal(CLIENT, meal({ id: mealId(9), meal_type: 'Dinner', status: 'other', photo })); });
    await waitFor(() => expect(result.current.logs[2]).toMatchObject({ delivery: 'blocked', photo, photoGone: true }));
    await act(async () => { await saveMeal(CLIENT, { ...inputOf(result.current.logs[2]), items: [food()] }); });
    await waitFor(() => expect(result.current.logs[2]).toMatchObject({ delivery: 'synced', photo: null, calories: 195 }));
    expect(result.current.logs[2].photoGone).toBeUndefined();
    expect(inputOf({ ...result.current.logs[2], photoGone: true })).not.toHaveProperty('photoGone');
  });

  it('a meal that is taken back is gone at once, and stays gone when that was sent', async () => {
    mockServer.replies = [];
    const { result } = await ready();
    offline();
    await act(async () => { await removeMeal(CLIENT, inputOf(result.current.logs[0])); });
    await waitFor(() => expect(result.current.logs.map((log) => log.id)).toEqual([mealId(2)]));
    let gone = false;   // and after that the meals can't be read again just then
    mockServer.trouble = ({ method }) => { gone ||= method === 'delete'; return gone && method !== 'delete' ? 'no signal' : null; };
    await act(async () => { await flushMealOutbox(CLIENT); });
    await failedAgain();
    expect(result.current.logs.map((log) => log.id)).toEqual([mealId(2)]);
    expect(mockServer.logs).toEqual([LUNCH]);
  });

  it('a meal that was never sent and is taken back is gone too', async () => {
    const { result } = await ready();
    offline();
    await act(async () => { await saveMeal(CLIENT, meal({ id: mealId(9), meal_type: 'Dinner' })); });
    await waitFor(() => expect(result.current.logs).toHaveLength(3));
    await act(async () => { await removeMeal(CLIENT, meal({ id: mealId(9), meal_type: 'Dinner' })); });
    await waitFor(() => expect(result.current.logs).toHaveLength(2));
  });

  it('a meal the coach has answered meanwhile shows again, with the answer', async () => {
    mockServer.replies = [];
    const { result } = await ready();
    offline();
    await act(async () => { await removeMeal(CLIENT, inputOf(result.current.logs[0])); });
    await waitFor(() => expect(result.current.logs).toHaveLength(1));
    mockServer.replies = [reply()];
    online();
    await act(async () => { await flushMealOutbox(CLIENT); });
    await waitFor(() => expect(result.current.logs[0]).toEqual({ ...mealLog(), delivery: 'synced' }));
    await waitFor(() => expect(result.current.answers.get(mealId(1))).toEqual({ liked: false, body: 'Good start.' }));
  });

  it('a meal shows again when the server won’t take it back', async () => {
    const { result } = await ready();
    mockServer.trouble = ({ method }) => (method === 'delete' ? { code: '42501', status: 403 } : null);
    await act(async () => { await expect(removeMeal(CLIENT, inputOf(result.current.logs[0]))).resolves.toMatchObject({ status: 'blocked' }); });
    await settled();
    expect(client.getQueryData(['meals', CLIENT, 'waiting'])).toEqual([expect.objectContaining({ back: true, failure: expect.objectContaining({ retryable: false }) })]);
    expect(result.current.logs[0]).toEqual({ ...mealLog(), delivery: 'synced' });
  });
});

describe('after a delivery', () => {
  it('a sent meal stays logged, also when the meals can’t be read again just then', async () => {
    const { result } = await ready();
    mockServer.trouble = ({ method }) => (method === 'select' ? 'no signal' : null);
    await act(async () => { await saveMeal(CLIENT, meal({ id: mealId(9), meal_type: 'Dinner' })); });
    await failedAgain();
    await waitFor(() => expect(result.current.logs[2]).toMatchObject({ id: mealId(9), meal_type: 'Dinner', delivery: 'synced' }));
    const day = mealsOfDay(TODAY, dayPlan(), result.current.logs, result.current.answers, TODAY);
    expect(day.filter((each) => each.log).map((each) => each.meal)).toEqual(['Breakfast', 'Lunch', 'Dinner']);
  });

  it('a sent change is put on the meal that is there', async () => {
    const { result } = await ready();
    mockServer.trouble = ({ method, table }) => (method === 'select' && table === 'meal_replies' ? 'no signal' : null);
    await act(async () => { await saveMeal(CLIENT, otherMeal({ id: mealId(9) }), at('08:00')); });
    await waitFor(() => expect(result.current.logs[0]).toEqual({ ...mealLog({ ...otherMeal(), updated_at: at('18:00') }), delivery: 'synced' }));
    expect(result.current.logs).toHaveLength(2);
  });

  it('reads the meals again and nothing else: a meal never starts a program', () => {
    const invalidate = jest.spyOn(client, 'invalidateQueries').mockResolvedValue(undefined);
    afterMealDelivery(client, { status: 'synced', userId: CLIENT, meal: meal(), log: mealLog() });
    expect(invalidate.mock.calls.map(([filter]) => filter?.queryKey)).toEqual([['meals', CLIENT]]);
  });

  it.each(['queued', 'blocked'] as const)('when it was %s, only what waits is read again', (status) => {
    const invalidate = jest.spyOn(client, 'invalidateQueries').mockResolvedValue(undefined);
    afterMealDelivery(client, { status, userId: CLIENT, meal: meal() });
    expect(invalidate.mock.calls.map(([filter]) => filter?.queryKey)).toEqual([['meals', CLIENT, 'waiting']]);
  });

  it('doesn’t call one meal "all meals" when they were never read', () => {
    afterMealDelivery(client, { status: 'synced', userId: CLIENT, meal: meal(), log: mealLog() });
    expect(client.getQueryData(['meals', CLIENT, 'logs'])).toBeUndefined();
  });

  describe('when the meals were never read', () => {
    const DINNER = meal({ id: mealId(9), meal_type: 'Dinner' });
    /** The list can't be read. One meal can: a change looks at it first. */
    const unread = () => { mockServer.trouble = ({ table, from }) => (table === 'meal_logs' && 'date' in from ? 'no signal' : null); };
    const failed = async () => { unread(); const hook = await open(); await waitFor(() => expect(hook.result.current.state).toBe('error')); return hook; };

    it('a sent one is there all the same, with its changes, until it is taken back; the state stays "error"', async () => {
      const { result } = await failed();
      await act(async () => { await saveMeal(CLIENT, DINNER); });
      await settled();
      expect(result.current).toMatchObject({ state: 'error', logs: [{ id: mealId(9), meal_type: 'Dinner', delivery: 'synced' }] });
      await act(async () => { await saveMeal(CLIENT, { ...inputOf(result.current.logs[0]), note: 'All of it' }, result.current.logs[0].updated_at); });
      await settled();
      expect(result.current).toMatchObject({ state: 'error', logs: [{ id: mealId(9), note: 'All of it', delivery: 'synced' }] });
      expect(result.current.logs).toHaveLength(1);
      await act(async () => { await removeMeal(CLIENT, inputOf(result.current.logs[0])); });
      await settled();
      expect(result.current).toMatchObject({ state: 'error', logs: [] });
    });

    it('once they are read, what was read counts', async () => {
      const { result } = await failed();
      await act(async () => { await saveMeal(CLIENT, DINNER); });
      await settled();
      mockServer.logs = mockServer.logs.map((log) => (log.id === mealId(9) ? { ...log, note: 'From another phone' } : log));
      online();
      await act(async () => { result.current.refresh(); });
      await waitFor(() => expect(result.current.state).toBe('ready'));
      expect(result.current.logs.map(({ id, note }) => [id, note])).toEqual([[mealId(1), null], [mealId(2), null], [mealId(9), 'From another phone']]);
    });

    it('while a failed read is tried again it is still "error", and says that it is being tried', async () => {
      const { result } = await failed();
      expect(result.current.isTrying).toBe(false);
      let answer!: () => void;
      mockServer.trouble = ({ table }) => (table === 'meal_logs' ? new Promise((resolve) => { answer = () => resolve(null); }) : null);
      await act(async () => { result.current.refresh(); });
      await waitFor(() => expect(result.current.isTrying).toBe(true));
      expect(result.current.state).toBe('error');
      await act(async () => { answer(); });
      await waitFor(() => expect(result.current).toMatchObject({ state: 'ready', isTrying: false }));
    });

    it('a read that began before the meal was sent doesn’t take it away', async () => {
      const { result } = await failed();
      let answer!: () => void;
      // The database answered before the meal came, and that answer is slow.
      mockServer.trouble = ({ table, method }) => (table === 'meal_logs' && method === 'select' ? new Promise((resolve) => {
        const [then, before] = [mockServer.logs, [...mockServer.logs]];
        answer = () => { mockServer.logs = before; resolve(null); setTimeout(() => { mockServer.logs = then; }, 0); };
      }) : null);
      await act(async () => { result.current.refresh(); });
      await waitFor(() => expect(answer).toBeDefined());
      const late = answer;
      online();
      await act(async () => { await saveMeal(CLIENT, DINNER); });
      await act(async () => { late(); });
      await settled();
      await waitFor(() => expect(result.current.state).toBe('ready'));
      expect(result.current.logs.map((log) => log.meal_type)).toEqual(['Breakfast', 'Lunch', 'Dinner']);
    });
  });
});

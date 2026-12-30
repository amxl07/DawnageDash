import { notifyManager, onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook } from '@testing-library/react-native';
import { act as reactAct, type ReactNode } from 'react';

import { shouldDehydratePackQuery } from '@/lib/gym-pack';
import { searchChoices } from './food-choices';
import { foodStore } from './food-store';
import { foodId, foodRow, foodRows, foodServer } from './foodFixture';
import { useFoodList } from './useFoodList';

jest.mock('@/lib/app-version', () => ({ clientInfo: 'x' }));
jest.mock('@react-native-community/netinfo', () => ({}));
const mockServer = foodServer();
jest.mock('@/lib/supabase', () => ({ supabase: { from: (table: string) => mockServer.from(table) } }));

/** How many foods were made ready at once, and in which turn of the page's work. */
let mockSlices: { count: number; turn: number }[] = [];
let mockTurn = 0;
jest.mock('../../../../shared/nutrition/search', () => {
  const search = jest.requireActual<typeof import('../../../../shared/nutrition/search')>('../../../../shared/nutrition/search');
  return { ...search, prepareFoods: (...[foods, from, count]: Parameters<typeof search.prepareFoods>) => {
    mockSlices.push({ count: Math.min(count, foods.length - from), turn: mockTurn });
    search.prepareFoods(foods, from, count);
  } };
});

const DAY = 24 * 60 * 60 * 1000;
let client: QueryClient;
// Without an end to `gcTime`: signing out in the middle would leave a timer of five minutes behind.
const newClient = () => new QueryClient({ defaultOptions: { queries: { networkMode: 'always', gcTime: Infinity } } });
/** All that a screen was ever told, in a test that looks at it. */
let told: { state: string; foods: { name: string }[] }[] = [];
const start = (wanted = true) => renderHook((props: { wanted: boolean }) => { const list = useFoodList(props.wanted); told.push(list); return list; }, {
  initialProps: { wanted }, wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
});
const moment = () => act(async () => { await new Promise((resolve) => { setTimeout(resolve, 1); }); });
/** Until nothing is read or made ready any more. */
async function quiet() {
  for (let calm = 0; calm < 2; calm = client.isFetching() ? 0 : calm + 1) await moment();
}
async function open(wanted = true) {
  const hook = await start(wanted);
  await quiet();
  return hook;
}
/** The app is closed, and opened again: only what is on the phone is left. */
async function closeApp() {
  await cleanup();
  client.clear();
  client = newClient();
  Object.assign(mockServer, { pages: [] });
}
const online = async (value: boolean) => { await act(async () => { onlineManager.setOnline(value); }); await quiet(); };
const daysLater = (days: number) => { const now = Date.now(); jest.spyOn(Date, 'now').mockReturnValue(now + days * DAY); };
const kept = () => foodStore.read();
const asked = () => mockServer.pages.map(({ after }) => after);
/** A promise that the test lets go of. */
function hold() {
  let letGo!: (fails: boolean) => void;
  const held = new Promise<boolean>((resolve) => { letGo = resolve; });
  return { held, letGo: async (fails = false) => { letGo(fails); await quiet(); } };
}
/** Long enough for a list that nobody waits for any more. */
const later = async () => { for (let i = 0; i < 80; i++) await moment(); };
const inMemory = () => client.getQueryCache().getAll().filter((query) => query.state.data !== undefined).map(({ queryKey }) => queryKey);
/** As the app does it: the screens go, and what is in the memory. */
const signOut = async () => { mockServer.signedIn = false; await cleanup(); client.clear(); };
const names = (foods: { name: string }[]) => foods.map(({ name }) => name);

// An answer may arrive between two steps of a test; React wants to hear of it in `act`.
beforeAll(() => notifyManager.setNotifyFunction((tell) => { reactAct(() => { tell(); }); }));
afterAll(() => notifyManager.setNotifyFunction((tell) => { tell(); }));
beforeEach(async () => {
  await foodStore.remove();
  Object.assign(mockServer, { foods: foodRows(120), pages: [], signedIn: true, trouble: () => false });
  onlineManager.setOnline(true);
  client = newClient();
  mockSlices = [];
  told = [];
});
afterEach(async () => { await cleanup(); client.clear(); jest.restoreAllMocks(); });

describe('reading it', () => {
  it('five pages: every verified, shared food that isn’t hidden, each once; then it is ready, and kept', async () => {
    mockServer.foods = [...foodRows(4200), foodRow(5001, { verified: false }), foodRow(5002, { hidden: true }), foodRow(5003, { coach_id: foodId(1) })].reverse();
    const { result } = await open();
    expect(asked()).toEqual([0, 1000, 2000, 3000, 4000]);
    expect(result.current.state).toBe('ready');
    expect(names(result.current.foods)).toEqual(foodRows(4200).map(({ name }) => name));
    expect(result.current.foods[0]).toMatchObject({ id: foodId(1), serving_unit: 'g', calories: 101, verified: true, aliases: ['other 1'], portions: [{ label: 'cup', plural: 'cups', base_amount: 150 }] });
    expect(mockServer.pages[0].columns.sort()).toEqual(['aliases', 'calories', 'carbs', 'diet_tag', 'fats', 'id', 'name', 'portions', 'protein', 'serving_size', 'serving_unit']);

    const { foods } = result.current;
    await closeApp();
    await online(false);
    const again = await open();
    expect(again.result.current).toMatchObject({ state: 'ready', foods });
    expect(asked()).toEqual([]);
  });

  it('the third page fails and nothing is kept; “Try again” reads all of it', async () => {
    mockServer.foods = foodRows(4200);
    mockServer.trouble = ({ after }) => after === 2000;
    const { result } = await open();
    expect(result.current).toMatchObject({ state: 'missing', foods: [] });
    expect(asked()).toEqual([0, 1000, 2000]);
    await expect(kept()).resolves.toBeNull();

    mockServer.trouble = () => false;
    await act(async () => result.current.retry());
    await quiet();
    expect(result.current.state).toBe('ready');
    expect(result.current.foods).toHaveLength(4200);
  });

  it('signing out while it loads: the empty answers that follow don’t make a list', async () => {
    mockServer.foods = foodRows(2000);
    const { held, letGo } = hold();
    mockServer.trouble = ({ after }) => (after === 1000 ? held : false);
    await start();
    await moment();
    await signOut();
    await letGo();
    await later();
    expect(asked()).toEqual([0, 1000]);
    await expect(kept()).resolves.toBeNull();
    expect(inMemory()).toEqual([]);
  });

  it('signing out while it is made ready: it is whole, so the phone keeps it, and the memory stays empty', async () => {
    mockServer.foods = foodRows(1000);
    await start();
    while (!inMemory().length) await moment();
    await expect(kept()).resolves.toBeNull();
    await signOut();
    await later();
    await expect(kept()).resolves.toContain('Food 1000');
    expect(inMemory()).toEqual([]);
  });

  it('somebody who signs in while the reading from before still goes on: it can’t change their list', async () => {
    mockServer.foods = foodRows(1000);
    const { held, letGo } = hold();
    mockServer.trouble = () => (mockServer.pages.length === 1 ? held : false);
    await start();
    await moment();
    await signOut();
    mockServer.signedIn = true;
    await open();
    told = [];
    await letGo();
    await later();
    expect(told.map(({ state, foods }) => [state, foods.length])).toEqual([]);
    expect((await open()).result.current).toMatchObject({ state: 'ready', foods: { length: 1000 } });
  });

  it.each<[string, number, number]>([['left out', 5, 1600], ['there twice', 1400, 501]])('a food is hidden and another one added between two pages: none is %s', async (_what, hidden, added) => {
    const before = foodRows(1500).filter(({ id }) => id !== foodId(501));
    mockServer.foods = before;
    mockServer.trouble = ({ after }) => {
      if (after) mockServer.foods = [...before.map((row) => (row.id === foodId(hidden) ? { ...row, hidden: true } : row)), foodRow(added)];
      return false;
    };
    const { result } = await open();
    const ids = result.current.foods.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(before.map(({ id }) => id).filter((id) => id !== foodId(hidden) && !ids.includes(id as string))).toEqual([]);
  });

  it('a server that has no foods for this client has no list', async () => {
    mockServer.foods = [];
    const { result } = await open();
    expect(result.current.state).toBe('missing');
    await expect(kept()).resolves.toBeNull();
  });

  it('isn’t asked for until it is wanted', async () => {
    const { result, rerender } = await open(false);
    expect(result.current).toMatchObject({ state: 'loading', foods: [] });
    expect(asked()).toEqual([]);
    await rerender({ wanted: true });
    await quiet();
    expect(result.current.state).toBe('ready');
  });

  it('two screens that ask at once share one list', async () => {
    const first = await start();
    const second = await start();
    await quiet();
    expect(asked()).toEqual([0]);
    expect(first.result.current.state).toBe('ready');
    expect(second.result.current.foods).toBe(first.result.current.foods);

    // A later one, as the search sheet over Nutrition, has it at once, and takes nothing away from the others.
    told = [];
    await open();
    expect(told.every(({ state, foods }) => state === 'ready' && foods === first.result.current.foods)).toBe(true);
    expect(asked()).toEqual([0]);
  });

  it('a screen that is closed in the middle: the reading goes on, and the next screen has it', async () => {
    const { held, letGo } = hold();
    mockServer.trouble = () => held;
    const { unmount } = await start();
    await moment();
    await unmount();
    await letGo();
    await expect(kept()).resolves.not.toBeNull();
    const { result } = await open();
    expect(result.current.state).toBe('ready');
    expect(asked()).toEqual([0]);
  });

  it('never goes into the gym-ready pack', async () => {
    await open();
    expect(client.getQueryCache().getAll()).toHaveLength(1);
    expect(client.getQueryCache().getAll().filter(shouldDehydratePackQuery)).toEqual([]);
  });
});

describe('an answer that never comes', () => {
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { jest.useRealTimers(); });
  const pass = (seconds: number) => act(async () => { await jest.advanceTimersByTimeAsync(seconds * 1000); });
  /** The request isn't refused, and stopping it doesn't end it either: the app may still wait for its sign-in to be renewed. */
  const never = () => new Promise<boolean>(() => undefined);

  it('there is no list after 30 seconds, the request is stopped, and “Try again” reads it', async () => {
    mockServer.foods = foodRows(1500);
    mockServer.trouble = ({ after }) => (after === 1000 ? never() : false);
    const { result } = await start();
    await pass(29);
    expect(result.current.state).toBe('loading');
    await pass(2);
    expect(result.current).toMatchObject({ state: 'missing', foods: [] });
    expect(mockServer.pages.map(({ signal }) => signal?.aborted)).toEqual([false, true]);
    await expect(kept()).resolves.toBeNull();

    mockServer.trouble = () => false;
    await act(async () => result.current.retry());
    await pass(2);
    expect(result.current).toMatchObject({ state: 'ready', foods: { length: 1500 } });
    expect(jest.getTimerCount()).toBe(0);
  });

  it('the connection comes back, or another screen opens: it is read again', async () => {
    mockServer.trouble = never;
    const { result } = await start();
    await pass(31);
    expect(result.current.state).toBe('missing');
    await start();
    await pass(1);
    expect(result.current.state).toBe('loading');
    await pass(31);
    expect(result.current.state).toBe('missing');
    mockServer.trouble = () => false;
    await act(async () => { onlineManager.setOnline(false); onlineManager.setOnline(true); });
    await pass(1);
    expect(result.current.state).toBe('ready');
    expect(asked()).toEqual([0, 0, 0]);
  });

  it('a slow connection has 30 seconds for each page, not for all of them', async () => {
    mockServer.foods = foodRows(4200);
    mockServer.trouble = () => new Promise((resolve) => { setTimeout(resolve, 20_000, false); });
    const { result } = await start();
    await pass(99);
    expect(result.current.state).toBe('loading');
    await pass(3);
    expect(result.current).toMatchObject({ state: 'ready', foods: { length: 4200 } });
  });

  it('an old list stays in use, and the next screen has it read again', async () => {
    await start();
    await pass(1);
    jest.setSystemTime(Date.now() + 8 * DAY);
    mockServer.trouble = never;
    const { result } = await start();
    await pass(31);
    expect(result.current).toMatchObject({ state: 'ready', foods: { length: 120 } });
    mockServer.foods = foodRows(121);
    mockServer.trouble = () => false;
    await start();
    await pass(1);
    expect(result.current.foods).toHaveLength(121);
  });

  it('signing out meanwhile leaves nothing behind', async () => {
    mockServer.trouble = never;
    await start();
    await pass(1);
    await signOut();
    await pass(31);
    expect(jest.getTimerCount()).toBe(0);
    await expect(kept()).resolves.toBeNull();
    expect(inMemory()).toEqual([]);
  });
});

describe('without a connection', () => {
  beforeEach(() => onlineManager.setOnline(false));

  it('nothing on the phone: it says so without asking the server, and reads it when the connection is back', async () => {
    const { result } = await open();
    expect(result.current).toMatchObject({ state: 'missing', foods: [] });
    expect(asked()).toEqual([]);
    await online(true);
    expect(result.current.state).toBe('ready');
  });
});

describe('the list on the phone', () => {
  /** The client had the list at some time, and the app was closed since. */
  beforeEach(async () => { await open(); await closeApp(); });
  const newer = () => { mockServer.foods = [...foodRows(120), foodRow(121, { name: 'New food' })]; };

  it('isn’t read again for 7 days', async () => {
    daysLater(6.99);
    const { result } = await open();
    expect(result.current.state).toBe('ready');
    expect(asked()).toEqual([]);
  });

  it('8 days old with a connection: it stays in use until there is a new one', async () => {
    newer();
    daysLater(8);
    const { held, letGo } = hold();
    mockServer.trouble = () => held;
    const { result } = await start();
    for (let i = 0; i < 20; i++) await moment();
    expect(result.current.state).toBe('ready');
    expect(result.current.foods).toHaveLength(120);
    await act(async () => result.current.retry());
    expect(asked()).toEqual([0]);   // it is on its way already
    told = [];
    await letGo();
    expect(told.every(({ state, foods }) => state === 'ready' && foods.length >= 120)).toBe(true);
    expect(names(result.current.foods)).toContain('New food');
    await expect(kept()).resolves.toContain('New food');
  });

  it('8 days old in an app that was never closed: the next screen has it read again', async () => {
    const { result } = await open();
    newer();
    daysLater(8);
    await open();
    expect(asked()).toEqual([0]);
    expect(result.current.foods).toHaveLength(121);
  });

  it('8 days old without a connection: it stays in use, and is read again when the connection is back', async () => {
    newer();
    daysLater(8);
    onlineManager.setOnline(false);
    const { result } = await open();
    expect(result.current.state).toBe('ready');
    expect(result.current.foods).toHaveLength(120);
    expect(asked()).toEqual([]);
    await online(true);
    expect(result.current.foods).toHaveLength(121);
  });

  it('8 days old, and a new one can’t be read: it stays in use and on the phone, and the next screen tries again', async () => {
    const before = await kept();
    daysLater(8);
    mockServer.trouble = () => true;
    const { result, unmount } = await open();
    expect(result.current.state).toBe('ready');
    await expect(kept()).resolves.toBe(before);
    await unmount();
    newer();
    mockServer.trouble = () => false;
    const next = await open();
    expect(next.result.current.foods).toHaveLength(121);
  });

  it('a list that can’t be read for a moment isn’t thrown away: the next try has it', async () => {
    const before = await kept();
    onlineManager.setOnline(false);
    jest.spyOn(foodStore, 'read').mockRejectedValueOnce(new Error('The file is busy'));
    const { result } = await open();
    expect(result.current.state).toBe('missing');
    await act(async () => result.current.retry());
    await quiet();
    expect(result.current).toMatchObject({ state: 'ready', foods: { length: 120 } });
    await expect(kept()).resolves.toBe(before);
  });

  it('a file that is broken in the middle, and no new list: “Try again” shows that it loads', async () => {
    await foodStore.write((await kept())!.replace('"Food 77"', '"Food 77 '));
    mockServer.trouble = () => true;
    const { result } = await open();
    expect(result.current).toMatchObject({ state: 'missing', foods: [] });
    const { held, letGo } = hold();
    mockServer.trouble = () => held;
    await act(async () => result.current.retry());
    await moment();   // a screen hears of it a moment later
    expect(result.current.state).toBe('loading');
    await letGo(true);
    expect(result.current.state).toBe('missing');
  });

  it('a clock that was set back: a list from the future is read again', async () => {
    newer();
    daysLater(-1);
    const { result } = await open();
    expect(result.current.foods).toHaveLength(121);
  });

  const damaged: [string, (text: string) => string][] = [
    ['one that was written only in part', (text) => text.slice(0, text.length / 2)],
    ['one without its last foods', (text) => text.slice(0, text.lastIndexOf('\n'))],
    ['an empty one', () => ''],
    ['something else', () => '{"clientState":{}}\n[]'],
    ['one with a broken food in the middle', (text) => text.replace('"Food 77"', '"Food 77 ')],
    ['one of another version of the app, with other columns', (text) => text.replace('serving_unit', 'serving_kind')],
  ];
  it.each(damaged)('a broken file is thrown away and read again: %s', async (_what, damage) => {
    await foodStore.write(damage((await kept())!));
    const { result } = await open();
    expect(asked()).toEqual([0]);
    expect(result.current.state).toBe('ready');
    expect(result.current.foods).toHaveLength(120);

    await closeApp();
    const again = await open();
    expect(again.result.current.foods).toHaveLength(120);
    expect(asked()).toEqual([]);
  });

  it.each(damaged)('a broken file without a connection is no list: %s', async (_what, damage) => {
    await foodStore.write(damage((await kept())!));
    onlineManager.setOnline(false);
    const { result } = await open();
    expect(result.current).toMatchObject({ state: 'missing', foods: [] });
    await expect(kept()).resolves.toBeNull();
  });
});

it('no room on the phone, or a browser window that keeps nothing: the list is there while the app is open', async () => {
  const refuses = async () => { throw new Error('No space left on device'); };
  jest.spyOn(foodStore, 'read').mockImplementation(refuses);
  jest.spyOn(foodStore, 'write').mockImplementation(refuses);
  const { result, unmount } = await open();
  expect(result.current.state).toBe('ready');
  await unmount();
  const next = await open();
  expect(next.result.current.state).toBe('ready');
  expect(asked()).toEqual([0]);
});

describe('in slices', () => {
  /** The search sheet, as it looks for a food in what is there each time it is shown something. */
  let seen: { state: string; foods: number; ready: number; found: number }[] = [];
  const Sheet = () => {
    const { state, foods } = useFoodList(true);
    seen.push({ state, foods: foods.length, ready: mockSlices.reduce((sum, { count }) => sum + count, 0), found: searchChoices('food', foods, []).length });
    return state;
  };
  let stop: (() => void) | undefined;
  beforeEach(() => {
    seen = [];
    let next: ReturnType<typeof setImmediate>;
    const turn = () => { mockTurn += 1; next = setImmediate(turn); };
    turn();
    stop = () => clearImmediate(next);
    mockServer.foods = foodRows(1230);
  });
  afterEach(() => stop?.());

  const sheet = async () => {
    await renderHook(Sheet, { wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
    await quiet();
  };
  const check = () => {
    expect(mockSlices.reduce((sum, { count }) => sum + count, 0)).toBe(1230);
    expect(Math.max(...mockSlices.map(({ count }) => count))).toBe(50);
    // Each in a turn of its own, so that the page can do something else in between.
    expect(new Set(mockSlices.map(({ turn }) => turn)).size).toBe(mockSlices.length);

    const middle = seen.filter(({ state, foods }) => state === 'loading' && foods > 0);
    expect(middle[0]).toMatchObject({ foods: 50, ready: 50, found: 20 });
    // A search never does the work itself that wasn't done yet.
    expect(middle.every(({ foods, ready }) => foods <= ready)).toBe(true);
    // A search starts over each time there is more, so that isn't for every slice.
    expect(middle.map(({ foods }) => foods)).toEqual([50, 100, 200, 400, 800]);
    expect(seen.at(-1)).toMatchObject({ state: 'ready', foods: 1230 });
  };

  it('a list from the server: no slice above 50, and a search in the middle finds what is ready', async () => { await sheet(); check(); });

  it('a list from the phone too', async () => {
    await sheet();
    await closeApp();
    Object.assign(mockServer, { foods: [] });
    [seen, mockSlices] = [[], []];
    await sheet();
    check();
  });
});

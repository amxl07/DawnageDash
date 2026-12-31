/* eslint-disable @typescript-eslint/no-require-imports */
import { at, CLIENT, food, meal, mealId, mealLog, mealServer, otherMeal, plannedMeal, reply, typedFood } from './mealFixture';
import type { MealInput } from './persistMeal';
import { photoServer } from './photoFixture';

const mockStore = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async (key: string) => mockStore.get(key) ?? null,
  setItem: async (key: string, value: string) => { mockStore.set(key, value); },
}));
const mockServer = mealServer();
const mockPhotos = photoServer();
const mockRefresh = jest.fn<Promise<{ error: unknown }>, []>();
jest.mock('@/lib/supabase', () => ({ supabase: { from: (table: string) => mockServer.from(table), storage: { from: (bucket: string) => mockPhotos.storage.from(bucket) }, auth: { refreshSession: () => mockRefresh() } } }));

/** The app closed and opened again: only the phone's storage is left. */
const opened = () => { jest.resetModules(); return require('./mealOutbox') as typeof import('./mealOutbox'); };
const OFFLINE = { status: 'offline', value: null };
const offline = () => { mockServer.trouble = () => 'no signal'; };
const online = () => { mockServer.trouble = () => null; };
/** The next request ends like this, the ones after it as usual. */
const once = (trouble: 'answer lost' | { code: string; status: number }) => { mockServer.trouble = () => { online(); return trouble; }; };
/** The next request of this kind is under way until `arrive`, and ends like this. */
function underway(method: 'insert' | 'update' | 'delete', how: 'answer lost' | null = null) {
  let arrive!: () => void;
  let left!: () => void;
  const held = new Promise<typeof how>((resolve) => { arrive = () => resolve(how); });
  const sending = new Promise<void>((resolve) => { left = resolve; });
  mockServer.trouble = (call) => { if (call.method !== method) return null; online(); left(); return held; };
  return { arrive, sending };
}
/** The app is closed while its next request is under way: that never gets anywhere, and nothing comes after it. */
const closing = () => { mockServer.trouble = () => new Promise<null>(() => undefined); };
const until = async (done: () => boolean | Promise<boolean>) => { while (!await done()) await new Promise((resolve) => { setImmediate(resolve); }); };
const delivered = (outbox: ReturnType<typeof opened>) => until(async () => (await outbox.readMealOutbox(CLIENT)).length === 0);
const clockSays = (time: string) => clock.mockReturnValue(Date.parse(at(time)));
const sent = () => mockServer.calls.filter((call) => call.method !== 'select').map((call) => call.method);
let clock: jest.SpyInstance<number, []>;

beforeEach(() => {
  mockStore.clear();
  mockRefresh.mockReset().mockResolvedValue({ error: null });
  Object.assign(mockServer, { logs: [], replies: [], calls: [], now: at('08:00') });
  online();
  clock = jest.spyOn(Date, 'now').mockReturnValue(Date.parse(at('08:00')));
});
afterEach(() => { clock.mockRestore(); });

it('offline, closed, opened again: the meal is still there, and is sent once', async () => {
  offline();
  await expect(opened().saveMeal(CLIENT, otherMeal())).resolves.toEqual(OFFLINE);

  const later = opened();
  await expect(later.readMealOutbox(CLIENT)).resolves.toEqual([expect.objectContaining({ userId: CLIENT, meal: otherMeal(), saidAt: Date.parse(at('08:00')), failure: expect.objectContaining({ retryable: true }) })]);
  online();
  await expect(later.flushMealOutbox(CLIENT)).resolves.toBe(1);
  expect(mockServer.logs).toEqual([mealLog(otherMeal())]);
  await expect(later.readMealOutbox(CLIENT)).resolves.toEqual([]);
  await expect(later.flushMealOutbox(CLIENT)).resolves.toBe(0);
  expect(sent()).toEqual(['insert', 'insert']);
});

it('is on the phone before anything is sent', async () => {
  let kept: string | undefined;
  mockServer.trouble = () => { kept ??= mockStore.get('meal-outbox'); return null; };
  await expect(opened().saveMeal(CLIENT, meal())).resolves.toEqual({ status: 'synced', value: mealLog() });
  expect(JSON.parse(kept!)).toEqual([expect.objectContaining({ meal: meal() })]);
});

describe('keepMeal', () => {
  it('is done once the meal is on the phone, however long the sending takes', async () => {
    const outbox = opened();
    const { arrive, sending } = underway('insert');
    await outbox.keepMeal(CLIENT, otherMeal());
    await expect(outbox.readMealOutbox(CLIENT)).resolves.toEqual([expect.objectContaining({ meal: otherMeal() })]);
    expect(mockServer.logs).toEqual([]);
    await sending;
    arrive();
    await delivered(outbox);
    expect(mockServer.logs).toEqual([mealLog(otherMeal())]);
  });

  it('a change knows what the client had seen', async () => {
    const outbox = opened();
    mockServer.logs = [mealLog({ updated_at: at('09:00') })];   // later than this phone's clock says
    await outbox.keepMeal(CLIENT, otherMeal(), at('09:00'));
    await delivered(outbox);
    expect(mockServer.logs).toMatchObject([{ status: 'other' }]);
  });

  it('fails when the phone can’t keep it', async () => {
    const outbox = opened();
    mockStore.set('meal-outbox', 'not a list');
    await expect(outbox.keepMeal(CLIENT, otherMeal())).rejects.toThrow();
  });
});

describe('what each answer stores, whatever the screen had before', () => {
  const eaten = otherMeal({ photo: `${CLIENT}/2026-12-29/breakfast_1.webp`, note: 'Lovely' });
  beforeEach(() => { mockPhotos.photos.set(eaten.photo!, { type: 'image/webp', bytes: 100 }); });

  it('"Ate as planned": the plan’s numbers, one that the log can’t hold as unknown, and no foods', async () => {
    const outbox = opened();
    await outbox.saveMeal(CLIENT, { ...eaten, status: 'as_planned' });
    expect(mockServer.logs[0]).toMatchObject({ ...meal(), photo: eaten.photo, note: 'Lovely' });
    await outbox.saveMeal(CLIENT, { ...eaten, id: mealId(2), meal_type: 'Dinner', planned: plannedMeal({ protein: 2001 }), status: 'as_planned' });
    expect(mockServer.logs[1]).toMatchObject({ calories: 400, protein: null, carbs: 50, fats: 9, planned: { protein: 2001 } });
  });

  it('"Skipped": no foods, no numbers and no photo, but the note', async () => {
    await opened().saveMeal(CLIENT, { ...eaten, status: 'skipped' });
    expect(mockServer.logs[0]).toMatchObject({ status: 'skipped', planned: plannedMeal(), items: null, calories: null, protein: null, carbs: null, fats: null, photo: null, note: 'Lovely' });
  });

  it('"Something else": the sum of its foods, and nothing for only a photo', async () => {
    const outbox = opened();
    await outbox.saveMeal(CLIENT, { ...meal(), status: 'other', items: [food(), typedFood({ protein: null })] });
    expect(mockServer.logs[0]).toMatchObject({ calories: 515, protein: null, carbs: 54, fats: 18.5 });
    await outbox.saveMeal(CLIENT, { ...eaten, items: null });
    expect(mockServer.logs[0]).toMatchObject({ items: null, calories: null, protein: null, carbs: null, fats: null, photo: eaten.photo });
  });
});

it('a meal that is changed while it waits is one meal, and keeps its id and what was planned when it was logged', async () => {
  const outbox = opened();
  offline();
  await outbox.saveMeal(CLIENT, otherMeal());
  const newer = plannedMeal({ description: 'Eggs on toast', calories: 520 });
  await outbox.saveMeal(CLIENT, meal({ id: mealId(5), planned: newer, calories: 520, note: 'All of it' }));
  await outbox.saveMeal(CLIENT, meal({ id: mealId(6), meal_type: 'Dinner' }));
  expect((await outbox.readMealOutbox(CLIENT)).map((item) => item.meal)).toEqual([meal({ note: 'All of it' }), meal({ id: mealId(6), meal_type: 'Dinner' })]);
});

describe('taken back', () => {
  it('before it was sent: nothing is left of it, on the phone or the server', async () => {
    offline();
    const first = opened();
    await first.saveMeal(CLIENT, meal());
    await expect(first.removeMeal(CLIENT, meal())).resolves.toEqual(OFFLINE);
    const later = opened();
    await expect(later.readMealOutbox(CLIENT)).resolves.toEqual([expect.objectContaining({ meal: meal(), back: true })]);
    online();
    await expect(later.flushMealOutbox(CLIENT)).resolves.toBe(1);
    expect(mockServer.logs).toEqual([]);
    expect(mockServer.calls.filter((call) => call.method === 'insert')).toHaveLength(1);   // the first try, without a signal
    await expect(later.readMealOutbox(CLIENT)).resolves.toEqual([]);
  });

  it('before it was sent, as the phone thinks: it had arrived, and only the answer was lost', async () => {
    const outbox = opened();
    once('answer lost');
    await expect(outbox.saveMeal(CLIENT, meal())).resolves.toEqual(OFFLINE);
    expect(mockServer.logs).toHaveLength(1);
    await expect(outbox.removeMeal(CLIENT, meal())).resolves.toEqual({ status: 'synced', value: null });
    expect(mockServer.logs).toEqual([]);
  });

  it('after it was sent', async () => {
    const outbox = opened();
    await outbox.saveMeal(CLIENT, meal());
    await expect(outbox.removeMeal(CLIENT, meal())).resolves.toEqual({ status: 'synced', value: null });
    expect(mockServer.logs).toEqual([]);
    await expect(outbox.readMealOutbox(CLIENT)).resolves.toEqual([]);
  });

  it('when the coach has answered, it stays, and the phone gets the row back', async () => {
    const outbox = opened();
    await outbox.saveMeal(CLIENT, meal());
    mockServer.replies = [reply()];
    await expect(outbox.removeMeal(CLIENT, meal())).resolves.toEqual({ status: 'synced', value: mealLog() });
    expect(mockServer.logs).toEqual([mealLog()]);
    await expect(outbox.readMealOutbox(CLIENT)).resolves.toEqual([]);
  });

  it('and logged again before that was sent: what was said last counts', async () => {
    const outbox = opened();
    await outbox.saveMeal(CLIENT, meal());
    offline();
    await outbox.removeMeal(CLIENT, meal());
    await outbox.saveMeal(CLIENT, otherMeal({ id: mealId(5), note: 'Second thoughts' }));
    await expect(outbox.readMealOutbox(CLIENT)).resolves.toHaveLength(1);
    online();
    await outbox.flushMealOutbox(CLIENT);
    expect(mockServer.logs).toEqual([mealLog({ ...otherMeal(), note: 'Second thoughts' })]);
  });

  it('and logged again: it is a new meal, with the plan of now', async () => {
    const outbox = opened();
    const newer = plannedMeal({ description: 'Eggs on toast', calories: 520 });
    offline();
    await outbox.saveMeal(CLIENT, meal());
    await outbox.removeMeal(CLIENT, meal());
    await outbox.saveMeal(CLIENT, meal({ planned: newer }));
    online();
    await outbox.flushMealOutbox(CLIENT);
    expect(mockServer.logs).toEqual([mealLog({ planned: newer, calories: 520 })]);
  });

  it('and logged again after that had arrived without an answer: a meal with an id of its own, so that nobody takes it for the old one', async () => {
    const outbox = opened();
    await outbox.saveMeal(CLIENT, meal());
    mockServer.trouble = ({ method }) => (method === 'delete' ? 'answer lost' : null);
    await expect(outbox.removeMeal(CLIENT, meal())).resolves.toEqual(OFFLINE);
    await outbox.saveMeal(CLIENT, meal({ id: mealId(5) }));
    expect(mockServer.logs).toEqual([mealLog({ id: mealId(5) })]);
  });

  it('and logged again while that is being sent: the new meal follows it', async () => {
    const outbox = opened();
    await outbox.saveMeal(CLIENT, meal());
    let arrive!: () => void;
    const held = new Promise<null>((resolve) => { arrive = () => resolve(null); });
    mockServer.trouble = (call) => (call.method === 'delete' ? held : null);
    const back = outbox.removeMeal(CLIENT, meal());
    await expect(outbox.saveMeal(CLIENT, otherMeal())).resolves.toEqual(OFFLINE);
    const done = new Promise<void>((resolve) => { outbox.subscribeMealDelivery((event) => { if (event.status === 'synced' && event.log) resolve(); }); });
    arrive();
    await expect(back).resolves.toEqual({ status: 'synced', value: null });
    await done;
    expect(mockServer.logs).toEqual([mealLog(otherMeal())]);
    await expect(outbox.readMealOutbox(CLIENT)).resolves.toEqual([]);
  });
});

describe('changed again while an earlier change is being sent', () => {
  const second = meal({ status: 'skipped', note: 'Felt ill' });
  const skipped = expect.objectContaining({ id: mealId(1), status: 'skipped', note: 'Felt ill', items: null, calories: null });
  /** A saved meal; at 12:00 it is changed, and the change is on its way when this returns. */
  async function firstChange(how: 'answer lost' | null = null) {
    mockServer.logs = [mealLog()];
    const outbox = opened();
    const request = underway('update', how);
    clockSays('12:00');
    const saving = outbox.saveMeal(CLIENT, otherMeal(), at('08:00'));
    await request.sending;
    return { outbox, saving, lands: () => { mockServer.now = at('12:02'); request.arrive(); } };
  }

  it.each([['and is answered', null], ['and its answer is lost', 'answer lost']] as const)('the first lands later than the second was said, %s: the second counts', async (_name, how) => {
    const { outbox, saving, lands } = await firstChange(how);
    clockSays('12:01');
    await expect(outbox.saveMeal(CLIENT, second, at('08:00'))).resolves.toEqual(OFFLINE);
    lands();
    await saving;
    await delivered(outbox);
    expect(mockServer.logs).toEqual([skipped]);
  });

  it('so does a third one', async () => {
    const { outbox, saving, lands } = await firstChange();
    clockSays('12:01');
    await outbox.saveMeal(CLIENT, meal({ note: 'All of it' }), at('08:00'));
    await outbox.saveMeal(CLIENT, second);
    lands();
    await saving;
    await delivered(outbox);
    expect(mockServer.logs).toEqual([skipped]);
  });

  it.each([['was answered', null], ['got no answer', 'answer lost']] as const)('the app is closed after the first %s: the second counts all the same', async (_name, how) => {
    const { outbox, saving, lands } = await firstChange(how);
    clockSays('12:01');
    await outbox.saveMeal(CLIENT, second, at('08:00'));
    closing();
    lands();
    await saving;
    expect(mockServer.logs).toEqual([expect.objectContaining({ status: 'other', updated_at: at('12:02') })]);

    online();
    await expect(opened().flushMealOutbox(CLIENT)).resolves.toBe(1);
    expect(mockServer.logs).toEqual([skipped]);
  });

  it.each([['and is answered', null], ['and its answer is lost', 'answer lost']] as const)('the first lands later than the meal was taken back, %s: it is gone', async (_name, how) => {
    const { outbox, saving, lands } = await firstChange(how);
    clockSays('12:01');
    await outbox.removeMeal(CLIENT, otherMeal(), at('08:00'));
    lands();
    await saving;
    await delivered(outbox);
    expect(mockServer.logs).toEqual([]);
  });

  it('a newer change from another device still wins over the second', async () => {
    const { outbox, saving, lands } = await firstChange();
    clockSays('12:01');
    await outbox.saveMeal(CLIENT, second, at('08:00'));
    closing();
    lands();
    await saving;
    const elsewhere = mealLog({ ...otherMeal(), note: 'Lunch out', updated_at: at('12:03') });
    mockServer.logs = [elsewhere];
    online();
    await opened().flushMealOutbox(CLIENT);
    expect(mockServer.logs).toEqual([elsewhere]);
  });

  it('and so it does when it says what this phone once wanted to send, but couldn’t', async () => {
    mockServer.logs = [mealLog(otherMeal())];
    const outbox = opened();
    offline();
    clockSays('12:00');
    await outbox.saveMeal(CLIENT, meal(), at('08:00'));
    await outbox.saveMeal(CLIENT, second, at('08:00'));
    mockServer.logs = [mealLog({ updated_at: at('13:00') })];   // "Ate as planned", there
    online();
    await outbox.flushMealOutbox(CLIENT);
    expect(mockServer.logs).toEqual([mealLog({ updated_at: at('13:00') })]);
  });

  it('and later too, when it says what this phone had sent long before in vain', async () => {
    mockServer.logs = [mealLog()];
    const outbox = opened();
    const breaksOff = () => { mockServer.trouble = ({ method }) => (method === 'update' ? 'no signal' : null); };
    const elsewhere = (change: object, time: string) => { mockServer.logs = [mealLog({ ...change, updated_at: at(time) })]; online(); };
    breaksOff();
    clockSays('12:00');
    await outbox.saveMeal(CLIENT, otherMeal(), at('08:00'));
    elsewhere({ note: 'All of it' }, '12:30');
    await outbox.flushMealOutbox(CLIENT);
    offline();
    clockSays('12:40');
    await outbox.saveMeal(CLIENT, second, at('12:30'));
    elsewhere(otherMeal(), '13:00');
    await outbox.flushMealOutbox(CLIENT);
    expect(mockServer.logs).toEqual([mealLog({ ...otherMeal(), updated_at: at('13:00') })]);
  });

  it('a new meal that is taken back and logged again before its lost answer: the last one counts', async () => {
    const outbox = opened();
    const request = underway('insert', 'answer lost');
    clockSays('12:00');
    const saving = outbox.saveMeal(CLIENT, meal());
    await request.sending;
    clockSays('12:01');
    await outbox.removeMeal(CLIENT, meal());
    await outbox.saveMeal(CLIENT, { ...second, id: mealId(5) });
    mockServer.now = at('12:02');
    request.arrive();
    await saving;
    await delivered(outbox);
    expect(mockServer.logs).toEqual([skipped]);
  });

  it('a change from a sheet that was open while the first one landed counts too, with a clock that is a little slow', async () => {
    const { outbox, saving, lands } = await firstChange();
    lands();
    await saving;
    clockSays('12:01');
    await outbox.saveMeal(CLIENT, second, at('08:00'));
    expect(mockServer.logs).toEqual([skipped]);
  });
});

describe('taken back without a signal, and sent late', () => {
  const again = mealLog({ ...otherMeal(), id: mealId(7), note: 'Lunch out', created_at: at('12:30'), updated_at: at('12:30') });
  async function takenBackAt(time: string, trouble: () => void = offline) {
    mockServer.logs = [mealLog()];
    const outbox = opened();
    clockSays(time);
    trouble();
    await expect(outbox.removeMeal(CLIENT, meal(), at('08:00'))).resolves.toEqual(OFFLINE);
    return outbox;
  }

  it.each([
    ['logged again', again],
    ['changed', mealLog({ ...otherMeal(), updated_at: at('12:30') })],
  ])('a meal that was %s later on another device stays, and the phone gets it', async (_name, there) => {
    const outbox = await takenBackAt('12:00');
    mockServer.logs = [there];
    online();
    const events: unknown[] = [];
    outbox.subscribeMealDelivery((event) => events.push(event));
    await expect(outbox.flushMealOutbox(CLIENT)).resolves.toBe(1);
    expect(mockServer.logs).toEqual([there]);
    expect(events).toEqual([expect.objectContaining({ status: 'synced', log: there })]);
  });

  it('it had arrived, only the answer was lost, and the meal was logged again elsewhere: that stays', async () => {
    const outbox = await takenBackAt('12:00', () => { mockServer.trouble = ({ method }) => (method === 'delete' ? 'answer lost' : null); });
    expect(mockServer.logs).toEqual([]);
    mockServer.logs = [again];
    online();
    await outbox.flushMealOutbox(CLIENT);
    expect(mockServer.logs).toEqual([again]);
  });

  it('a change from elsewhere that is older than the taking back goes with it', async () => {
    const outbox = await takenBackAt('13:00');
    mockServer.logs = [again];
    online();
    await outbox.flushMealOutbox(CLIENT);
    expect(mockServer.logs).toEqual([]);
  });

  it('a phone with a slow clock still takes back what it had seen', async () => {
    const outbox = await takenBackAt('07:00');
    online();
    await outbox.flushMealOutbox(CLIENT);
    expect(mockServer.logs).toEqual([]);
  });
});

describe('a second word about a meal that waits, from a screen that doesn’t say what it had seen', () => {
  /** The clock is slow: only what was seen at 11:00 shows that the client knew this row. */
  async function firstOffline() {
    mockServer.logs = [mealLog({ updated_at: at('11:00') })];
    const outbox = opened();
    offline();
    clockSays('10:00');
    await outbox.saveMeal(CLIENT, otherMeal(), at('11:00'));
    return outbox;
  }

  it('a change is still sent', async () => {
    const outbox = await firstOffline();
    await outbox.saveMeal(CLIENT, otherMeal({ note: 'Two plates' }));
    online();
    await outbox.flushMealOutbox(CLIENT);
    expect(mockServer.logs).toEqual([expect.objectContaining({ status: 'other', note: 'Two plates' })]);
  });

  it('a taking back is still sent', async () => {
    const outbox = await firstOffline();
    await outbox.removeMeal(CLIENT, otherMeal());
    online();
    await outbox.flushMealOutbox(CLIENT);
    expect(mockServer.logs).toEqual([]);
  });
});

describe('one tap, "Ate as planned" or "Skipped", and there is a meal with foods', () => {
  const PHOTO = `${CLIENT}/2026-12-29/breakfast_1.webp`;
  const tap = meal({ id: mealId(5) });
  const there = mealLog({ ...otherMeal(), photo: PHOTO, note: 'Lunch out' });
  type Outbox = ReturnType<typeof opened>;
  /** What waits, as the page of the meal has it: `seen` is the time it shows, and it has one whatever the client had seen (useMeals). */
  const shown = async (outbox: Outbox) => { const [{ meal: waits, seen, queuedAt }] = await outbox.readMealOutbox(CLIENT); return { waits, seen: seen ?? new Date(queuedAt).toISOString() }; };
  const change = async (outbox: Outbox, to: Partial<MealInput>) => { const { waits, seen } = await shown(outbox); await outbox.saveMeal(CLIENT, { ...waits, ...to }, seen); };
  const takeBack = async (outbox: Outbox) => { const { waits, seen } = await shown(outbox); await outbox.removeMeal(CLIENT, waits, seen); };
  /** The signal is back. What the phone hears of the meal. */
  const back = async (outbox: Outbox) => {
    online();
    const events: unknown[] = [];
    outbox.subscribeMealDelivery((event) => events.push(event));
    await expect(outbox.flushMealOutbox(CLIENT)).resolves.toBe(1);
    await new Promise((resolve) => { setImmediate(resolve); });   // nobody waits for a photo that goes
    return events;
  };
  const isUntouched = (events: unknown[], answers: unknown[]) => {
    expect(mockServer.logs).toEqual([there]);
    expect(mockServer.replies).toEqual(answers);
    expect([...mockPhotos.photos.keys()]).toEqual([PHOTO]);
    expect(mockPhotos.calls).toEqual([]);
    expect(events).toEqual([expect.objectContaining({ status: 'synced', log: there })]);
  };
  /** Without a signal, and nothing on the phone says that there is a meal. */
  const tapped = async (status: MealInput['status'] = 'skipped') => {
    const outbox = opened();
    offline();
    clockSays('12:00');
    await outbox.saveMeal(CLIENT, { ...tap, status });
    return outbox;
  };
  beforeEach(() => {
    mockServer.logs = [there];
    Object.assign(mockPhotos, { photos: new Map([[PHOTO, { type: 'image/webp', bytes: 100 }]]), calls: [] });
  });

  describe.each([['with the coach’s answer', [reply()]], ['without an answer', []]])('that this phone didn’t know of, %s: it stays, and the phone gets it', (_name, answers) => {
    beforeEach(() => { mockServer.replies = [...answers]; });

    it('however late the tap is sent', async () => {
      isUntouched(await back(await tapped()), answers);
    });

    it.each([['skipped', 'as_planned'], ['as_planned', 'skipped']] as const)('a tap by mistake, "%s", that was changed to "%s" while it waited', async (first, then) => {
      const outbox = await tapped(first);
      await change(outbox, { status: then });
      await expect(outbox.readMealOutbox(CLIENT)).resolves.toMatchObject([{ meal: { status: then } }]);
      isUntouched(await back(outbox), answers);
    });

    it('a tap that was taken back while it waited', async () => {
      const outbox = await tapped();
      await takeBack(outbox);
      isUntouched(await back(outbox), answers);
    });

    it('a tap that was changed, taken back, and given anew, with the app closed in between', async () => {
      await change(await tapped(), { status: 'as_planned' });
      await takeBack(opened());
      const outbox = opened();
      await outbox.saveMeal(CLIENT, { ...tap, id: mealId(6), status: 'skipped' });
      await change(outbox, { status: 'as_planned' });
      isUntouched(await back(outbox), answers);
    });

    it.each([['changed', (outbox: Outbox) => outbox.saveMeal(CLIENT, meal(), at('08:00'))], ['taken back', (outbox: Outbox) => outbox.removeMeal(CLIENT, meal(), at('08:00'))]] as const)('a tap that lay over it on the screen once the meals could be read, and was %s then: nobody saw what was under it', async (_what, follows) => {
      const outbox = await tapped();
      await follows(outbox);
      isUntouched(await back(outbox), answers);
    });
  });

  it('"Try again" doesn’t make more of the tap than it was', async () => {
    const outbox = opened();
    mockServer.logs = [];
    once({ code: '23514', status: 400 });
    await expect(outbox.saveMeal(CLIENT, tap)).resolves.toMatchObject({ status: 'blocked' });
    mockServer.logs = [there];
    clockSays('12:00');
    await expect(outbox.saveMeal(CLIENT, tap)).resolves.toEqual({ status: 'synced', value: there });
    expect(mockServer.logs).toEqual([there]);
  });

  it('that the client had seen, and took back without a signal just before: the foods go', async () => {
    const outbox = opened();
    offline();
    clockSays('12:00');
    await outbox.removeMeal(CLIENT, otherMeal({ photo: PHOTO, note: 'Lunch out' }), at('08:00'));
    await outbox.saveMeal(CLIENT, tap);
    await back(outbox);
    expect(mockServer.logs).toEqual([mealLog()]);
  });

  it('that the client had seen and changed to "Skipped", and to "Ate as planned" after that while it waited: the foods go', async () => {
    const outbox = opened();
    offline();
    clockSays('12:00');
    await outbox.saveMeal(CLIENT, { ...tap, status: 'skipped' }, at('08:00'));
    await change(outbox, { status: 'as_planned' });
    await back(outbox);
    expect(mockServer.logs).toEqual([mealLog()]);
  });

  it('that they saw only after their tap was taken back, because that was refused: then "Ate as planned" counts', async () => {
    const outbox = await tapped();
    mockServer.trouble = () => ({ code: '42501', status: 403 });
    await takeBack(outbox);
    await expect(outbox.readMealOutbox(CLIENT)).resolves.toMatchObject([{ back: true, failure: { retryable: false } }]);
    online();
    await outbox.saveMeal(CLIENT, meal(), at('08:00'));   // the page shows the saved meal again
    expect(mockServer.logs).toEqual([mealLog()]);
  });

  it.each([['"Ate as planned"', [mealLog()], (outbox: Outbox) => change(outbox, { status: 'as_planned', items: null })], ['taken back', [], takeBack],
    ['"Ate as planned" and then taken back', [], async (outbox: Outbox) => { await change(outbox, { status: 'as_planned', items: null }); await takeBack(outbox); }],
  ] as const)('that waited on this phone and had arrived, only the answer was lost; then %s: that happens', async (_name, then, follows) => {
    const outbox = opened();
    mockServer.logs = [];
    once('answer lost');
    await outbox.saveMeal(CLIENT, otherMeal());
    expect(mockServer.logs).toEqual([mealLog(otherMeal())]);
    offline();
    await follows(outbox);
    await back(outbox);
    expect(mockServer.logs).toEqual(then);
  });

  it('a note was put on the tap while it waited, and removed again: more was said than an answer, so what was said last counts', async () => {
    const outbox = await tapped();
    await change(outbox, { note: 'Felt ill' });
    await change(outbox, { note: null });
    await back(outbox);
    expect(mockServer.logs).toMatchObject([{ status: 'skipped', items: null, note: null, photo: null }]);
  });

  it('foods are said after a refused tap that lay over it: they count, also with a slow clock', async () => {
    const outbox = opened();
    clockSays('07:00');
    mockServer.trouble = () => ({ code: '42501', status: 403 });
    await expect(outbox.saveMeal(CLIENT, tap)).resolves.toMatchObject({ status: 'blocked' });
    online();
    await outbox.saveMeal(CLIENT, otherMeal({ note: 'Two plates' }), at('08:00'));   // the page has the time of the meal under it
    expect(mockServer.logs).toMatchObject([{ status: 'other', note: 'Two plates' }]);
  });

  it.each([['changed', [mealLog()], (outbox: Outbox) => change(outbox, { status: 'as_planned' })], ['taken back', [], takeBack]] as const)('but there is only another answer: the tap was %s while it waited, and that happens', async (_name, then, follows) => {
    mockServer.logs = [mealLog({ status: 'skipped', calories: null, protein: null, carbs: null, fats: null })];
    const outbox = await tapped();
    await follows(outbox);
    await back(outbox);
    expect(mockServer.logs).toEqual(then);
  });
});

it('refused for good: it stays with its failure, isn’t sent by itself again, and "Try again" sends it', async () => {
  const outbox = opened();
  once({ code: '23514', status: 400 });
  const failure = { kind: 'validation', retryable: false, code: '23514' };
  await expect(outbox.saveMeal(CLIENT, meal())).resolves.toEqual({ status: 'blocked', value: null, failure });
  await expect(opened().readMealOutbox(CLIENT)).resolves.toEqual([expect.objectContaining({ meal: meal(), failure })]);
  await expect(outbox.flushMealOutbox(CLIENT)).resolves.toBe(0);
  expect(mockServer.logs).toEqual([]);
  await expect(outbox.saveMeal(CLIENT, meal())).resolves.toEqual({ status: 'synced', value: mealLog() });
});

it('keeps each account’s meals apart', async () => {
  const outbox = opened();
  offline();
  await outbox.saveMeal(CLIENT, meal());
  online();
  await expect(outbox.readMealOutbox('someone-else')).resolves.toEqual([]);
  await expect(outbox.flushMealOutbox('someone-else')).resolves.toBe(0);
  expect(mockServer.logs).toEqual([]);
});

it('tells at once when something is on the phone, and again how its sending ended', async () => {
  const outbox = opened();
  const events: unknown[] = [];
  const stop = outbox.subscribeMealDelivery((event) => events.push(event));
  await outbox.saveMeal(CLIENT, meal());
  once({ code: '23514', status: 400 });
  await outbox.saveMeal(CLIENT, otherMeal());
  await outbox.removeMeal(CLIENT, meal());
  const about = { userId: CLIENT, meal: meal() };
  expect(events).toEqual([
    { ...about, status: 'queued', said: true }, { ...about, status: 'synced', log: mealLog() },
    { ...about, meal: otherMeal(), status: 'queued', said: true }, { ...about, meal: otherMeal(), status: 'blocked' },
    { ...about, status: 'queued', said: true }, { ...about, status: 'synced', log: null },
  ]);
  stop();
  await outbox.saveMeal(CLIENT, meal());
  expect(events).toHaveLength(6);
});

it('a meal that is sent again by itself isn’t said by the client', async () => {
  const outbox = opened();
  offline();
  await outbox.saveMeal(CLIENT, meal());
  const events: unknown[] = [];
  outbox.subscribeMealDelivery((event) => events.push(event));
  await outbox.flushMealOutbox(CLIENT);
  online();
  await outbox.flushMealOutbox(CLIENT);
  const about = { userId: CLIENT, meal: meal() };
  expect(events).toEqual([{ ...about, status: 'queued' }, { ...about, status: 'synced', log: mealLog() }]);
});

it('remembers when the client said it, and what they had seen; pressing "Try again" is not saying it anew', async () => {
  const outbox = opened();
  mockServer.logs = [mealLog({ planned: plannedMeal({ calories: 390 }), updated_at: at('07:00') })];
  offline();
  await outbox.saveMeal(CLIENT, meal({ note: 'All of it' }), at('07:00'));
  const waits = async () => { const [{ saidAt, seen }] = await outbox.readMealOutbox(CLIENT); return { saidAt, seen }; };
  clock.mockReturnValue(Date.parse(at('12:00')));
  // As the screen has it: with the plan's copy of the row it lies over, and that copy's numbers.
  await outbox.saveMeal(CLIENT, meal({ note: 'All of it', planned: plannedMeal({ calories: 390 }), calories: 390 }), at('11:00'));
  await expect(waits()).resolves.toEqual({ saidAt: Date.parse(at('08:00')), seen: at('07:00') });
  await outbox.saveMeal(CLIENT, meal({ note: 'Half of it' }), at('11:00'));
  await expect(waits()).resolves.toEqual({ saidAt: Date.parse(at('12:00')), seen: at('11:00') });
});

it('refused because the sign-in had run out: it is sent by itself after signing in again', async () => {
  const outbox = opened();
  mockRefresh.mockResolvedValueOnce({ error: { name: 'AuthApiError', message: 'Invalid Refresh Token', status: 400 } });
  once({ code: 'PGRST301', status: 401 });
  await expect(outbox.saveMeal(CLIENT, meal())).resolves.toMatchObject({ status: 'blocked', failure: { kind: 'auth' } });
  await expect(outbox.flushMealOutbox(CLIENT)).resolves.toBe(1);
  expect(mockServer.logs).toEqual([mealLog()]);
  await expect(outbox.readMealOutbox(CLIENT)).resolves.toEqual([]);
});

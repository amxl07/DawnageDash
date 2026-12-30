import type { MealLog } from '../../../../shared/meal-log';
import { at, CLIENT, meal, mealId, mealLog, mealServer, otherMeal, plannedMeal, reply, TODAY } from './mealFixture';
import { persistMeal, takeMealBack, type MealInput } from './persistMeal';

const mockStore = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async (key: string) => mockStore.get(key) ?? null,
  setItem: async (key: string, value: string) => { mockStore.set(key, value); },
}));
const mockServer = mealServer();
jest.mock('@/lib/supabase', () => ({ supabase: { from: (table: string) => mockServer.from(table) } }));

/** What the client says at a time on their phone's clock, having seen the row as it was at `seen`. */
const said = (time: string, input: MealInput = meal(), seen?: string) => ({ meal: input, saidAt: Date.parse(at(time)), ...(seen ? { seen: at(seen) } : {}) });
/** Another device saves it: this phone knows nothing of that. */
const elsewhere = async (what: ReturnType<typeof said>) => {
  const mine = [...mockStore];
  await persistMeal(what);
  mockStore.clear();
  for (const [key, value] of mine) mockStore.set(key, value);
};
const BREAKFAST = { user_id: CLIENT, date: TODAY, meal_type: 'Breakfast' as const };
const calls = () => mockServer.calls.map((call) => call.method);

beforeEach(() => { mockStore.clear(); Object.assign(mockServer, { logs: [], replies: [], calls: [], now: at('08:00'), trouble: () => null }); });

it('saves a meal as one new row, and gives it back', async () => {
  await expect(persistMeal(said('08:00'))).resolves.toEqual(mealLog());
  expect(calls()).toEqual(['insert']);
  expect(mockServer.calls[0].body).toEqual(meal());
  expect(mockServer.logs).toEqual([mealLog()]);
});

it('sent twice: the second time it finds its own row, and there is still one', async () => {
  await persistMeal(said('08:00', otherMeal()));
  mockServer.now = at('08:05');
  await expect(persistMeal(said('08:00', otherMeal()))).resolves.toMatchObject({ id: mealId(1), calories: 515 });
  expect(mockServer.logs).toHaveLength(1);
});

it('a change sends only what a client may change, and the plan only when the row has none', async () => {
  mockServer.logs = [mealLog()];
  await persistMeal(said('08:10', otherMeal({ note: 'At my mother’s' }), '08:00'));
  const allowed = ['calories', 'carbs', 'fats', 'items', 'note', 'photo', 'protein', 'status'];
  expect(Object.keys(mockServer.calls.at(-1)!.body).sort()).toEqual(allowed);
  expect(mockServer.logs).toEqual([mealLog({ ...otherMeal(), note: 'At my mother’s', updated_at: at('08:00') })]);

  mockServer.logs = [mealLog({ ...otherMeal(), planned: null })];   // logged before there was a plan
  await persistMeal(said('08:20', meal(), '08:00'));
  expect(Object.keys(mockServer.calls.at(-1)!.body).sort()).toEqual([...allowed, 'planned'].sort());
  expect(mockServer.logs[0]).toMatchObject({ status: 'as_planned', planned: plannedMeal(), calories: 400 });
});

describe('a newer plan', () => {
  const newer = plannedMeal({ description: 'Eggs on toast', calories: 520, protein: 30, carbs: 40, fats: 22, day: { meals: 4, calories: 2100, protein: 140 } });

  it('the logged meal keeps what was planned then, and "Ate as planned" has the numbers of that copy', async () => {
    await persistMeal(said('08:00', otherMeal()));
    await expect(persistMeal(said('12:00', meal({ planned: newer, calories: 520, protein: 30, carbs: 40, fats: 22 }), '08:00'))).resolves.toMatchObject({ planned: plannedMeal() });
    expect(mockServer.logs).toEqual([mealLog()]);
  });

  it('a number of that copy that the log can’t hold isn’t known', async () => {
    mockServer.logs = [mealLog({ ...otherMeal(), planned: plannedMeal({ carbs: 5000 }) })];
    await persistMeal(said('12:00', meal({ planned: newer }), '08:00'));
    expect(mockServer.logs[0]).toMatchObject({ status: 'as_planned', calories: 400, carbs: null, fats: 9 });
  });

  it('a meal logged after it has the newer one', async () => {
    await persistMeal(said('12:00', meal({ planned: newer, calories: 520 })));
    expect(mockServer.logs[0].planned).toEqual(newer);
  });
});

it('logged on two devices: the later save changes the row that is there, and gives its id', async () => {
  await elsewhere(said('08:00'));
  mockServer.now = at('13:00');
  await expect(persistMeal(said('12:00', otherMeal({ id: mealId(2) })))).resolves.toMatchObject({ id: mealId(1), status: 'other' });
  expect(mockServer.logs).toEqual([mealLog({ ...otherMeal(), updated_at: at('13:00') })]);
});

it('logged on two devices: what an offline phone sends late doesn’t undo what was said after it', async () => {
  mockServer.now = at('12:00');
  await elsewhere(said('12:00', otherMeal({ id: mealId(2), note: 'Lunch out' })));
  mockServer.calls = [];
  mockServer.now = at('13:00');
  await expect(persistMeal(said('08:00'))).resolves.toMatchObject({ id: mealId(2), status: 'other', note: 'Lunch out' });
  expect(calls()).not.toContain('update');
  expect(mockServer.logs).toEqual([expect.objectContaining({ status: 'other', note: 'Lunch out' })]);
});

it('a change that waited doesn’t undo a later one from elsewhere either', async () => {
  await persistMeal(said('08:00'));
  mockServer.now = at('12:00');
  await elsewhere(said('12:00', otherMeal({ id: mealId(2) }), '08:00'));
  mockServer.now = at('13:00');
  await persistMeal(said('11:00', meal({ note: 'All of it' }), '08:00'));
  expect(mockServer.logs).toEqual([expect.objectContaining({ status: 'other', note: null })]);
});

it('a phone whose clock is slow still changes the row it has seen, or has made itself', async () => {
  await persistMeal(said('08:00'));
  mockServer.now = at('08:30');
  await persistMeal(said('07:30', otherMeal(), '08:00'));   // seen as it was made
  await persistMeal(said('07:40', otherMeal({ note: 'Two plates' }), '08:30'));   // and as it was changed
  expect(mockServer.logs).toEqual([expect.objectContaining({ status: 'other', note: 'Two plates' })]);

  mockServer.logs = [];
  await persistMeal(said('08:00'));                         // the answer to this got lost, so nothing was seen
  await persistMeal(said('07:31', otherMeal()));
  expect(mockServer.logs).toEqual([expect.objectContaining({ status: 'other' })]);
});

describe('"Ate as planned" and "Skipped", which say nothing of foods, a photo or a note', () => {
  const PHOTO = `${CLIENT}/2026-12-29/breakfast_1.webp`;
  const skipped = (change: Partial<MealInput> = {}) => meal({ status: 'skipped', calories: null, protein: null, carbs: null, fats: null, ...change });
  const TAPS = [['Ate as planned', meal({ id: mealId(2) })], ['Skipped', skipped({ id: mealId(2) })]] as const;
  const DETAILED = mealLog({ ...otherMeal(), photo: PHOTO, note: 'Lunch out' });
  beforeEach(() => { mockServer.now = at('12:01'); });

  describe.each(TAPS)('"%s" from a client who wasn’t shown a meal', (_name, tap) => {
    it.each<[string, Partial<MealLog>]>([
      ['foods, a photo and a note', DETAILED], ['only foods', { ...otherMeal() }], ['only a photo', { ...otherMeal({ items: null, calories: null, protein: null, carbs: null, fats: null, photo: PHOTO }) }],
      ['a note', { note: 'Half of it' }], ['a photo beside its answer', { photo: PHOTO }],
    ])('a meal that has %s stays, and is given back', async (_what, had) => {
      const row = mealLog(had);
      mockServer.logs = [row];
      const replaced = jest.fn();
      await expect(persistMeal(said('12:00', tap), replaced)).resolves.toEqual(row);
      expect(mockServer.logs).toEqual([row]);
      expect(calls()).not.toContain('update');
      expect(replaced).not.toHaveBeenCalled();
    });

    it.each([['as planned', mealLog()], ['skipped', mealLog(skipped())]])('a meal that is only %s is changed', async (_what, row) => {
      mockServer.logs = [row];
      await expect(persistMeal(said('12:00', tap))).resolves.toMatchObject({ id: mealId(1), status: tap.status, calories: tap.calories });
      expect(mockServer.logs).toEqual([mealLog({ ...tap, id: mealId(1), updated_at: at('12:01') })]);
    });

    it('one they had seen is changed, whatever it had', async () => {
      mockServer.logs = [DETAILED];
      await persistMeal(said('12:00', tap, '08:00'));
      expect(mockServer.logs).toEqual([mealLog({ ...tap, id: mealId(1), updated_at: at('12:01') })]);
    });
  });

  it.each([['a note', { note: 'All of it' }], ['a photo', { photo: `${CLIENT}/2026-12-29/breakfast_2.webp` }]])('with %s there is more to it than the answer: what was said last counts', async (_name, more) => {
    mockServer.logs = [DETAILED];
    await persistMeal(said('12:00', meal({ id: mealId(2), ...more })));
    expect(mockServer.logs).toEqual([mealLog({ ...more, updated_at: at('12:01') })]);
  });

  it.each([['a tap', persistMeal], ['a tap that is taken back', ({ meal: tap, saidAt }: ReturnType<typeof said>) => takeMealBack(tap, { saidAt })]] as const)('%s: a meal that stays and that this phone had saved itself is still known as its own, and with a slow clock too it can be changed after that', async (_name, send) => {
    mockServer.now = at('08:00');
    await persistMeal(said('08:00', otherMeal({ photo: PHOTO, note: 'Lunch out' })));
    await expect(send(said('07:30', meal({ id: mealId(2) })))).resolves.toEqual(DETAILED);
    await persistMeal(said('07:31', otherMeal({ id: mealId(2), note: 'Two plates' })));
    expect(mockServer.logs).toMatchObject([{ status: 'other', note: 'Two plates' }]);
  });
});

describe('when the row changes between the look and the write', () => {
  /** Does this just before the next request of that kind arrives. */
  const justBefore = (method: 'update' | 'delete', happens: () => void) => {
    mockServer.trouble = (call) => { if (call.method === method) { mockServer.trouble = () => null; happens(); } return null; };
  };
  const changedElsewhere = () => { mockServer.logs = [mealLog({ ...otherMeal(), id: mealId(2), note: 'Lunch out', updated_at: at('12:01') })]; };

  it('a save looks again, and the later change from elsewhere stays', async () => {
    mockServer.logs = [mealLog()];
    justBefore('update', changedElsewhere);
    await expect(persistMeal(said('12:00', meal({ note: 'All of it' }), '08:00'))).resolves.toMatchObject({ note: 'Lunch out' });
    expect(mockServer.logs).toEqual([expect.objectContaining({ note: 'Lunch out' })]);
  });

  it('one tap is on its way to a meal that is only an answer, and foods come to it just then: they stay, also when that tap came last', async () => {
    mockServer.logs = [mealLog()];
    justBefore('update', changedElsewhere);
    await expect(persistMeal(said('12:30', meal({ id: mealId(5) })))).resolves.toMatchObject({ status: 'other', note: 'Lunch out' });
    expect(mockServer.logs).toEqual([expect.objectContaining({ status: 'other', note: 'Lunch out' })]);
  });

  it('a save is a new row when the meal was taken back elsewhere just then', async () => {
    mockServer.logs = [mealLog()];
    justBefore('update', () => { mockServer.logs = []; });
    await expect(persistMeal(said('12:00', meal({ note: 'All of it' }), '08:00'))).resolves.toMatchObject({ note: 'All of it' });
    expect(mockServer.logs).toHaveLength(1);
  });

  it('taking back looks again too, and gives the meal that stays', async () => {
    mockServer.logs = [mealLog()];
    justBefore('delete', changedElsewhere);
    await expect(takeMealBack(meal(), { saidAt: Date.parse(at('12:00')), seen: at('08:00') })).resolves.toMatchObject({ id: mealId(2), note: 'Lunch out' });
    expect(mockServer.logs).toHaveLength(1);
  });

  it('a row that can’t be changed, though nobody changed it, is a refusal and not an endless loop', async () => {
    mockServer.logs = [mealLog()];
    const from = mockServer.from;
    const unmoved = jest.spyOn(mockServer, 'from').mockImplementation((table) => { const query = from(table); return { ...query, update: () => query.match({ id: 'none' }) }; });
    await expect(persistMeal(said('12:00', meal(), '08:00'))).rejects.toMatchObject({ status: 403 });
    unmoved.mockRestore();
  });
});

it('hands on any other refusal with its status, so that the outbox can tell what to do', async () => {
  await expect(persistMeal(said('08:00', otherMeal({ items: null })))).rejects.toMatchObject({ error: { code: '23514' }, status: 400 });
  expect(calls()).toEqual(['insert']);
});

it('isn’t a success when the row belongs to nobody it may change', async () => {
  mockServer.logs = [mealLog({ user_id: 'someone-else' })];
  await expect(persistMeal(said('08:00'))).rejects.toMatchObject({ status: 403 });
});

describe('taken back', () => {
  it('the row goes, whatever its id, and the other meals stay', async () => {
    const others = [mealLog({ id: mealId(2), meal_type: 'Lunch' }), mealLog({ id: mealId(3), date: '2026-12-28' }), mealLog({ id: mealId(4), user_id: 'someone-else' })];
    mockServer.logs = [mealLog({ id: mealId(9) }), ...others];
    await expect(takeMealBack(BREAKFAST)).resolves.toBeNull();
    expect(mockServer.logs).toEqual(others);
  });

  it('also with a slow clock, when nobody touched it since it was made; the phone then forgets it', async () => {
    await persistMeal(said('08:00', meal({ id: mealId(2), meal_type: 'Lunch' })));
    await elsewhere(said('08:00'));
    await expect(takeMealBack(meal(), { saidAt: Date.parse(at('07:30')) })).resolves.toBeNull();
    await expect(takeMealBack(meal({ id: mealId(2), meal_type: 'Lunch' }), { saidAt: Date.parse(at('07:30')) })).resolves.toBeNull();
    expect(mockServer.logs).toEqual([]);
    expect(mockStore.get('meal-outbox:own')).toBe('{}');
  });

  it('without a word of when, whatever it has', async () => {
    mockServer.logs = [mealLog({ ...otherMeal(), note: 'Lunch out' })];
    await expect(takeMealBack(BREAKFAST)).resolves.toBeNull();
    expect(mockServer.logs).toEqual([]);
  });

  it('a meal that isn’t there is gone', async () => {
    await expect(takeMealBack(BREAKFAST)).resolves.toBeNull();
  });

  it('when the coach has answered, the row stays and is given back', async () => {
    mockServer.logs = [mealLog()];
    mockServer.replies = [reply()];
    await expect(takeMealBack(BREAKFAST)).resolves.toEqual(mealLog());
  });

  it.each(['delete', 'select'] as const)('isn’t called gone when the %s got no answer', async (method) => {
    mockServer.logs = [mealLog()];
    mockServer.replies = [reply()];
    mockServer.trouble = (call) => (call.method === method ? 'no signal' : null);
    await expect(takeMealBack(BREAKFAST)).rejects.toMatchObject({ status: 0 });
  });
});

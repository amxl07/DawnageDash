import { expect, test, type Page } from '@playwright/test';

import { foodId, foodRow, foodRows } from '../../src/features/meals/foodFixture';
import { food, mealId, mealLog, plannedMeal, reply, TODAY, typedFood } from '../../src/features/meals/mealFixture';
import { MEAL_PHOTO_BUCKET } from '../../../shared/meal-photos';
import { FAKE_SUPABASE, fakeSupabase, user } from './fake-supabase';

/**
 * The made-up server says no where the live one does. The meals are some of those that scripts/db-tests/meal-logs.mjs asks a real database
 * about: what is right and wrong here was right and wrong there.
 */
type Asked = { method?: string; body?: unknown; type?: string; headers?: Record<string, string> };
/** Asks as the app does, from the page. */
async function ask(page: Page, path: string, { method = 'GET', body, type = 'application/json', headers = {} }: Asked = {}) {
  const sent = { method, headers: { ...headers, ...(body === undefined ? {} : { 'content-type': type }) }, body: typeof body === 'string' || body === undefined ? body : JSON.stringify(body) };
  return page.evaluate(async ({ address, asked }) => {
    const answer = await fetch(address, asked);
    return { status: answer.status, body: await answer.json(), range: answer.headers.get('content-range') };
  }, { address: `${FAKE_SUPABASE}${path}`, asked: sent });
}
const LOGS = '/rest/v1/meal_logs';
/** Lunch of today as the phone sends it: eaten as planned. */
const lunch = (over: Record<string, unknown> = {}) => {
  const { created_at: _created, updated_at: _updated, photo_removed_at: _removed, ...sent } = mealLog({ user_id: user.id, meal_type: 'Lunch' });
  return { ...sent, ...over };
};
const insert = (page: Page, over?: Record<string, unknown>) => ask(page, LOGS, { method: 'POST', body: lunch(over) });
const change = (page: Page, body: object, where = `id=eq.${mealId(1)}`) => ask(page, `${LOGS}?${where}`, { method: 'PATCH', body });
const NOTHING = { calories: null, protein: null, carbs: null, fats: null };
const OTHER = { ...NOTHING, status: 'other', planned: null };
const SKIPPED = { ...NOTHING, status: 'skipped' };
const photo = (file = 'lunch_1766912345678.webp', owner = user.id) => `${owner}/${TODAY}/${file}`;

/** The server, and a page that may ask it. */
async function open(page: Page, given?: Parameters<typeof fakeSupabase>[3]) {
  const { meals } = await fakeSupabase(page, undefined, undefined, given);
  await page.goto('/login');
  return meals;
}

test('it takes the meals that the table takes', async ({ page }) => {
  const meals = await open(page);
  const good = {
    'as planned': {}, 'planned as text, without numbers': { ...NOTHING, planned: plannedMeal({ ...NOTHING, description: 'x'.repeat(5000), day: { meals: 1, calories: null, protein: null } }) },
    skipped: SKIPPED, 'skipped without a plan': { ...SKIPPED, planned: null }, 'skipped with 0 kcal': { ...SKIPPED, calories: 0 },
    'a food as an older plan has it': { ...OTHER, items: [food({ unit_plural: undefined, unit_grams: undefined, unit_step: undefined })] },
    'the largest amount': { ...OTHER, items: [food({ quantity: 9999, food_name: 'x'.repeat(200) })] },
    'the limits of a typed food': { ...OTHER, items: [typedFood({ name: 'x', calories: 0, protein: 0, carbs: 1000, fats: 1000 }), typedFood({ name: '🍚'.repeat(80), calories: 5000 })] },
    '40 foods': { ...OTHER, items: Array.from({ length: 40 }, () => typedFood()) },
    'only a photo': { ...OTHER, photo: photo() }, 'something else than planned': { ...OTHER, planned: plannedMeal(), items: [typedFood()] },
    'the largest numbers': { ...OTHER, items: [typedFood()], calories: 20_000, protein: 2000, carbs: 2000, fats: 2000, note: 'x'.repeat(500) },
    'anything else': { ...OTHER, meal_type: 'Extra', items: [typedFood()] },
  };
  for (const [what, over] of Object.entries(good)) {
    expect((await insert(page, over)).status, what).toBe(201);
    meals.meal_logs.length = 0;
  }
});

test('it refuses the meals that the table refuses', async ({ page }) => {
  const meals = await open(page);
  const item = (over: Record<string, unknown>) => ({ ...OTHER, items: [{ ...food(), ...over }] });
  const base = (over: Record<string, unknown>) => item({ base: { ...food().base, ...over } });
  const own = (over: Record<string, unknown>) => ({ ...OTHER, items: [{ ...typedFood(), ...over }] });
  const plan = (over: Record<string, unknown>) => ({ planned: { ...plannedMeal(), ...over } });
  const bad = {
    'as planned without a plan': { planned: null }, 'as planned with other foods': { items: [food()] }, 'skipped with foods': { ...SKIPPED, items: [typedFood()] }, 'skipped with calories': { ...SKIPPED, calories: 1 },
    'something else with nothing': OTHER, 'something else with only a note': { ...OTHER, note: 'Lunch out' },
    'Extra as planned': { meal_type: 'Extra' }, 'Extra skipped': { ...SKIPPED, meal_type: 'Extra', planned: null }, 'Extra with a plan': { ...OTHER, meal_type: 'Extra', planned: plannedMeal(), items: [typedFood()] },
    'another meal': { meal_type: 'Brunch' }, 'another status': { status: 'eaten' },
    'no foods': { ...OTHER, items: [] }, '41 foods': { ...OTHER, items: Array.from({ length: 41 }, () => typedFood()) }, 'foods as an object': { ...OTHER, items: { 0: typedFood() } }, 'a food as null': { ...OTHER, items: [null] }, 'an empty food': { ...OTHER, items: [{}] },
    'quantity 0': item({ quantity: 0 }), 'quantity 10,000': item({ quantity: 10_000 }), 'quantity as text': item({ quantity: '150' }), 'a listed food without its id': item({ food_id: undefined }), 'a listed name of 201': item({ food_name: 'x'.repeat(201) }), 'a unit of 0 g': item({ unit_base_amount: 0 }),
    'a plural as an object': item({ unit_plural: {} }), 'a step as text': item({ unit_step: 'one' }), 'no values': item({ base: null }), 'a serving of 0': base({ serving_size: 0 }), 'negative calories': base({ calories: -1 }), 'no carbs': base({ carbs: undefined }), 'a food far too long': item({ more: 'x'.repeat(3000) }),
    'a blank typed name': own({ name: ' \n' }), 'a typed name of 81': own({ name: 'x'.repeat(81) }), 'a typed food of 5,001 kcal': own({ calories: 5001 }), 'a typed food without calories': own({ calories: null }), 'typed protein of 1,001': own({ protein: 1001 }), 'a typed food that leaves its protein out': own({ protein: undefined }),
    'a plan as a list': { planned: [] }, 'a plan without its day': plan({ day: undefined }), 'a plan that leaves its text out': plan({ description: undefined }), 'a plan that leaves its foods out': plan({ items: undefined }), 'a plan with a text of 5,001': plan({ description: 'x'.repeat(5001) }), 'a plan of 20,001 kcal': plan({ calories: 20_001 }),
    'a plan with a bad food': plan({ items: [food({ quantity: 0 })] }), 'a day of 0 meals': plan({ day: { meals: 0, calories: null, protein: null } }), 'a day of 6 meals': plan({ day: { meals: 6, calories: null, protein: null } }), 'a day of 2.5 meals': plan({ day: { meals: 2.5, calories: null, protein: null } }), 'a plan far too long': plan({ more: 'x'.repeat(2000) }),
    'a photo in somebody else’s folder': { photo: photo(undefined, mealId(9)) }, 'a photo’s address of 201': { photo: `${user.id}/${'x'.repeat(164)}` },
    'a note of 501': { note: 'x'.repeat(501) }, 'calories below 0': { calories: -0.1 }, 'calories above 20,000': { calories: 20_001 }, 'protein above 2,000': { protein: 2001 }, 'fat above 2,000': { fats: 2000.1 },
  };
  for (const [what, over] of Object.entries(bad)) {
    const { status, body } = await insert(page, over);
    expect([status, body.code], what).toEqual([400, '23514']);
  }
  expect((await insert(page, { user_id: mealId(9) })).body.code, 'a meal of somebody else').toBe('42501');
  expect(meals.meal_logs).toEqual([]);
});

test('it refuses a meal with a column that isn’t there, or without a true id and day', async ({ page }) => {
  const meals = await open(page);
  for (const [what, over, code] of [
    ['what only the phone knows', { delivery: 'synced' }, 'PGRST204'],
    ['no id', { id: undefined }, '23502'], ['an id that is none', { id: 'lunch' }, '22P02'], ['an id with a letter too few', { id: mealId(1).slice(1) }, '22P02'],
    ['no day', { date: undefined }, '23502'], ['30 February', { date: '2026-02-30' }, '22008'], ['a 13th month', { date: '2026-13-01' }, '22008'],
  ] as const) expect(await insert(page, over), what).toMatchObject({ status: 400, body: { code } });
  expect(meals.meal_logs).toEqual([]);

  await insert(page);
  expect(await change(page, { note: 'With honey', delivery: 'queued' }), 'in a change').toMatchObject({ status: 400, body: { code: 'PGRST204' } });
  expect(meals.meal_logs).toMatchObject([{ note: null }]);
});

test('one row for a client, a day and a meal, and what can’t be changed in it', async ({ page }) => {
  const meals = await open(page);
  const first = (await insert(page, { created_at: '2020-01-01T00:00:00Z', updated_at: '2020-01-01T00:00:00Z' })).body[0];
  expect(Date.parse(first.updated_at), 'the server says when').toBeGreaterThan(Date.parse('2025-01-01'));
  for (const [what, over] of Object.entries({ 'sent twice': {}, 'a second lunch': { id: mealId(2) }, 'the id of another meal': { meal_type: 'Dinner' } })) {
    expect(await insert(page, over), what).toMatchObject({ status: 409, body: { code: '23505' } });
  }

  const other = (await change(page, { ...OTHER, planned: plannedMeal({ calories: 900 }), items: [typedFood()], calories: 320 })).body[0];
  expect(other).toMatchObject({ status: 'other', planned: { calories: 400 }, calories: 320, created_at: first.created_at });
  expect(other.updated_at > first.updated_at).toBe(true);
  // Only the row that was looked at: this one has changed since.
  expect((await change(page, { note: 'Too late' }, `id=eq.${mealId(1)}&updated_at=eq.${encodeURIComponent(first.updated_at)}`)).body).toEqual([]);
  expect((await change(page, { items: null })).body.code, 'nothing eaten').toBe('23514');
  expect((await change(page, { date: '2026-12-28' })).body.code, 'another day').toBe('42501');

  // The coach has answered: nothing is deleted, and nobody says so.
  meals.meal_replies.push(reply({ client_id: user.id }));
  const takeBack = () => ask(page, `${LOGS}?id=eq.${mealId(1)}`, { method: 'DELETE' });
  expect((await takeBack()).body).toEqual([]);
  meals.meal_replies.length = 0;
  expect((await takeBack()).body).toHaveLength(1);
  expect(meals.meal_logs).toEqual([]);
  expect((await ask(page, '/rest/v1/meal_replies', { method: 'POST', body: reply({ client_id: user.id }) })).body.code, 'an answer from the client').toBe('42501');
});

test('the food list comes in pages, with the true count of what is left', async ({ page }) => {
  await open(page, {
    food_items: [foodRow(6, { hidden: true }), ...foodRows(5).reverse(), foodRow(7, { verified: false }), foodRow(8, { coach_id: mealId(9) })],
  });
  const read = (after: number) => ask(page, `/rest/v1/food_items?select=id,name&verified=eq.true&coach_id=is.null&hidden=eq.false&id=gt.${foodId(after)}&order=id.asc&limit=2`, { headers: { prefer: 'count=exact' } });
  expect(await read(0)).toEqual({ status: 200, range: '0-1/5', body: [{ id: foodId(1), name: 'Food 1' }, { id: foodId(2), name: 'Food 2' }] });
  expect(await read(4)).toEqual({ status: 200, range: '0-0/1', body: [{ id: foodId(5), name: 'Food 5' }] });
  expect(await read(5)).toEqual({ status: 200, range: '*/0', body: [] });
});

test('a photo goes into the client’s own folder, once, small, and as a picture', async ({ page }) => {
  const theirs = photo(undefined, mealId(9));
  await open(page, { photos: new Map([[theirs, { type: 'image/webp', bytes: Buffer.from('of somebody else') }]]) });
  const upload = (path: string, type = 'image/webp', body = 'a picture') => ask(page, `/storage/v1/object/${MEAL_PHOTO_BUCKET}/${path}`, { method: 'POST', body, type });
  const refused = async (path: string, type?: string, body?: string) => Number((await upload(path, type, body)).body.statusCode);
  expect((await upload(photo())).status).toBe(200);
  expect(await refused(photo()), 'the same name').toBe(409);
  expect(await refused(photo('lunch_4.webp', mealId(9))), 'another folder').toBe(403);
  expect(await refused(photo('lunch.webp')), 'another name').toBe(403);
  expect(await refused(photo('lunch_2.webp'), 'image/png'), 'another kind').toBe(415);
  expect(await refused(photo('lunch_3.webp'), 'image/webp', 'x'.repeat(1024 * 1024 + 1)), 'too large').toBe(413);

  const signed = await ask(page, `/storage/v1/object/sign/${MEAL_PHOTO_BUCKET}`, { method: 'POST', body: { expiresIn: 3600, paths: [photo(), photo('lunch_2.webp'), theirs] } });
  expect(signed.body).toMatchObject([{ path: photo(), error: null }, { path: photo('lunch_2.webp'), signedURL: null }, { path: theirs, signedURL: null }]);
  const address = (url: string) => page.evaluate(async (at) => { const answer = await fetch(at); return [answer.status, answer.headers.get('content-type'), await answer.text()]; }, `${FAKE_SUPABASE}/storage/v1${url}`);
  expect(await address(signed.body[0].signedURL)).toEqual([200, 'image/webp', 'a picture']);
  expect((await address(signed.body[0].signedURL.replace(/\?.*/, '')))[0], 'without a signature').toBe(400);
});

test('a check-in has the server’s time when it is new, and after a change only when the app asks for it', async ({ page }) => {
  const now = new Date('2026-12-29T07:45:00Z');
  const { checkIns } = await fakeSupabase(page, undefined, undefined, { now });
  await page.goto('/login');
  const CHECK_INS = '/rest/v1/daily_check_ins';
  const saved = () => checkIns.find(({ date }) => date === TODAY)!;
  const first = '2026-12-29T07:45:00.001000+00:00';
  expect(await ask(page, CHECK_INS, { method: 'POST', body: { user_id: user.id, date: TODAY, calorie_intake: 695 } })).toMatchObject({ status: 201, body: [{ calorie_intake: 695, created_at: first, updated_at: first }] });
  expect((await ask(page, CHECK_INS, { method: 'POST', body: { user_id: user.id, date: TODAY } })).status).toBe(409);

  const where = `${CHECK_INS}?id=eq.${String(saved().id)}&user_id=eq.${user.id}`;
  await ask(page, where, { method: 'PATCH', body: { calorie_intake: 700 } });
  expect(saved()).toMatchObject({ calorie_intake: 700, updated_at: first });
  await ask(page, where, { method: 'PATCH', body: { calorie_intake: 800, updated_at: 'now' } });
  expect(saved()).toMatchObject({ calorie_intake: 800, created_at: first });
  expect(Date.parse(String(saved().updated_at))).toBeGreaterThan(Date.parse(first));
});

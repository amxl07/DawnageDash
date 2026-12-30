import type { Request } from '@playwright/test';

/**
 * A client's meals for the made-up server: their plan, what they logged, the coach's answers, the food list and the photos. It says no by the
 * rules of the live tables (sqlmigrationfiles/2026-12-28_24_meal_logs.sql), written here once more and not taken from the app: the app may be
 * what is wrong. fake-meals.spec.ts shows that it does.
 */

const MEALS = ['Breakfast', 'Mid Morning Snack', 'Lunch', 'Evening Snack', 'Dinner', 'Extra'];
const BUCKET = 'meal_photos';

type Row = Record<string, unknown>;
export type MealRows = {
  meal_plans: Row[]; meal_logs: Row[]; meal_replies: Row[]; food_items: Row[];
  /** What is in the bucket, by its name there. */
  photos: Map<string, { type: string; bytes: Buffer }>;
  /** The server's clock. It goes on by a millisecond with each meal and each check-in that is written. */
  now: Date;
};
export const noMeals = (): MealRows => ({ meal_plans: [], meal_logs: [], meal_replies: [], food_items: [], photos: new Map(), now: new Date() });

/** `range`: what is given, and of how many. `picture`: the answer is a file. */
export type MealAnswer = { status: number; body?: unknown; range?: string; picture?: { type: string; bytes: Buffer } };

const isObject = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value);
const isNothing = (value: unknown) => value === undefined || value === null;
const isFrom = (least: number, most: number, value: unknown): value is number => typeof value === 'number' && value >= least && value <= most;
const isAbove0 = (value: unknown) => typeof value === 'number' && value > 0;
/** As the database counts: a letter that takes two places in a text is one. */
const lengthOf = (text: string) => Array.from(text).length;
const isWord = (value: unknown, most: number) => typeof value === 'string' && /\S/.test(value) && lengthOf(value) <= most;
/** How long the database writes it: with a space after each comma and colon. */
const writtenLength = (value: object) => lengthOf(JSON.stringify(value, null, 1).replace(/,\n */g, ', ').replace(/\n */g, ''));
/** null is a number that isn't known. Left out is another thing: then nobody has said so. */
const isKnownOrNull = (row: Row, key: string, most: number) => row[key] === null || isFrom(0, most, row[key]);

function typedOk(food: Row): boolean {
  return isWord(food.name, 80) && isFrom(0, 5000, food.calories) && ['protein', 'carbs', 'fats'].every((key) => isKnownOrNull(food, key, 1000));
}
function listedOk({ base, quantity, ...food }: Row): boolean {
  return ['food_id', 'food_name', 'unit'].every((key) => isWord(food[key], 200))
    && isAbove0(quantity) && isFrom(0, 9999, quantity) && isAbove0(food.unit_base_amount)
    && (isNothing(food.unit_plural) || typeof food.unit_plural === 'string')
    && ['unit_grams', 'unit_step'].every((key) => isNothing(food[key]) || typeof food[key] === 'number')
    && isObject(base) && typeof base.serving_unit === 'string' && isAbove0(base.serving_size)
    && ['calories', 'protein', 'carbs', 'fats'].every((key) => isFrom(0, Infinity, base[key]));
}
/** meal_items_ok */
function itemsOk(items: unknown): boolean {
  if (items === null) return true;
  return Array.isArray(items) && items.length >= 1 && items.length <= 40
    && items.every((food) => isObject(food) && writtenLength(food) <= 3000 && (food.typed === true ? typedOk(food) : listedOk(food)));
}
/** meal_planned_ok */
function plannedOk(planned: unknown): boolean {
  if (planned === null) return true;
  if (!isObject(planned)) return false;
  const { description, items, ...rest } = planned;
  const { day } = rest;
  return writtenLength(rest) <= 1000 && (description === null || (typeof description === 'string' && lengthOf(description) <= 5000))
    && ['calories', 'protein', 'carbs', 'fats'].every((key) => isKnownOrNull(planned, key, 20_000))
    && items !== undefined && itemsOk(items)
    && isObject(day) && isFrom(1, 5, day.meals) && Number.isInteger(day.meals) && ['calories', 'protein'].every((key) => isKnownOrNull(day, key, 100_000));
}
/** The checks of the table meal_logs. */
function logOk({ status, meal_type, planned, items, photo, note, user_id, ...log }: Row): boolean {
  return MEALS.includes(String(meal_type)) && plannedOk(planned) && itemsOk(items)
    && isKnownOrNull(log, 'calories', 20_000) && ['protein', 'carbs', 'fats'].every((key) => isKnownOrNull(log, key, 2000))
    && (photo === null || (lengthOf(String(photo)) <= 200 && String(photo).split('/')[0] === user_id)) && (note === null || lengthOf(String(note)) <= 500)
    && ((status === 'as_planned' && planned !== null && items === null)
      || (status === 'skipped' && items === null && !log.calories)
      || (status === 'other' && (items !== null || photo !== null)))
    && (meal_type !== 'Extra' || (status === 'other' && planned === null));
}

const no = (status: number, code: string, message = 'made-up refusal'): MealAnswer => ({ status, body: { code, message, details: null, hint: null } });
const NOT_ALLOWED = () => no(403, '42501');
/** What a client may write in a meal that is there. */
const MAY_CHANGE = ['status', 'planned', 'items', 'calories', 'protein', 'carbs', 'fats', 'photo', 'note'];
const COLUMNS = ['id', 'user_id', 'date', 'meal_type', ...MAY_CHANGE, 'photo_removed_at', 'created_at', 'updated_at'];
const isId = (value: unknown) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(String(value));
/** A day of the calendar, written as the app writes it: 30 February isn't one. */
function isDay(value: unknown): boolean {
  const day = new Date(`${String(value)}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === value;
}
/** What the server can't even read, before it asks who may write it: a column that isn't there, and what is no id or no day. */
function unreadable(sent: Row): MealAnswer | null {
  if (Object.keys(sent).some((column) => !COLUMNS.includes(column))) return no(400, 'PGRST204');
  if (!isNothing(sent.id) && !isId(sent.id)) return no(400, '22P02');
  return isNothing(sent.date) || isDay(sent.date) ? null : no(400, '22008');
}

/** The rows that an address asks for. A filter that isn't known here is an error, or a test would look at rows that nobody asked for. */
function passes(row: Row, search: URLSearchParams): boolean {
  return [...search].every(([column, rule]) => {
    if (['select', 'order', 'limit', 'columns'].includes(column)) return true;
    const [how, value] = [rule.slice(0, rule.indexOf('.')), rule.slice(rule.indexOf('.') + 1)];
    const there = String(row[column] ?? null);
    if (how === 'eq' || how === 'is') return there === value;
    if (how === 'gt') return there > value;
    if (how === 'gte') return there >= value;
    throw new Error(`The made-up server doesn’t know the filter ${column}=${rule}`);
  });
}

function read(rows: Row[], search: URLSearchParams, isCounted: boolean): MealAnswer {
  const all = rows.filter((row) => passes(row, search));
  const [column, direction] = search.get('order')?.split('.') ?? [];
  if (column) all.sort((a, b) => (String(a[column]) < String(b[column]) ? -1 : 1) * (direction === 'desc' ? -1 : 1));
  const given = all.slice(0, Math.min(Number(search.get('limit') ?? 1000), 1000));   // the live server gives no more at a time
  const columns = search.get('select') ?? '*';
  return {
    status: 200, range: `${given.length ? `0-${given.length - 1}` : '*'}/${isCounted ? all.length : '*'}`,
    body: columns === '*' ? given : given.map((row) => Object.fromEntries(columns.split(',').map((name) => [name.trim(), row[name.trim()] ?? null]))),
  };
}

/** The time of the server for what is written now, as the database writes it. */
export function serverTime(meals: MealRows): string {
  meals.now = new Date(meals.now.getTime() + 1);
  return meals.now.toISOString().replace('Z', '000+00:00');
}

/** By the policies and the triggers of meal_logs. */
function writeMeal(request: Request, search: URLSearchParams, meals: MealRows, owner: string): MealAnswer {
  const logs = meals.meal_logs;
  const tick = () => serverTime(meals);
  const found = request.method() === 'POST' ? [] : logs.filter((row) => row.user_id === owner && passes(row, search));

  if (request.method() === 'DELETE') {
    // Nobody hears of it: the meal that the coach has answered simply stays.
    const gone = found.filter((row) => !meals.meal_replies.some((reply) => reply.meal_log_id === row.id));
    for (const row of gone) logs.splice(logs.indexOf(row), 1);
    return { status: 200, body: gone };
  }
  const sent = request.postDataJSON() as Row;
  const refusal = unreadable(sent);
  if (refusal) return refusal;
  if (request.method() === 'PATCH') {
    if (Object.keys(sent).some((column) => !MAY_CHANGE.includes(column))) return NOT_ALLOWED();
    const changed = found.map((row): Row => ({ ...row, ...sent, planned: row.planned ?? sent.planned ?? null, photo_removed_at: 'photo' in sent && sent.photo !== row.photo ? null : row.photo_removed_at }));
    if (!changed.every(logOk)) return no(400, '23514');
    changed.forEach((row, index) => { Object.assign(found[index], row, { updated_at: tick() }); });
    return { status: 200, body: found };
  }
  if (sent.user_id !== owner) return NOT_ALLOWED();
  if (isNothing(sent.id) || isNothing(sent.date)) return no(400, '23502');
  const empty = { planned: null, items: null, calories: null, protein: null, carbs: null, fats: null, photo: null, note: null };
  const now = tick();
  const row: Row = { ...empty, ...sent, photo_removed_at: null, created_at: now, updated_at: now };
  if (!logOk(row)) return no(400, '23514');
  if (logs.some((there) => there.id === row.id || (there.date === row.date && there.meal_type === row.meal_type))) return no(409, '23505');
  logs.push(row);
  return { status: 201, body: [row] };
}

const FILE = /^[0-9a-f-]{36}\/[0-9]{4}-[0-9]{2}-[0-9]{2}\/[a-z_]+_[0-9]+\.(jpg|webp)$/;
/** The storage answers 400 to everything it refuses, and says the number that is meant beside it. */
const refused = (statusCode: number, message: string): MealAnswer => ({ status: 400, body: { statusCode: String(statusCode), error: 'Refused', message } });

/** The bucket meal_photos, for the client themselves. */
function photoAnswer(request: Request, url: URL, { photos }: MealRows, owner: string): MealAnswer | null {
  const [, what, path] = url.pathname.match(new RegExp(`^/storage/v1/object/(?:(sign|info)/)?${BUCKET}/?(.*)$`)) ?? [];
  if (path === undefined) return null;
  const mine = (each: string) => (each.startsWith(`${owner}/`) ? photos.get(each) : undefined);
  const method = request.method();
  if (what === 'sign' && method === 'POST') {
    const { paths } = request.postDataJSON() as { paths: string[] };
    return { status: 200, body: paths.map((each) => (mine(each) ? { path: each, signedURL: `/object/sign/${BUCKET}/${each}?token=fictional`, error: null } : { path: each, signedURL: null, error: 'Either the object does not exist or you do not have access to it' })) };
  }
  if (what === 'sign') {
    const picture = photos.get(path);
    return picture && url.searchParams.get('token') ? { status: 200, picture } : refused(404, 'Object not found');
  }
  if (what === 'info') return mine(path) ? { status: 200, body: { name: path } } : refused(404, 'Object not found');
  if (method === 'DELETE') {
    const { prefixes } = request.postDataJSON() as { prefixes: string[] };
    return { status: 200, body: prefixes.filter((each) => mine(each) && photos.delete(each)).map((name) => ({ name })) };
  }
  const type = request.headers()['content-type'] ?? '';
  const bytes = request.postDataBuffer() ?? Buffer.alloc(0);
  if (!path.startsWith(`${owner}/`) || !FILE.test(path) || request.headers()['x-upsert'] === 'true') return refused(403, 'new row violates row-level security policy');
  if (!['image/jpeg', 'image/webp'].includes(type)) return refused(415, `mime type ${type} is not supported`);
  if (bytes.length > 1024 * 1024) return refused(413, 'The object exceeded the maximum allowed size');
  if (photos.has(path)) return refused(409, 'The resource already exists');
  photos.set(path, { type, bytes });
  return { status: 200, body: { Id: 'fictional', Key: `${BUCKET}/${path}` } };
}

/** null when it isn't about meals. `owner`: the client who is signed in. */
export function mealAnswer(request: Request, url: URL, meals: MealRows, owner: string): MealAnswer | null {
  const table = url.pathname.match(/^\/rest\/v1\/(meal_plans|meal_logs|meal_replies|food_items)$/)?.[1] as 'meal_plans' | 'meal_logs' | 'meal_replies' | 'food_items' | undefined;
  if (!table) return photoAnswer(request, url, meals, owner);
  if (request.method() === 'GET') return read(meals[table], url.searchParams, (request.headers().prefer ?? '').includes('count=exact'));
  // Only the coach answers, and only the coach and the admin write a plan or a food.
  return table === 'meal_logs' ? writeMeal(request, url.searchParams, meals, owner) : NOT_ALLOWED();
}

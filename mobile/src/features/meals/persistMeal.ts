import { supabase } from '@/lib/supabase';
import { eatenAmounts, plannedAmounts, type Amounts, type MealLog } from '../../../../shared/meal-log';
import { addMark, keepMarks, ownMarks } from './ownWrites';

/** A meal as it is sent. Its id is made once, when the client logs it. */
export type MealInput = Omit<MealLog, 'created_at' | 'updated_at' | 'photo_removed_at'>;

/** What a client said about a meal: when, by the clock of their phone, and the `updated_at` of the saved meal they had before them, if any. */
export type MealSaid = { meal: MealInput; saidAt: number; seen?: string };

type MealPlace = Pick<MealInput, 'user_id' | 'date' | 'meal_type'>;
/** A client has one log for each day and meal, whatever its id. */
const placeOf = ({ user_id, date, meal_type }: MealPlace): MealPlace => ({ user_id, date, meal_type });
export const isSameMeal = (a: MealPlace, b: MealPlace) => a.user_id === b.user_id && a.date === b.date && a.meal_type === b.meal_type;

const NO_AMOUNTS: Amounts = { calories: null, protein: null, carbs: null, fats: null };

/** The numbers, foods and photo that go with the answer: a skipped meal has none, and one that was eaten as planned has the plan's numbers. */
export function asStored<Meal extends MealInput>(meal: Meal): Meal {
  if (meal.status === 'skipped') return { ...meal, items: null, ...NO_AMOUNTS, photo: null };
  if (meal.status === 'as_planned') return { ...meal, items: null, ...(meal.planned ? plannedAmounts(meal.planned) : NO_AMOUNTS) };
  return { ...meal, ...eatenAmounts(meal.items ?? []) };
}

/** A meal that is there, with what was said about it last. It keeps its id, and what was planned when it was logged. */
export function changedTo<Meal extends MealInput>(there: Meal, { status, planned, items, photo, note }: MealInput): Meal {
  return asStored({ ...there, status, planned: there.planned ?? planned, items, photo, note });
}

/** What a meal says, as one text. The database gives the parts of a food back in an order of its own. */
export const wordsOf = ({ status, items, photo, note }: Pick<MealInput, 'status' | 'items' | 'photo' | 'note'>) => JSON.stringify([status, items, photo, note], (_key, value: unknown) =>
  (typeof value === 'object' && value !== null && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value));

/**
 * Whether somebody changed the row after this was said: then it stays. That isn't so for a row the client had seen, or one this phone
 * wrote itself: by the time of its last answer, by what it sent without an answer, or by the id it gave a row that nobody touched since.
 * Only for the others the phone's clock matters.
 */
async function isNewer(row: MealLog, id: string | undefined, { saidAt, seen }: Omit<MealSaid, 'meal'>): Promise<boolean> {
  const known = [id, seen, ...await ownMarks(row)];
  const marks = [row.updated_at, wordsOf(row), ...(row.updated_at === row.created_at ? [row.id] : [])];
  return !marks.some((mark) => known.includes(mark)) && Date.parse(row.updated_at) > saidAt;
}

export async function rowOf(meal: MealPlace): Promise<MealLog | null> {
  const { data, error, status } = await supabase.from('meal_logs').select('*').match(placeOf(meal)).maybeSingle();
  if (error) throw { error, status };
  return data as MealLog | null;
}

/** This is the row now, by this phone or by somebody else. A change that was sent before and never answered can't hold for it any more. */
async function settled(row: MealLog, by: 'this phone' | 'somebody else'): Promise<MealLog> {
  await keepMarks(row, by === 'this phone' ? [row.updated_at] : []);
  return row;
}

/**
 * Saves a meal, and gives the row that now holds it. What was said last counts. So when the row is there already (sent before with its
 * answer lost, changed, or logged on another device) it is changed, unless somebody changed it after this was said: a phone may send
 * a meal hours later. A change holds only for the row that was looked at; when that has changed or gone meanwhile, it starts again.
 * `replaced` hears of the row as it was until then, once it is changed.
 */
export async function persistMeal(said: MealSaid, replaced?: (before: MealLog) => void): Promise<MealLog> {
  const { meal } = said;
  await addMark(meal, meal.id);
  let looked: string | undefined;
  for (;;) {
    const inserted = await supabase.from('meal_logs').insert(meal).select('*').maybeSingle();
    if (!inserted.error) {
      if (!inserted.data?.id) throw Object.assign(new Error('The meal was saved without a row'), { status: 403 });
      return settled(inserted.data as MealLog, 'this phone');
    }
    if (inserted.error.code !== '23505') throw inserted;

    const row = await rowOf(meal);
    if (looked === (row?.updated_at ?? 'none')) throw Object.assign(new Error('The meal that is there isn’t this client’s to change'), { status: 403 });
    looked = row?.updated_at ?? 'none';
    if (!row) continue;
    if (await isNewer(row, meal.id, said)) return settled(row, 'somebody else');

    const next = changedTo(row, meal);
    const { status, planned, items, calories, protein, carbs, fats, photo, note } = next;
    const change = { status, items, calories, protein, carbs, fats, photo, note, ...(row.planned ? {} : { planned }) };
    await addMark(meal, wordsOf(next));   // before it is sent: its answer may get lost
    const updated = await supabase.from('meal_logs').update(change).match({ ...placeOf(meal), updated_at: row.updated_at }).select('*').maybeSingle();
    if (updated.error) throw updated;
    if (updated.data?.id) {
      replaced?.(row);
      return settled(updated.data as MealLog, 'this phone');
    }
  }
}

/**
 * Takes a meal back. null once it is gone; the row when it stays, because the coach has answered it (the database then deletes nothing,
 * and doesn't say so), or because somebody logged or changed it after this was said. Without `said` it goes whoever changed it.
 * `replaced` hears of the row that is gone.
 */
export async function takeMealBack(meal: MealPlace & Partial<Pick<MealInput, 'id'>>, said?: Omit<MealSaid, 'meal'>, replaced?: (before: MealLog) => void): Promise<MealLog | null> {
  let looked: string | undefined;
  for (;;) {
    const row = await rowOf(meal);
    if (!row) break;
    if (row.updated_at === looked) return row;
    if (said && await isNewer(row, meal.id, said)) return settled(row, 'somebody else');
    looked = row.updated_at;
    const gone = await supabase.from('meal_logs').delete().match({ ...placeOf(meal), updated_at: row.updated_at }).select('id');
    if (gone.error) throw gone;
    if (gone.data.length) {
      replaced?.(row);
      break;
    }
  }
  await keepMarks(meal, []);
  return null;
}

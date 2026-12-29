import type { DayPlan, LoggedMealType, MealLog, PlannedMeal, TypedFood } from '../../../../shared/meal-log';
import type { MealItem } from '../../../../shared/nutrition/types';
import type { MealInput } from './persistMeal';

/** A fictional client's meals, for tests, and a server that keeps them by the rules of migration 24. */
export const CLIENT = '11111111-1111-4111-8111-111111111111';
export const TODAY = '2026-12-29';
export const mealId = (n: number) => `44444444-4444-4444-8444-${String(n).padStart(12, '0')}`;
/** A time of today by the server's clock. */
export const at = (time: string) => `${TODAY}T${time}:00.000000+00:00`;

/** 150 g of rice: 195 kcal. */
export const food = (change: Partial<MealItem> = {}): MealItem => ({
  food_id: 'rice', food_name: 'Rice, white, cooked', quantity: 150, unit: 'g', unit_plural: 'g', unit_base_amount: 1, unit_step: 5,
  base: { serving_size: 100, serving_unit: 'g', calories: 130, protein: 2.7, carbs: 28, fats: 0.3 }, ...change,
});
export const typedFood = (change: Partial<TypedFood> = {}): TypedFood => ({ typed: true, name: 'Chicken curry', calories: 320, protein: 24, carbs: 12, fats: 18, ...change });

/** Five meals of 1,800 kcal and 100 g of protein; lunch is made of foods, the others are text. */
export const dayPlan = (change: Partial<DayPlan> = {}): DayPlan => ({
  target: 1800,
  meals: [
    { meal_type: 'Breakfast', description: 'Oats with milk\nOats · 60 g', calories: 400, protein: 20, carbs: 50, fats: 9, items: null },
    { meal_type: 'Mid Morning Snack', description: 'Fruit', calories: 100, protein: 2, carbs: 22, fats: 0, items: null },
    { meal_type: 'Lunch', description: 'Rice', calories: 195, protein: 4.1, carbs: 42, fats: 0.5, items: [food()] },
    { meal_type: 'Evening Snack', description: 'Yoghurt', calories: 150, protein: 12, carbs: 10, fats: 6, items: null },
    { meal_type: 'Dinner', description: 'Dal and roti', calories: 600, protein: 61.9, carbs: 70, fats: 15, items: null },
  ], ...change,
});
export const plannedMeal = (change: Partial<PlannedMeal> = {}): PlannedMeal => ({
  description: 'Oats with milk\nOats · 60 g', calories: 400, protein: 20, carbs: 50, fats: 9, items: null, day: { meals: 5, calories: 1800, protein: 100 }, ...change,
});

/** Today's breakfast, as planned. */
export const meal = (change: Partial<MealInput> = {}): MealInput => ({
  id: mealId(1), user_id: CLIENT, date: TODAY, meal_type: 'Breakfast', status: 'as_planned', planned: plannedMeal(), items: null,
  calories: 400, protein: 20, carbs: 50, fats: 9, photo: null, note: null, ...change,
});
/** Rice and curry instead of today's breakfast. */
export const otherMeal = (change: Partial<MealInput> = {}): MealInput => meal({ status: 'other', items: [food(), typedFood()], calories: 515, protein: 28.1, carbs: 54, fats: 18.5, ...change });
export const mealLog = (change: Partial<MealLog> = {}): MealLog => ({ ...meal(), photo_removed_at: null, created_at: at('08:00'), updated_at: at('08:00'), ...change });

type Row = Record<string, unknown>;
export type MealReplyRow = { meal_log_id: string; client_id: string; liked: boolean; body: string | null; created_at: string };
export const reply = (change: Partial<MealReplyRow> = {}): MealReplyRow => ({ meal_log_id: mealId(1), client_id: CLIENT, liked: false, body: 'Good start.', created_at: at('09:00'), ...change });

type Call = { table: string; method: 'select' | 'insert' | 'update' | 'delete'; body: Row; filters: Row; from: Row };
/** Nothing arrives; it arrives and only the answer is lost; or it is refused. */
type Trouble = 'no signal' | 'answer lost' | { code: string; status: number };
type Answer = { data: unknown; error: Row | null; status: number };

const NO_SIGNAL: Answer = { data: null, error: { message: 'TypeError: Network request failed', details: '', hint: '', code: '' }, status: 0 };
const refusal = (code: string, status: number): Answer => ({ data: null, error: { code, message: 'private text', details: null, hint: null }, status });
const MAY_CHANGE = ['status', 'planned', 'items', 'calories', 'protein', 'carbs', 'fats', 'photo', 'note'];

/** A jsonb column gives an object's keys back in its own order: the short ones first. */
const asJsonb = <T,>(value: T): T => (Array.isArray(value) ? value.map(asJsonb) as T : value !== null && typeof value === 'object'
  ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.length - b.length || (a < b ? -1 : 1)).map(([key, each]) => [key, asJsonb(each)])) as T : value);

/** The checks between the columns, and the limits of the numbers. */
function taken({ status, meal_type, planned, items, photo, calories, protein, carbs, fats }: MealLog): boolean {
  const upTo = (most: number, value: number | null) => value === null || (value >= 0 && value <= most);
  return (status !== 'as_planned' || (planned !== null && items === null)) && (status !== 'skipped' || (items === null && !calories))
    && (status !== 'other' || items !== null || photo !== null) && (meal_type !== 'Extra' || (status === 'other' && planned === null))
    && upTo(20_000, calories) && [protein, carbs, fats].every((value) => upTo(2000, value));
}

/** meal_logs and meal_replies behind the calls the app makes. Put `from` into the mock of '@/lib/supabase'. */
export function mealServer() {
  const server = {
    logs: [] as MealLog[], replies: [] as MealReplyRow[], calls: [] as Call[],
    now: at('08:00'),
    /** What goes wrong with a request; a promise holds it back. */
    trouble: (_call: Call): Trouble | null | Promise<Trouble | null> => null,
    from: (table: string) => {
      if (table !== 'meal_logs' && table !== 'meal_replies') throw new Error(`Unexpected table ${table}`);
      const call: Call = { table, method: 'select', body: {}, filters: {}, from: {} };
      let single = false;
      const answer = async (): Promise<Answer> => {
        server.calls.push(call);
        const trouble = await server.trouble(call);
        if (trouble === 'no signal') return NO_SIGNAL;
        if (trouble && trouble !== 'answer lost') return refusal(trouble.code, trouble.status);
        const answered = work(call);
        return trouble === 'answer lost' ? NO_SIGNAL : single && Array.isArray(answered.data) ? { ...answered, data: answered.data[0] ?? null } : answered;
      };
      const builder = {
        insert: (body: object) => { call.method = 'insert'; call.body = body as Row; return builder; },
        update: (body: object) => { call.method = 'update'; call.body = body as Row; return builder; },
        delete: () => { call.method = 'delete'; return builder; },
        match: (filters: Row) => { Object.assign(call.filters, filters); return builder; },
        eq: (column: string, value: unknown) => { call.filters[column] = value; return builder; },
        gte: (column: string, value: unknown) => { call.from[column] = value; return builder; },
        select: () => builder,
        order: () => builder,
        maybeSingle: () => { single = true; return builder; },
        then: <T>(done: (value: Answer) => T, failed?: (reason: unknown) => T) => answer().then(done, failed),
      };
      return builder;
    },
  };

  const work = ({ table, method, body, filters, from }: Call): Answer => {
    const copies = (rows: object[], status = 200): Answer => ({ data: asJsonb(JSON.parse(JSON.stringify(rows)) as Row[]), error: null, status });
    if (method === 'insert') {
      const row = { ...(body as unknown as MealInput), photo_removed_at: null, created_at: server.now, updated_at: server.now };
      if (!taken(row)) return refusal('23514', 400);
      if (server.logs.some((there) => there.id === row.id || (there.user_id === row.user_id && there.date === row.date && there.meal_type === row.meal_type))) return refusal('23505', 409);
      server.logs.push(row);
      return copies([row], 201);
    }
    const found = ((table === 'meal_logs' ? server.logs : server.replies) as unknown as Row[]).filter((row) =>
      Object.entries(filters).every(([column, value]) => row[column] === value) && Object.entries(from).every(([column, value]) => String(row[column]) >= String(value)));
    if (method === 'update') {
      if (Object.keys(body).some((column) => !MAY_CHANGE.includes(column))) return refusal('42501', 403);
      const changed = (found as unknown as MealLog[]).map((row): MealLog => ({ ...row, ...body, planned: row.planned ?? (body.planned as PlannedMeal | undefined) ?? null, updated_at: server.now }));
      if (!changed.every(taken)) return refusal('23514', 400);
      server.logs = server.logs.map((row) => changed.find((one) => one.id === row.id) ?? row);
      return copies(changed);
    }
    if (method === 'delete') {
      // The policy says nothing when it refuses: the row of a meal that the coach has answered simply stays.
      const gone = found.filter((row) => !server.replies.some((one) => one.meal_log_id === row.id));
      server.logs = server.logs.filter((row) => !gone.some((one) => one.id === row.id));
      return copies(gone);
    }
    return copies(found);
  };
  return server;
}

/** The plan's meal of that name, for tests that look at one card. */
export const planMeal = (type: LoggedMealType, plan = dayPlan()) => plan.meals.find((each) => each.meal_type === type)!;

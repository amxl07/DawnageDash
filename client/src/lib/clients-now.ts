import { supabase } from '@/lib/supabase';
import { allergyAnswer } from './client-facts';
import { readStored } from './meal-draft-store';
import type { ClientNow } from './nutrition/assign';
import { fromRows, parsePointer, type MealPlanRow } from './nutrition/plan-io';
import { withinTime } from './time-limit';

type Row = Record<string, unknown>;
type Query = PromiseLike<{ data: unknown; error: { message: string } | null }>;

/** The API answers with at most 1000 rows, so a table is read in pages; the clients go a part at a time, to keep the address short. */
const PAGE = 1000;
const PART = 50;

async function readAll(page: (from: number, to: number) => Query): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await withinTime(20_000, () => page(from, from + PAGE - 1));
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as Row[]));
    if (((data ?? []) as Row[]).length < PAGE) return rows;
  }
}

async function readPart(ids: string[], coachId: string): Promise<ClientNow[]> {
  const [users, plans, answers] = await Promise.all([
    readAll((a, b) => supabase.from('users').select('id, full_name, email, active_meal_plan, profile_data').in('id', ids).order('id').range(a, b)),
    readAll((a, b) => supabase.from('meal_plans').select('user_id, meal_type, day_of_week, calories_target, diet_type, updated_at').in('user_id', ids).order('id').range(a, b)),
    // No unique key on user_id: the latest row counts, as in the client's own page.
    readAll((a, b) => supabase.from('onboarding_questionnaire').select('user_id, answers, created_at').in('user_id', ids).order('created_at', { ascending: false }).order('id').range(a, b)),
  ]);
  return users.map((user): ClientNow => {
    const id = String(user.id);
    const pointer = parsePointer(user.active_meal_plan);
    const own = plans.filter((r) => r.user_id === id) as unknown as MealPlanRow[];
    const publishedAt = own.reduce<string | null>((latest, r) => (r.updated_at && (!latest || r.updated_at > latest) ? r.updated_at : latest), null);
    const answered = answers.find((r) => r.user_id === id)?.answers;
    return {
      id,
      name: (user.full_name as string | null) || (user.email as string | null) || 'Client',
      target: pointer && { calories: pointer.calories, diet: pointer.dietType },
      plan: pointer && fromRows(own, pointer) ? { calories: pointer.calories, diet: pointer.dietType, publishedAt } : null,
      ...allergyAnswer(answered, user.profile_data as Row | null),
      hasDraft: readStored(id, coachId) !== null,
    };
  });
}

/** Someone who was chosen isn't one of the coach's clients any more. */
export class ClientGone extends Error {}

/** What the coach has to know about these clients before their plans are replaced. Fails as a whole: half the facts would look like no warnings. */
export async function fetchClientsNow(ids: string[], coachId: string): Promise<ClientNow[]> {
  const parts = Array.from({ length: Math.ceil(ids.length / PART) }, (_, i) => ids.slice(i * PART, (i + 1) * PART));
  const read = (await Promise.all(parts.map((part) => readPart(part, coachId)))).flat();
  if (read.length !== ids.length) throw new ClientGone('Some of these clients could not be read.');
  return read;
}

import { supabase } from '@/lib/supabase';
import type { MealTemplateItem, TemplateStore } from './meal-template-save';
import { withinTime } from './time-limit';

const LIMIT_MS = 20_000;

export function templateFromRow(row: Record<string, unknown>): MealTemplateItem {
  return {
    id: String(row.id), name: String(row.name ?? ''), caloriesTarget: Number(row.calories_target), dietType: String(row.diet_type ?? ''),
    coachId: (row.coach_id as string | null) ?? null, content: row.content as string, updatedAt: (row.updated_at as string | null) ?? null,
  };
}

const columns = (t: Pick<MealTemplateItem, 'name' | 'caloriesTarget' | 'dietType' | 'content'>) => ({
  name: t.name, calories_target: t.caloriesTarget, diet_type: t.dietType, content: t.content,
  updated_at: new Date().toISOString(),   // the column's default only counts for new rows, and other pages notice a change by it
});

type Answer = { data: unknown; error: { message: string; code?: string } | null };
async function rows(ask: (signal: AbortSignal) => PromiseLike<Answer>): Promise<MealTemplateItem[]> {
  const { data, error } = await withinTime(LIMIT_MS, ask);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return ((data ?? []) as Record<string, unknown>[]).map(templateFromRow);
}
const table = () => supabase.from('meal_templates');

/** public.meal_templates, for saveTemplate. Every write returns the rows it changed: row security ignores a write it refuses, without an error. */
export const templateStore: TemplateStore = {
  read: async (id) => (await rows((s) => table().select('*').eq('id', id).abortSignal(s)))[0] ?? null,
  shared: (calories, dietType) => rows((s) => table().select('*').is('coach_id', null).eq('calories_target', calories).eq('diet_type', dietType).abortSignal(s)),
  insert: async (t) => {
    const [made] = await rows((s) => table().insert({ id: t.id, coach_id: t.coachId, ...columns(t) }).select().abortSignal(s));
    if (!made) throw new Error('The template was not saved.');
    return made;
  },
  update: async (seen, values) => {
    const change = table().update(columns(values)).eq('id', seen.id);
    const same = seen.updatedAt === null ? change.is('updated_at', null) : change.eq('updated_at', seen.updatedAt);
    return (await rows((s) => same.select().abortSignal(s)))[0] ?? null;
  },
  remove: async (id) => (await rows((s) => table().delete().eq('id', id).select().abortSignal(s))).length > 0,
};

// A row of public.food_items as the builder's Food. Pure; relative imports only.
import type { DietTag, Food, FoodPortion } from './types';

const DIET_TAGS: DietTag[] = ['veg', 'egg', 'non_veg', 'vegan'];
const n = (v: unknown): number => {
  const x = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : 0;
  return Number.isFinite(x) ? x : 0;
};

function toPortion(raw: unknown): FoodPortion | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  const base = n(p.base_amount);
  if (typeof p.label !== 'string' || !p.label || base <= 0) return null;
  const out: FoodPortion = { label: p.label, base_amount: base };
  if (typeof p.plural === 'string' && p.plural) out.plural = p.plural;
  if (n(p.grams) > 0) out.grams = n(p.grams);
  if (n(p.step) > 0) out.step = n(p.step);
  return out;
}

/** Maps a food_items row to a Food, tolerating nulls, numeric strings and rows from before migration 18. */
export function foodFromRow(row: Record<string, unknown>): Food {
  let portions: unknown = row.portions;
  if (typeof portions === 'string') { try { portions = JSON.parse(portions); } catch { portions = []; } }
  const tag = row.diet_tag as DietTag;
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    serving_size: n(row.serving_size) || 100,
    serving_unit: typeof row.serving_unit === 'string' && row.serving_unit ? row.serving_unit : 'g',
    calories: n(row.calories), protein: n(row.protein), carbs: n(row.carbs), fats: n(row.fats),
    verified: row.verified === true,
    diet_tag: DIET_TAGS.includes(tag) ? tag : null,
    aliases: Array.isArray(row.aliases) ? row.aliases.filter((a): a is string => typeof a === 'string') : [],
    portions: Array.isArray(portions) ? portions.map(toPortion).filter((p): p is FoodPortion => p !== null) : [],
    coach_id: typeof row.coach_id === 'string' ? row.coach_id : null,
    hidden: row.hidden === true,
    source: typeof row.source === 'string' ? row.source : null,
  };
}

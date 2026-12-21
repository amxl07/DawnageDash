import { dietWarning } from './guards';
import type { ClientDiet, Food } from './types';
import { isMassUnit, unitOptions, type UnitOption } from './units';

export interface FoodMatch { food: Food; unit: UnitOption; quantity: number; dietWarning: string | null }

const MASS_WORDS = new Set(['g', 'gm', 'gms', 'gram', 'grams', 'ml', 'mls']);
const NUM = /^\d+(?:\.\d+)?$/;
const norm = (w: string) => {
  const k = w.toLowerCase();
  return k.length > 3 && k.endsWith('s') ? k.slice(0, -1) : k;
};
const tokens = (s: string) => s.toLowerCase().split(/[^a-z0-9.]+/).filter(Boolean);

export function parseFoodQuery(text: string): { quantity: number | null; unitWord: string | null; words: string[] } {
  const parts = text.toLowerCase().trim().split(/\s+/).filter(Boolean);
  let quantity: number | null = null;
  let unitWord: string | null = null;
  const words: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const glued = p.match(/^(\d+(?:\.\d+)?)([a-z]+)$/);
    if (quantity === null && glued) {
      quantity = Number(glued[1]);
      if (MASS_WORDS.has(glued[2])) unitWord = glued[2]; else words.push(glued[2]);
    } else if (quantity === null && NUM.test(p)) {
      quantity = Number(p);
      if (i + 1 < parts.length && MASS_WORDS.has(parts[i + 1])) { unitWord = parts[i + 1]; i++; }
    } else {
      words.push(p);
    }
  }
  return { quantity, unitWord, words };
}

// Lower number = better match.
function matchTier(food: Food, foodWords: string[]): number | null {
  const query = foodWords.join(' ');
  const name = food.name.toLowerCase();
  if (name === query) return 0;
  if (name.startsWith(query)) return 1;
  const nameWords = tokens(food.name).map(norm);
  if (foodWords.every((w) => nameWords.some((n) => n.startsWith(norm(w))))) return 2;
  const aliasWords = food.aliases.flatMap(tokens).map(norm);
  if (foodWords.every((w) => aliasWords.some((a) => a.startsWith(norm(w))))) return 3;
  return null;
}

export function searchFoods(
  foods: Food[], text: string, diet: ClientDiet,
  opts: { showAll?: boolean; limit?: number; usage?: Record<string, number> } = {},
): FoodMatch[] {
  const q = parseFoodQuery(text);
  if (q.words.length === 0) return [];
  const rows: { m: FoodMatch; tier: number; ok: boolean }[] = [];

  for (const food of foods) {
    if (food.hidden) continue;
    const warning = dietWarning(food, diet);
    if (warning && !opts.showAll) continue;
    const options = unitOptions(food);

    // A word equal to one of this food's portion labels is the unit word.
    let unit: UnitOption | undefined;
    let foodWords = q.words;
    if (!q.unitWord) {
      const idx = q.words.findIndex((w) => options.slice(1).some((o) => norm(o.label) === norm(w) || norm(o.plural) === norm(w)));
      if (idx >= 0) {
        const w = q.words[idx];
        unit = options.slice(1).find((o) => norm(o.label) === norm(w) || norm(o.plural) === norm(w));
        foodWords = q.words.filter((_, i) => i !== idx);
        if (foodWords.length === 0) foodWords = [w];
      }
    }
    const tier = matchTier(food, foodWords);
    if (tier === null) continue;

    const base = options[0];
    let quantity: number;
    if (!unit) {
      if (q.unitWord && isMassUnit(base.id)) unit = base;
      else if (q.quantity !== null && q.quantity >= 20) unit = base;
      else if (q.quantity !== null && options.length > 1) unit = options[1];
      else unit = base;
    }
    if (q.quantity !== null) quantity = q.quantity;
    else quantity = unit.step === 'mass' ? 100 : 1;
    rows.push({ m: { food, unit, quantity, dietWarning: warning }, tier, ok: !warning });
  }

  const usage = opts.usage ?? {};
  rows.sort((a, b) =>
    Number(b.m.food.verified) - Number(a.m.food.verified)
    || Number(b.ok) - Number(a.ok)
    || a.tier - b.tier
    || (usage[b.m.food.id] ?? 0) - (usage[a.m.food.id] ?? 0)
    || a.m.food.name.length - b.m.food.name.length
    || a.m.food.name.localeCompare(b.m.food.name));
  return rows.slice(0, opts.limit ?? 6).map((r) => r.m);
}

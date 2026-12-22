import type { Food } from './types';

export interface LegacyPart { text: string; name: string; quantity: number | null; unit: string | null }

const NUMBER = String.raw`\d+(?:\.\d+)?|\d+\/[1-9]\d*`;
/** Outside brackets only these count as units, so the rest of the words stay in the food's name. */
const UNITS = 'g|gms?|grams?|mls?|pcs?|pieces?|slices?|scoops?|cups?|glass(?:es)?|bowls?|katoris?|tbsp|tsp';
/** "Rice (60 g)" (the templates), "60g Rice" and "2 eggs" (what the old editor suggested), "Rice 60g". */
const FORMS: { form: RegExp; name: number; quantity: number; unit: number }[] = [
  { form: new RegExp(String.raw`^(.*?)\s*\(\s*(${NUMBER})\s*([a-zA-Z][^)]*?)?\s*\)$`), name: 1, quantity: 2, unit: 3 },
  { form: new RegExp(String.raw`^(${NUMBER})\s*(?:(${UNITS})\s)?\s*(\D.*)$`, 'i'), name: 3, quantity: 1, unit: 2 },
  { form: new RegExp(String.raw`^(.*?)[\s—–:-]+(${NUMBER})\s*(${UNITS})$`, 'i'), name: 1, quantity: 2, unit: 3 },
];

/** The parts of a written meal. An amount is read only where the text has one; it is never filled in. */
export function splitLegacyDescription(text: string): LegacyPart[] {
  return text.split(/[,\n]/).map((s) => s.trim()).filter(Boolean).map((part) => {
    for (const { form, name, quantity, unit } of FORMS) {
      const m = part.match(form);
      if (!m || !m[name]) continue;
      const [a, b] = m[quantity].split('/');
      return { text: part, name: m[name].trim(), quantity: b ? Number(a) / Number(b) : Number(a), unit: m[unit] || null };
    }
    return { text: part, name: part, quantity: null, unit: null };
  });
}

const key = (s: string) => {
  const k = s.trim().toLowerCase();
  return k.length > 3 && k.endsWith('s') ? k.slice(0, -1) : k;
};

const VALUES = ['serving_size', 'serving_unit', 'calories', 'protein', 'carbs', 'fats'] as const;

/**
 * Exact name or alias only (case-insensitive, trailing "s" tolerated). Never a partial match. The same spelling comes before a
 * plural, a food's own name before another food's alias, and a verified food before an unverified one. null when that still
 * leaves foods with different values: picking one of them would be a guess.
 */
export function suggestFood(part: Pick<LegacyPart, 'name'>, foods: Food[]): Food | null {
  const k = key(part.name);
  if (!k) return null;
  const offered = foods.filter((f) => !f.hidden);
  const spelled = part.name.trim().toLowerCase();
  const known = [
    offered.filter((f) => f.name.trim().toLowerCase() === spelled),
    offered.filter((f) => key(f.name) === k),
    offered.filter((f) => f.aliases.some((a) => key(a) === k)),
  ].find((found) => found.length > 0) ?? [];
  const best = known.some((f) => f.verified) ? known.filter((f) => f.verified) : known;
  return best.length > 0 && best.every((f) => VALUES.every((v) => f[v] === best[0][v])) ? best[0] : null;
}

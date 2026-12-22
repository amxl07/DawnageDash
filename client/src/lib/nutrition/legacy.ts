import { readNumber } from './numbers';
import type { Food } from './types';

export interface LegacyPart { text: string; name: string; quantity: number | null; unit: string | null }

const NUMBER = String.raw`\d+\/[1-9]\d*|\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:[.,]\d+)?`;
/** "1-2", "2 to 3": it says that the amount is open, so it is never read as one. */
const RANGE = `(?:${NUMBER})\\s*(?:[-–—]|to|or)\\s*(?:${NUMBER})`;
const AMOUNT = `${RANGE}|${NUMBER}`;
/** Outside brackets only these count as units, so the rest of the words stay in the food's name. */
const UNITS = 'g|gms?|grams?|mls?|pcs?|pieces?|slices?|scoops?|cups?|glass(?:es)?|bowls?|katoris?|tbsp|tsp';

interface Form { form: RegExp; name: number; quantity: number; unit: number; /** A number like this in the name makes the amount unclear. */ unclear: RegExp }
const PERCENT_ONLY = /\d(?![\d.,]*%)/;
/** "Rice (60 g)" (the templates), "60g Rice" and "2 eggs" (what the old editor suggested), "Rice 60g", "Rice 1-2". */
const FORMS: Form[] = [
  // "5 star (2 pcs)" is clear. "Milk 2 glasses (200 ml)" isn't: 200 ml each, or in all? Nor is "Rice (60 g) and Curd (100 g)".
  { form: new RegExp(`^(.*\\S)\\s*\\(\\s*(${AMOUNT})\\s*([a-z][^)]*?)?\\s*\\)$`, 'i'), name: 1, quantity: 2, unit: 3, unclear: /\S[\s:–—-]+\d+(?![\d.,]*%)|\([^)]*\d/ },
  { form: new RegExp(`^(${AMOUNT})\\s*(?:(${UNITS})\\b\\.?\\s*(?:of\\s+)?)?([a-z].*)$`, 'i'), name: 3, quantity: 1, unit: 2, unclear: PERCENT_ONLY },
  { form: new RegExp(`^(.*?[^\\d\\s:–—-])[\\s:–—-]+(?:(${AMOUNT})\\s*(${UNITS})\\.?|${RANGE})$`, 'i'), name: 1, quantity: 2, unit: 3, unclear: PERCENT_ONLY },
];
const IS_NUMBER = new RegExp(`^(?:${NUMBER})$`);

function readPart(text: string): LegacyPart {
  for (const { form, name, quantity, unit, unclear } of FORMS) {
    const m = text.match(form);
    if (!m || unclear.test(m[name])) continue;
    const said = m[quantity] ?? '';
    return { text, name: m[name].trim(), quantity: IS_NUMBER.test(said) ? readNumber(said) : null, unit: m[unit] || null };
  }
  return { text, name: text, quantity: null, unit: null };
}

/** Foods are listed with commas, semicolons, "+" or "with". Inside brackets those belong to the food: "Salad (cucumber, tomato)". */
const SEPARATOR = /(?:[,;+]|\swith\s)(?![^()]*\))/i;
/** The comma of "1,000 g" and "1,5 scoop" is part of the number, so it separates nothing. */
const IN_NUMBER = /(\d),(?=\d)/g;

/** The parts of a written meal. An amount is read only where the text clearly has one; it is never filled in. */
export function splitLegacyDescription(text: string): LegacyPart[] {
  return text.split('\n')
    .flatMap((line) => line.replace(IN_NUMBER, '$1\u0000').split(SEPARATOR))
    .map((part) => part.replace(/\u0000/g, ',').trim())
    .filter(Boolean)
    .map(readPart);
}

const AMOUNTS = new RegExp(`(?:${AMOUNT})\\s*(?:(?:${UNITS})(?![a-z])|%)?`, 'gi');
/** What to look a written food up by: its words, without brackets, amounts or any other number. */
export function searchWords(name: string): string {
  return name.replace(/\([^()]*\)/g, ' ').replace(AMOUNTS, ' ').replace(/[^a-z\s'&-]/gi, ' ').replace(/\s+/g, ' ').trim();
}

const key = (s: string) => {
  const k = s.trim().toLowerCase();
  return k.length > 3 && k.endsWith('s') ? k.slice(0, -1) : k;
};

const VALUES = ['serving_size', 'serving_unit', 'calories', 'protein', 'carbs', 'fats'] as const;

/**
 * The foods a written name means: exact name or alias only (case-insensitive, trailing "s" tolerated), never a partial match.
 * The same spelling comes before a plural, a food's own name before another food's alias, and a verified food before an
 * unverified one.
 */
export function foodsNamed(name: string, foods: Food[]): Food[] {
  const k = key(name);
  if (!k) return [];
  const offered = foods.filter((f) => !f.hidden);
  const spelled = name.trim().toLowerCase();
  const known = [
    offered.filter((f) => f.name.trim().toLowerCase() === spelled),
    offered.filter((f) => key(f.name) === k),
    offered.filter((f) => f.aliases.some((a) => key(a) === k)),
  ].find((found) => found.length > 0) ?? [];
  return known.some((f) => f.verified) ? known.filter((f) => f.verified) : known;
}

/** The food a written name means, or null when there is none, or several with different values: picking one would be a guess. */
export function suggestFood(part: Pick<LegacyPart, 'name'>, foods: Food[]): Food | null {
  const named = foodsNamed(part.name, foods);
  return named.length > 0 && named.every((f) => VALUES.every((v) => f[v] === named[0][v])) ? named[0] : null;
}

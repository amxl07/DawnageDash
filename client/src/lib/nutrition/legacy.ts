import type { Food } from './types';

export interface LegacyPart { text: string; name: string; quantity: number | null; unit: string | null }

export function splitLegacyDescription(text: string): LegacyPart[] {
  return text.split(/[,\n]/).map((s) => s.trim()).filter(Boolean).map((part) => {
    const m = part.match(/^(.*?)\s*\(\s*(\d+(?:\.\d+)?|\d+\/[1-9]\d*)\s*([a-zA-Z][^)]*?)?\s*\)$/);
    if (m && m[1]) {
      const [a, b] = m[2].split('/');
      return { text: part, name: m[1].trim(), quantity: b ? Number(a) / Number(b) : Number(a), unit: m[3] || null };
    }
    return { text: part, name: part, quantity: null, unit: null };
  });
}

const key = (s: string) => {
  const k = s.trim().toLowerCase();
  return k.length > 3 && k.endsWith('s') ? k.slice(0, -1) : k;
};

/** Exact name or alias only (case-insensitive, trailing "s" tolerated). Never a partial match. */
export function suggestFood(part: Pick<LegacyPart, 'name'>, foods: Food[]): Food | null {
  const k = key(part.name);
  if (!k) return null;
  return foods.find((f) => !f.hidden && [f.name, ...f.aliases].some((n) => key(n) === k)) ?? null;
}

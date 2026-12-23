/** One form for a word and its plural, for comparing only: "strawberries" is "strawberry", and "cookies" and "cookie" are both "cooky". */
export const singular = (w: string): string => (w.length > 3 && !w.endsWith('ss')
  ? w.replace(/ies?$/, 'y').replace(/leaves$/, 'leaf').replace(/(ch|sh|x|ss|[^aeiou]o)es$/, '$1').replace(/s$/, '') : w);

/** A part of a name that makes it another kind of food: "Rice, white, puffed" is not what "white rice" means. */
export const MADE = /^(?:puffed|dried|powder(?:ed)?|flakes|canned|frozen|pickled|candied|sweetened|glazed)\b|^(?:skin|peel)$/i;

/** USDA files these under their group: "Spices, cinnamon, ground" is cinnamon. "Crackers, wheat" isn't wheat, so not every group counts. */
const GROUP = /^(?:nuts|seeds|spices|fish|crustaceans|mollusks|beverages|leavening agents|cheese(?=, paneer)|bread(?=, (?:chappatti|naan|paratha|puri|pita|injera)\b)),\s*(?=\S)/i;
export const withoutGroup = (name: string): string => name.replace(GROUP, '');
export const nameParts = (name: string): string[] => name.split(/[,(]/).map((part) => part.trim()).filter((part) => /[a-z0-9]/i.test(part));

/**
 * Everything a USDA name calls the food. It puts the noun first, then what sets the food apart: "Rice, white, cooked" is "rice",
 * "rice white", "rice white cooked", "white rice" and "cooked rice".
 */
export function foodNames(name: string, wordsIn: (text: string) => string[]): string[] {
  return Array.from(new Set([name, withoutGroup(name)].flatMap((text) => {
    const [head = [], ...rest] = nameParts(text).map(wordsIn);
    const either = rest.length === 0 && head.length === 3 && head[1] === 'or' ? [[head[0]], [head[2]]] : [];   // "Bread, chappatti or roti"
    return [head, ...either, ...rest.map((_, i) => [head, ...rest.slice(0, i + 1)].flat()), ...rest.map((part) => [...part, ...head])].map((words) => words.join(' '));
  })));
}

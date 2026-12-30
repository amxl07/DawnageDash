/** One form for a word and its plural, for comparing only: "strawberries" is "strawberry", and "cookies" and "cookie" are both "cooky". */
export const singular = (w: string): string => (w.length > 3 && !w.endsWith('ss')
  ? w.replace(/ies?$/, 'y').replace(/leaves$/, 'leaf').replace(/(ch|sh|x|ss|[^aeiou]o)es$/, '$1').replace(/([^s])s$/, '$1') : w);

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

/** Units that measure a food out. "2 pcs" never means two of these. */
export const MEASURES = ['katori', 'bowl', 'cup', 'glass', 'plate', 'tbsp', 'tsp', 'tablespoon', 'teaspoon', 'spoon', 'ladle', 'scoop', 'handful', 'serving', 'packet', 'bottle', 'can', 'oz'];

/** What a plan has only a few grams of. */
const SPARE = new Set([
  'salt', 'peppercorn', 'turmeric', 'haldi', 'cumin', 'jeera', 'cinnamon', 'cardamom', 'elaichi', 'clove', 'nutmeg', 'mace', 'saffron', 'paprika', 'chilli', 'chili', 'chile', 'garlic', 'ginger',
  'coriander', 'cilantro', 'mint', 'basil', 'parsley', 'oregano', 'thyme', 'rosemary', 'dill', 'sage', 'fennel', 'fenugreek', 'ajwain', 'asafoetida', 'hing', 'spice', 'seasoning',
  'seed', 'husk', 'psyllium', 'isabgol', 'oil', 'ghee', 'butter', 'margarine', 'sugar', 'jaggery', 'honey', 'syrup', 'stevia', 'sweetener', 'splenda', 'vinegar', 'extract', 'yeast', 'cocoa', 'mustard',
  'ketchup', 'tamarind', 'creatine', 'gelatin', 'sprinkle',
]);
/** How such a food is sold, which is not what it is: "Ground cloves", "Oregano dried", "Sugar brown". */
const FORM = new Set(['ground', 'whole', 'raw', 'dried', 'dry', 'powder', 'powdered', 'granulated', 'crushed', 'smoked', 'fresh', 'minced', 'leaf', 'seed', 'flake', 'salted', 'unsalted', 'brown', 'white', 'cider', 'distilled', 'refined']);
const SPARE_NAMES = /\b(?:curry|onion|coffee|tea|sambar|rasam|baking) powder\b|\b(?:garam|chaat|chat|tea|chai|sambar) masala\b|\b(?:lemon|lime) juice\b|\bbaking soda\b|\b(?:black|white|cayenne|crushed red) pepper\b|\b(?:curry|bay) lea(?:f|ves)\b|\bsoy sauce\b|\bsauce,? soy\b/i;
/** From here a name says what the food is made with or comes in: "Tea with milk and sugar" is tea. */
const MADE_WITH = /\s(?:made (?:with|from)|with|in)\s|\//i;
/**
 * Foods whose number is grams when nothing else is said: "5 ghee", "2 salt". It goes by what the name ends in, because a dish is
 * often named after them: garlic naan, butter chicken, masala dosa. The whole name has to say it, and what the food is without what it's
 * made with: chai isn't sugar, and "Chili with beans" is no chili.
 */
export const byTheGram = (name: string): boolean => endsInSpare(name) && endsInSpare(name.split(MADE_WITH)[0]);
function endsInSpare(name: string): boolean {
  if (/^spices\b/i.test(name) || SPARE_NAMES.test(name)) return true;
  if (/\b(?:peanut|almond|cashew|nut) butter\b/i.test(name)) return false;
  const words = (nameParts(name)[0] ?? '').toLowerCase().split(/[^a-z]+/).filter(Boolean).map(singular);
  if (words[words.length - 1] === 'seed') return true;
  while (words.length > 1 && FORM.has(words[words.length - 1])) words.pop();
  return SPARE.has(words[words.length - 1] ?? '');
}

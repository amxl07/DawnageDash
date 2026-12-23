// Reads the core review sheet back: `ok` and `edit` approve a food, `drop` leaves it out, and an edited row wins.
import { checkFood, type DietTag } from '../../client/src/lib/nutrition/food-checks';
import { formatPortions, parsePortions } from '../food-list/portions';
import { formatAliases, parseAliases, sheetRows } from './candidate-csv';
import { REVIEW } from './map-old';
import type { Candidate } from './select';
import { MAX_NAME } from './sql';

const DIETS = ['', 'veg', 'egg', 'non_veg', 'vegan'];
const NUMBERS = ['calories', 'protein', 'carbs', 'fats'] as const;
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The food as the sheet has it. An unreadable cell is an error that names the food: a slip must not reach a meal plan. */
function fromSheet(was: Candidate, r: Record<string, string>): Candidate {
  const wrong = (what: string): never => { throw new Error(`core-review.csv, "${was.name}": ${what}`); };
  const name = r.name.trim();
  if (!name || name.length > MAX_NAME) wrong(`the name has ${name.length} characters; it needs 1 to ${MAX_NAME}`);
  const [calories, protein, carbs, fats] = NUMBERS.map((key) => {
    const text = r[key].trim();
    if (!/^\d+(\.\d+)?$/.test(text)) wrong(`${key} is "${text}", not a number`);
    return key === 'calories' ? Math.round(Number(text)) : Math.round(Number(text) * 10) / 10;
  });
  const diet = r.diet_tag.trim();
  if (!DIETS.includes(diet)) wrong(`the diet tag is "${diet}"; it has to be veg, egg, non_veg, vegan or empty`);
  const aliases = parseAliases(r.aliases);
  let portions: Candidate['portions'] = [];
  try { portions = parsePortions(r.portions); } catch (error) { wrong((error as Error).message); }
  return {
    ...was, name, calories, protein, carbs, fats, portions, category: r.category.trim() || null, diet_tag: (diet || null) as DietTag | null,
    // The USDA name of a renamed food stays searchable.
    aliases: sameName(name, was.name) || aliases.some((a) => sameName(a, was.name)) ? aliases : [...aliases, was.name],
  };
}

const changes = (a: Candidate, b: Candidate): string[] => [
  ...(['name', 'category', 'diet_tag', ...NUMBERS] as const).filter((key) => a[key] !== b[key]),
  ...(formatAliases(a.aliases) !== formatAliases(b.aliases) ? ['aliases'] : []),
  ...(formatPortions(a.portions) !== formatPortions(b.portions) ? ['portions'] : []),
];

export function applyReview(candidates: Candidate[], sheet: string): { rows: Candidate[]; notes: string[]; reviewed: number } {
  const bySource = new Map(candidates.map((c) => [c.source, c]));
  const notes: string[] = [];
  const dropped = new Set<string>();
  let reviewed = 0;
  const listed = new Set<string>();
  for (const r of sheetRows('core-review.csv', sheet, REVIEW)) {
    const source = r.source.trim();
    listed.add(source);
    const was = bySource.get(source);
    if (!was) throw new Error(`core-review.csv has "${r.name}" (${source}), which is no longer in candidates.csv: run map-old.ts again for a new sheet`);
    const answer = r.review.trim().toLowerCase();
    if (!['', 'ok', 'edit', 'drop'].includes(answer)) throw new Error(`core-review.csv, "${was.name}": the review is "${r.review}"; it has to be ok, edit, drop or empty`);
    if (answer) reviewed += 1;
    if (answer === 'drop') { dropped.add(source); continue; }
    if (answer === 'edit') {
      const now = fromSheet(was, r);
      const flags = checkFood({ ...now, serving_size: 100, serving_unit: 'g' });
      if (flags.length) notes.push(`${now.name}: approved, but the numbers still don't add up (${flags.join(', ')}).`);
      bySource.set(source, { ...now, verified: true });
    } else {
      const changed = changes(was, fromSheet(was, r));
      // A recipe's numbers come from its file, which may have changed since the sheet was written.
      if (changed.length && answer === 'ok' && !source.startsWith('dawnage-recipe:')) {
        throw new Error(`core-review.csv, "${was.name}": the review says ok, but these differ from the list: ${changed.join(', ')}. Write edit to use the sheet's values.`);
      }
      if (changed.length) notes.push(`${was.name}: ${changed.join(', ')} changed in the sheet but not marked edit, so the list's values are used.`);
      if (answer === 'ok') bySource.set(source, { ...was, verified: true });
    }
    if (answer && was.flags.includes('draft_recipe')) {
      bySource.set(source, { ...bySource.get(source)!, verified: false });
      notes.push(`${was.name}: its recipe is still a draft, so it isn't verified. Set "status": "approved" in data/food-import/recipes, then build again.`);
    }
  }
  const gone = candidates.filter((c) => c.core && !listed.has(c.source));
  if (gone.length) notes.push(`${gone.map((c) => c.name).join(', ')}: no longer in core-review.csv, so imported as the list has them. To leave a food out, keep its row and write drop.`);
  const rows = candidates.filter((c) => !dropped.has(c.source)).map((c) => bySource.get(c.source)!);
  const names = new Set<string>();
  for (const { name } of rows) {
    if (names.has(name.toLowerCase())) notes.push(`${name}: two foods have this name now.`);
    names.add(name.toLowerCase());
  }
  return { rows, notes, reviewed };
}

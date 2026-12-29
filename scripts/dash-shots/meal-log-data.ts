/** A made-up week of logged meals of Asha's (14 to 20 December, a Saturday morning), and drawings in the place of photos. */
import type { MealItem } from '../../client/src/lib/nutrition/types';
import type { MealLog, PlannedMeal, TypedFood } from '../../shared/meal-log';
import { mealPhotoPath } from '../../shared/meal-photos';
import { ASHA_ID, COACH_ID, TABLES, type Row } from './fixtures';

type Meal = MealLog['meal_type'];
const id = (n: number) => `00000000-0000-4000-8024-${String(n).padStart(12, '0')}`;
/** Asha's plan as her phone copies it. */
export const plannedMeal = (meal: Meal, over: Partial<PlannedMeal> = {}): PlannedMeal => {
  const row = TABLES.meal_plans.find((r) => r.user_id === ASHA_ID && r.meal_type === meal)! as unknown as PlannedMeal;
  return { description: row.description, calories: row.calories, protein: row.protein, carbs: row.carbs, fats: row.fats, items: null, day: { meals: 5, calories: 1600, protein: 141 }, ...over };
};
export const typed = (name: string, calories: number, protein: number | null = null, over: Partial<TypedFood> = {}): TypedFood => ({ typed: true, name, calories, protein, carbs: null, fats: null, ...over });
export const listed = (food_name: string, quantity: number, unit: string, unit_base_amount: number, per100: [number, number, number, number], over: Partial<MealItem> = {}): MealItem => ({
  food_id: `food-${food_name}`, food_name, quantity, unit, unit_base_amount, base: { serving_size: 100, serving_unit: 'g', calories: per100[0], protein: per100[1], carbs: per100[2], fats: per100[3] }, ...over,
});

let n = 0;
/** One meal at an hour of its day, as planned unless told otherwise. */
export const mealLog = (date: string, meal: Meal, time: string, over: Partial<MealLog> & { photo?: string | null | true } = {}): MealLog & Row => {
  n += 1;
  const planned = meal === 'Extra' ? null : plannedMeal(meal);
  const at = `${date}T${time}:00+05:30`;
  const { photo, ...rest } = over;
  const eaten = rest.status === 'skipped' || rest.status === 'other' || meal === 'Extra' ? null : planned;
  return {
    id: id(n), user_id: ASHA_ID, date, meal_type: meal, status: meal === 'Extra' ? 'other' : 'as_planned', planned, items: null,
    calories: eaten?.calories ?? null, protein: eaten?.protein ?? null, carbs: eaten?.carbs ?? null, fats: eaten?.fats ?? null,
    photo_removed_at: null, note: null, created_at: at, updated_at: at, ...rest,
    photo: photo === true ? mealPhotoPath(ASHA_ID, date, meal, 'webp', Date.parse(at)) : photo ?? null,
  };
};

const DAL_RICE = [listed('Rice, white, cooked', 1, 'cup', 158, [130, 2.7, 28.2, 0.3]), listed('Dal, cooked', 1, 'katori', 150, [102, 6.8, 16, 1.2]), listed('Curd', 100, 'g', 1, [61, 3.5, 4.7, 3.3])];
/** Tuesday: something else than planned, with a typed food, a note and a photo. */
export const DOSA: MealLog & Row = mealLog('2026-12-15', 'Lunch', '13:40', {
  status: 'other', items: [typed('Masala dosa', 540, 11), typed('Coconut chutney', 90), listed('Sambar', 1, 'katori', 150, [56, 2.6, 8, 1.4])],
  calories: 714, protein: null, carbs: null, fats: null, photo: true, note: 'Team lunch at the office canteen. No rice and dal there today.',
});
/** Thursday: a photo of each of its six meals. */
const THURSDAY: (MealLog & Row)[] = [
  mealLog('2026-12-17', 'Breakfast', '08:15', { photo: true }),
  mealLog('2026-12-17', 'Mid Morning Snack', '11:05', { photo: true }),
  mealLog('2026-12-17', 'Lunch', '13:20', { status: 'other', items: DAL_RICE, calories: 419, protein: 18, carbs: 73.3, fats: 5.6, photo: true }),
  mealLog('2026-12-17', 'Evening Snack', '17:10', { status: 'other', photo: true, note: 'Roasted chana from the stall, a paper cone of it.' }),
  mealLog('2026-12-17', 'Dinner', '20:30', { photo: true }),
  mealLog('2026-12-17', 'Extra', '21:45', { items: [typed('Birthday cake, small slice', 260, 3)], calories: 260, protein: 3, photo: true, note: 'My sister’s birthday.' }),
];
export const MEAL_WEEK: (MealLog & Row)[] = [
  mealLog('2026-12-14', 'Breakfast', '08:05', { photo: true }),
  mealLog('2026-12-14', 'Mid Morning Snack', '11:00'),
  mealLog('2026-12-14', 'Lunch', '13:15', { status: 'other', items: DAL_RICE.slice(0, 2), calories: 358, protein: 14.5, carbs: 68.6, fats: 2.3 }),
  mealLog('2026-12-14', 'Evening Snack', '17:30'),
  mealLog('2026-12-14', 'Dinner', '20:10', { photo: true }),
  mealLog('2026-12-15', 'Breakfast', '08:20'),
  DOSA,
  mealLog('2026-12-15', 'Dinner', '21:00', { status: 'skipped' }),
  ...THURSDAY,
  mealLog('2026-12-18', 'Breakfast', '08:10', { photo: true }),
  mealLog('2026-12-18', 'Lunch', '13:05'),
  mealLog('2026-12-18', 'Evening Snack', '17:20', { status: 'other', items: [typed('Protein bar', 215, 20)], calories: 215, protein: 20 }),
  mealLog('2026-12-18', 'Dinner', '20:40', { photo: true }),
  mealLog('2026-12-19', 'Breakfast', '08:30', { photo: true, note: 'Two slices, and tomatoes on top.' }),
];
export const mealOf = (date: string, meal: Meal): MealLog & Row => MEAL_WEEK.find((log) => log.date === date && log.meal_type === meal)!;
export const replyTo = (log: MealLog, over: Row = {}): Row => ({
  meal_log_id: log.id, client_id: log.user_id, coach_id: COACH_ID, liked: false, body: 'Dosa is fine once a week. Take the sambar with it.', created_at: '2026-12-15T16:00:00+05:30', updated_at: '2026-12-15T16:00:00+05:30', ...over,
});

/** Food on a plate, drawn: nobody's lunch. Tall for lunch and dinner and wide for the others, so that a square crop shows. */
export function mealPicture(path: string): string {
  const meal = path.split('/').at(-1)!.replace(/_[0-9]+\..*$/, '');
  const tall = meal === 'lunch' || meal === 'dinner';
  const [w, h] = tall ? [600, 800] : [800, 600];
  const food: Record<string, string> = {
    breakfast: '<rect x="-150" y="-110" width="150" height="130" rx="22" fill="#c98f4e"/><rect x="-136" y="-96" width="122" height="102" rx="14" fill="#e9c58c"/><ellipse cx="70" cy="-40" rx="86" ry="72" fill="#fffdf5"/><circle cx="74" cy="-42" r="32" fill="#f5b52e"/><circle cx="-70" cy="92" r="40" fill="#d8452f"/><circle cx="6" cy="112" r="36" fill="#d8452f"/><circle cx="84" cy="88" r="34" fill="#e2553c"/>',
    mid_morning_snack: '<path d="M-90 40c-50-90 0-160 60-130 60-30 110 40 60 130-30 50-90 50-120 0z" fill="#c8323a"/><path d="M-28-92c4-30 20-46 44-50" stroke="#5b3a22" stroke-width="12" fill="none"/><rect x="66" y="-70" width="78" height="170" rx="14" fill="#efe3d0"/><rect x="74" y="-30" width="62" height="122" rx="8" fill="#b98a5e"/>',
    lunch: '<path d="M-150 10a150 120 0 0 1 170-118l-20 130z" fill="#fbf7ec"/><circle cx="84" cy="-50" r="66" fill="#8a5a2b"/><circle cx="84" cy="-50" r="54" fill="#e0a52d"/><circle cx="60" cy="86" r="58" fill="#cfd8dc"/><circle cx="60" cy="86" r="47" fill="#ffffff"/><path d="M-130 60c30 60 90 80 130 60l-40-70z" fill="#5f9c45"/>',
    evening_snack: '<circle cx="0" cy="0" r="120" fill="#b98052"/><circle cx="0" cy="0" r="102" fill="#ead2ac"/><g fill="#a86f34"><circle cx="-40" cy="-30" r="16"/><circle cx="6" cy="-52" r="16"/><circle cx="46" cy="-18" r="16"/><circle cx="-54" cy="20" r="16"/><circle cx="-6" cy="4" r="16"/><circle cx="38" cy="34" r="16"/><circle cx="-18" cy="52" r="16"/></g>',
    dinner: '<circle cx="-46" cy="-46" r="92" fill="#dcb074"/><circle cx="-26" cy="-26" r="92" fill="#e8c48b"/><g fill="#b98345"><circle cx="-60" cy="-40" r="10"/><circle cx="-10" cy="-62" r="8"/><circle cx="0" cy="0" r="11"/></g><circle cx="92" cy="74" r="62" fill="#7a4a22"/><circle cx="92" cy="74" r="50" fill="#6d9b3e"/><path d="M-120 96c50 30 100 30 130 8l-20-36z" fill="#fff7e0"/>',
    extra: '<path d="M-120 70l210-110 30 60v70h-240z" fill="#f3d9c2"/><path d="M-120 70l210-110 30 60-240 60z" fill="#d9799a"/><rect x="-120" y="84" width="240" height="14" fill="#a8562f"/><circle cx="60" cy="-36" r="16" fill="#c5203e"/>',
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="#8b6a4f"/><path d="M0 ${h * 0.2}h${w}M0 ${h * 0.55}h${w}M0 ${h * 0.86}h${w}" stroke="#7a5b43" stroke-width="6"/><g transform="translate(${w / 2} ${h / 2}) scale(1.2)"><circle r="212" fill="#e6e6e2"/><circle r="186" fill="#f8f8f5"/>${food[meal] ?? ''}</g></svg>`;
}

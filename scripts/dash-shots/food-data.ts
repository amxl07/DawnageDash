/** Extra rows of the food list for the Food list page: a coach's own, another coach's, ones that fail a check, and a hidden one. */
import { COACH_ID, type Row } from './fixtures';

const food = (n: number, name: string, [calories, protein, carbs, fats]: (number | null)[], over: Row = {}): Row => ({
  id: `00000000-0000-4000-a000-${String(n).padStart(12, '0')}`, name, serving_size: 100, serving_unit: 'g', calories, protein, carbs, fats,
  verified: false, diet_tag: 'veg', aliases: [], category: null, portions: [], coach_id: null, source: 'seed', hidden: false, ...over,
});

export const EXTRA_FOODS: Row[] = [
  food(1, 'Besan chilla', [190, 9.5, 24, 6], { coach_id: COACH_ID, source: null, verified: true, aliases: ['cheela'], portions: [{ label: 'chilla', base_amount: 60, grams: 60 }] }),
  food(2, 'Ragi ladoo', [410, 7, 60, 16], { coach_id: COACH_ID, source: null }),
  food(3, 'Paneer tikka', [240, 18, 6, 16], { coach_id: 'another-coach', source: null }),
  food(4, 'Mystery bar', [300, 25, 50, 13.3]),
  food(5, 'Blank bar', [null, 4, 10, 2], { diet_tag: null }),
  food(6, 'Old poha', [130, 2.6, 25, 2], { hidden: true }),
  food(7, 'Soaked poha', [130, 2.6, 25, 2], { source: 'indb:FICTIONAL', portions: [{ label: 'katori', base_amount: 150, grams: 150 }] }),
  food(8, 'Twin dal', [118, 7, 20, 1]),
  food(9, 'Twin dal', [120, 7, 20, 1.2], { source: 'usda-fdc:000' }),
];

export const addFoods = (tables: Record<string, Row[]>) => { tables.food_items = [...tables.food_items, ...EXTRA_FOODS.map((f) => ({ ...f }))]; };

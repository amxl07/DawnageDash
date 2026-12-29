import type { Meal } from '@/hooks/usePlans';
import { summarizeMeals } from './nutrition-model';

const meal = (values: Partial<Meal>): Meal => ({ meal_type: 'Breakfast', description: null, calories: null, protein: null, carbs: null, fats: null, items: null, ...values });

it('totals each nutrient and marks it complete only when every meal lists it', () => {
  const s = summarizeMeals([meal({ calories: 480, protein: 35 }), meal({ calories: 620, protein: null })], 2100);
  expect(s.calories).toEqual({ total: 1100, listed: 2, complete: true });
  expect(s.protein).toEqual({ total: 35, listed: 1, complete: false });
});

it('compares with the target only when every meal lists calories', () => {
  expect(summarizeMeals([meal({ calories: 2000 })], 2100).difference).toBe(-100);
  expect(summarizeMeals([meal({ calories: null })], 2100)).toMatchObject({ difference: null, missingCalories: 1 });
});

it('has no difference without a listed target, and treats no meals as nothing listed', () => {
  expect(summarizeMeals([meal({ calories: 2000 })], Number.NaN).difference).toBeNull();
  expect(summarizeMeals([], 2100)).toMatchObject({ calories: { total: 0, listed: 0, complete: false }, missingCalories: 0, difference: null });
});

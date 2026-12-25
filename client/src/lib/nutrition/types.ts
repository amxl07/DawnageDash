// Pure types for the meal plan builder. Relative imports only so `tsx --test` can run it.
export type DietTag = 'veg' | 'egg' | 'non_veg' | 'vegan';
export type ClientDiet = 'Vegetarian' | 'Eggetarian' | 'Non-Vegetarian';
export type MealKey = 'breakfast' | 'mid_morning_snack' | 'lunch' | 'evening_snack' | 'dinner';

export const MEAL_TYPES: Record<MealKey, 'Breakfast' | 'Mid Morning Snack' | 'Lunch' | 'Evening Snack' | 'Dinner'> = {
  breakfast: 'Breakfast',
  mid_morning_snack: 'Mid Morning Snack',
  lunch: 'Lunch',
  evening_snack: 'Evening Snack',
  dinner: 'Dinner',
};
export const MEAL_KEYS: MealKey[] = ['breakfast', 'mid_morning_snack', 'lunch', 'evening_snack', 'dinner'];

export interface Nutrients { calories: number; protein: number; carbs: number; fats: number }
export interface FoodPortion { label: string; plural?: string; base_amount: number; grams?: number; step?: number }
export type FoodNumber = 'serving_size' | 'calories' | 'protein' | 'carbs' | 'fats';
export interface Food {
  id: string; name: string; serving_size: number; serving_unit: string;
  calories: number; protein: number; carbs: number; fats: number;
  verified: boolean; diet_tag: DietTag | null; aliases: string[]; portions: FoodPortion[];
  coach_id: string | null; hidden?: boolean;
  /** Where the values come from: "usda-fdc:<id>", "indb:<code>", "dawnage-recipe:<name>". Empty for the older foods and a coach's own. */
  source?: string | null;
  /** The numbers the row doesn't have, which are 0 (serving size: 100) above. Absent when it has them all. */
  missing?: FoodNumber[];
}
export interface MealItem {
  food_id: string; food_name: string; quantity: number; unit: string; unit_plural?: string; unit_base_amount: number;
  unit_grams?: number;
  /** Rounding step of a countable unit (mass units always use 5). Optional; defaults to 0.5. */
  unit_step?: number;
  locked?: boolean;
  base: { serving_size: number; serving_unit: string } & Nutrients;
}
/** A written meal exactly as saved. A number is null when the row never listed it (the phone shows "not listed"). */
export interface LegacyMeal { description: string; calories: number | null; protein: number | null; carbs: number | null; fats: number | null }
export interface Meal { key: MealKey; title: string; items: MealItem[]; legacy?: LegacyMeal }
export interface Targets { calories: number; protein: number | null; carbs: number | null; fats: number | null }
export interface MealPlanDraft { dietType: ClientDiet; targets: Targets; meals: Meal[] }

/** One row passed to the save_meal_plan function (Task 9). */
export interface SaveMealRow {
  meal_type: (typeof MEAL_TYPES)[MealKey];
  description: string;
  calories: number | null; protein: number | null; carbs: number | null; fats: number | null;
  items: MealItem[] | null;
}

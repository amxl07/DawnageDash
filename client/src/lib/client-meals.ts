// A client's own meal plan rows, for the page where they read them. Relative imports only, so it can be tested.

export interface ClientMeal {
  id?: string;
  name: string;
  /** null: nobody wrote it down. That is not 0. */
  calories: number | null; protein: number | null; carbs: number | null; fats: number | null;
}
export type MealSlot = 'breakfast' | 'mid_morning_snack' | 'lunch' | 'evening_snack' | 'dinner';
export type DayMealPlan = Record<MealSlot, ClientMeal>;

interface Row { id?: string; meal_type?: string | null; day_of_week?: string | null; description?: string | null; calories?: unknown; protein?: unknown; carbs?: unknown; fats?: unknown }

/** The columns are numbers or text. */
const amount = (v: unknown): number | null => { const n = typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v) : NaN; return Number.isFinite(n) ? n : null; };

export function clientMeals(rows: Row[]): DayMealPlan {
  const meal = (type: string): ClientMeal => {
    const on = (day: string) => rows.find((r) => r.meal_type === type && r.day_of_week === day);
    const row = on('Daily') ?? on('Monday');
    return { id: row?.id ?? `new-${type}`, name: row?.description ?? '', calories: amount(row?.calories), protein: amount(row?.protein), carbs: amount(row?.carbs), fats: amount(row?.fats) };
  };
  return { breakfast: meal('Breakfast'), mid_morning_snack: meal('Mid Morning Snack'), lunch: meal('Lunch'), evening_snack: meal('Evening Snack'), dinner: meal('Dinner') };
}

/**
 * In a browser everything that two pages import is loaded before the first screen. Nutrition and the page of a meal share the food list and
 * its search, so they get them from here, after the first screen. It is one file: the page is here at once when it is opened from Nutrition.
 */
type MealFile = typeof import('./MealScreen');
/** Once it is here it stays. */
let here: MealFile | null = null;
export const mealFileHere = () => here;

/** Fails when the file doesn't come. Then the next one who needs it asks for it anew. */
export async function loadMealFile(): Promise<MealFile> {
  here ??= await import('./MealScreen');
  return here;
}

/** The small file behind the address /meal, which the router would only ask for when somebody goes there. */
export const loadMealRoute = (): Promise<unknown> => import('../../../../app/(app)/meal');

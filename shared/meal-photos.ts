/** Where the photos of logged meals are kept, for both apps. The database accepts no other names (migration 24). */
import { LOGGED_MEALS, type LoggedMealType } from './meal-log';
import { validDate } from './progress-photos';

export const MEAL_PHOTO_BUCKET = 'meal_photos';
/** So many days after the meal its photo is deleted. The foods and numbers stay. */
export const MEAL_PHOTO_DAYS = 60;

const word = (meal: LoggedMealType) => meal.toLowerCase().replaceAll(' ', '_');
const FILE = new RegExp(`^(?:${LOGGED_MEALS.map(word).join('|')})_[0-9]+\\.(?:jpg|webp)$`);
const OWNER = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** `{client}/{day}/lunch_1766912345678.webp`. The time makes it new for each photo: one that is there is never replaced. */
export function mealPhotoPath(ownerId: string, date: string, meal: LoggedMealType, type: 'jpg' | 'webp', at: number = Date.now()): string {
  const path = `${ownerId}/${date}/${word(meal)}_${at}.${type}`;
  if (!isMealPhotoPath(path, ownerId)) throw new Error('This can’t be the place of a meal photo.');
  return path;
}

export function isMealPhotoPath(path: string, ownerId: string): boolean {
  if (typeof path !== 'string') return false;
  const [owner, date, file, ...more] = path.split('/');
  return more.length === 0 && file !== undefined && owner === ownerId && OWNER.test(owner) && validDate(date) && FILE.test(file);
}

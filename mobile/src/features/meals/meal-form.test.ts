import { cookingOil, eatenAmounts } from '../../../../shared/meal-log';
import { convertQuantity, itemUnitOptions, parseQuantity } from '../../../../shared/nutrition/units';
import { listFood } from './foodFixture';
import { food, mealLog, otherMeal, plannedMeal, planMeal, typedFood } from './mealFixture';
import { changedWithin, cutTo, limitWhenFull, plannedFoods, readMealForm, readTypedFood, startForm, withPhotoOfNow, type MealForm, type TypedFields } from './meal-form';
import type { ShownMeal } from './useMeals';

const PHOTO = { path: 'made-up/lunch_1.webp', uri: 'file:///lunch_1.webp' };
const shown = (change: Partial<ShownMeal> = {}): ShownMeal => ({ ...mealLog(), delivery: 'synced', ...change });
const EMPTY: MealForm = { foods: [], oil: null, noOil: false, photo: null, note: '' };
const form = (change: Partial<MealForm> = {}): MealForm => ({ ...EMPTY, foods: [food()], ...change });
const UNKNOWN = { calories: null, protein: null, carbs: null, fats: null };
/** So much of a food that has this in 100 g. */
const much = (quantity: number, base: Partial<ReturnType<typeof food>['base']>) => food({ quantity, base: { ...food().base, ...base } });

describe('startForm', () => {
  const lunch = planMeal('Lunch');

  it('nothing logged: the foods of the plan, and nothing is said about oil', () => {
    expect(startForm(lunch, null)).toEqual({ ...EMPTY, foods: [food()] });
  });

  it.each([['a plan written as text', planMeal('Breakfast')], ['no plan', null]])('nothing logged, and %s: nothing', (_name, plan) => {
    expect(startForm(plan, null)).toEqual(EMPTY);
  });

  it('a food of the plan that a logged meal can’t hold: the list starts empty, so that none is missing without a word', () => {
    expect(startForm({ ...lunch, items: [food(), food({ quantity: 0 })] }, null)).toEqual(EMPTY);
  });

  it('something else was logged: its foods, with the oil in its own place, its photo and its note', () => {
    const log = shown({ ...otherMeal(), items: [food(), cookingOil('tbsp', 2), typedFood()], photo: PHOTO.path, note: 'At a wedding' });
    expect(startForm(lunch, log)).toEqual({ foods: [food(), typedFood()], oil: cookingOil('tbsp', 2), noOil: false, photo: { path: PHOTO.path }, note: 'At a wedding' });
  });

  it('only a photo was logged: no food, because nobody said that the plan was eaten', () => {
    expect(startForm(lunch, shown({ status: 'other', items: null, photo: PHOTO.path }))).toEqual({ ...EMPTY, photo: { path: PHOTO.path } });
  });

  it('a photo that is gone from this device isn’t kept', () => {
    expect(startForm(null, shown({ status: 'other', items: null, photo: PHOTO.path, delivery: 'blocked', photoGone: true }))).toEqual(EMPTY);
  });

  it.each(['as_planned', 'skipped'] as const)('it was logged as %s: the foods that were planned then, not those of a newer plan', (status) => {
    const then = food({ food_name: 'Millet', quantity: 90 });
    expect(startForm(lunch, shown({ status, planned: plannedMeal({ description: 'Millet', items: [then] }) })).foods).toEqual([then]);
    expect(startForm(lunch, shown({ status, planned: plannedMeal({ description: 'Whatever you like', items: null }) })).foods).toEqual([]);
  });

  it('without a signal the copy has lost its foods: those of the plan, when it is still the same meal', () => {
    const log = shown({ planned: plannedMeal({ description: lunch.description, items: null }) });
    expect(startForm(lunch, log).foods).toEqual([food()]);
    expect(plannedFoods({ ...lunch, description: 'Something newer' }, log)).toBeNull();
  });
});

describe('readMealForm', () => {
  it('the foods and what they come to', () => {
    expect(readMealForm(form({ foods: [food(), typedFood()] }))).toEqual({ ok: true, items: [food(), typedFood()], amounts: { calories: 515, protein: 28.1, carbs: 54, fats: 18.5 } });
  });

  it('40 g of a food that is measured in cups', () => {
    const list = listFood('Poha', { serving_unit: 'g', portions: [{ label: 'cup', plural: 'cups', base_amount: 160 }], calories: 110, protein: 2.5, carbs: 23, fats: 1 });
    const cup = food({ food_id: 'Poha', food_name: 'Poha', quantity: 1, unit: 'cup', unit_plural: 'cups', unit_base_amount: 160, unit_step: 0.5, base: { serving_size: 100, serving_unit: 'g', calories: 110, protein: 2.5, carbs: 23, fats: 1 } });
    const grams = { ...convertQuantity(cup, itemUnitOptions(cup, list).find(({ id }) => id === 'g')!), quantity: parseQuantity('40')! };
    expect(readMealForm(form({ foods: [cup] }))).toMatchObject({ amounts: { calories: 176 } });
    expect(readMealForm(form({ foods: [grams] }))).toMatchObject({ items: [{ quantity: 40, unit: 'g' }], amounts: { calories: 44, protein: 1, carbs: 9.2, fats: 0.4 } });
  });

  it('a typed food without macros makes the meal’s protein unknown, not 0', () => {
    expect(readMealForm(form({ foods: [food(), typedFood({ protein: null, carbs: null, fats: null })] }))).toMatchObject({ amounts: { calories: 515, protein: null, carbs: null, fats: null } });
  });

  it('oil is one of the foods, and is in the sum', () => {
    expect(readMealForm(form({ oil: cookingOil('tsp', 1) }))).toEqual({ ok: true, items: [food(), cookingOil('tsp', 1)], amounts: { calories: 234.8, protein: 4.1, carbs: 42, fats: 5 } });
  });

  it('no oil adds nothing', () => {
    expect(readMealForm(form({ noOil: true }))).toEqual(readMealForm(form()));
  });

  it('only a photo: no foods, and no numbers', () => {
    expect(readMealForm({ ...EMPTY, photo: PHOTO })).toEqual({ ok: true, items: null, amounts: UNKNOWN });
  });

  it('a photo of food and a spoon of oil: the oil alone isn’t what the meal had', () => {
    expect(readMealForm({ ...EMPTY, photo: PHOTO, oil: cookingOil('tbsp', 1) })).toEqual({ ok: true, items: null, amounts: UNKNOWN });
  });

  it.each([['nothing', EMPTY], ['a note', { ...EMPTY, note: 'Lunch with friends' }], ['oil', { ...EMPTY, oil: cookingOil('tsp', 1) }]])('%s isn’t a meal', (_name, empty) => {
    expect(readMealForm(empty)).toEqual({ ok: false, problem: 'Add a food or a photo.' });
  });

  it('40 foods, and not the 41st. Oil is one of them', () => {
    const forty = Array.from({ length: 40 }, () => food({ quantity: 5 }));
    const tooMany = { ok: false, problem: 'That’s more than 40 foods. Take some out.' };
    expect(readMealForm(form({ foods: forty }))).toMatchObject({ ok: true });
    expect(readMealForm(form({ foods: [...forty, food()] }))).toEqual(tooMany);
    expect(readMealForm(form({ foods: forty, oil: cookingOil('tsp', 1) }))).toEqual(tooMany);
  });

  it.each([
    [{ calories: 20_000 }, null], [{ calories: 20_000.1 }, 'That’s more than 20,000 kcal. Check the amounts.'],
    [{ protein: 2000 }, null], [{ protein: 2000.1 }, 'That’s more than 2,000 g of protein. Check the amounts.'],
    [{ carbs: 2000.1 }, 'That’s more than 2,000 g of carbs. Check the amounts.'], [{ fats: 2000.1 }, 'That’s more than 2,000 g of fat. Check the amounts.'],
  ])('a sum of %j', (sum, problem) => {
    const read = readMealForm(form({ foods: [much(100, { calories: 0, protein: 0, carbs: 0, fats: 0, ...sum })] }));
    expect(read).toEqual(problem ? { ok: false, problem } : expect.objectContaining({ ok: true, amounts: expect.objectContaining(sum) }));
  });

  it('the calories are said first', () => {
    expect(readMealForm(form({ foods: [much(9999, { calories: 884, fats: 100 })] }))).toEqual({ ok: false, problem: 'That’s more than 20,000 kcal. Check the amounts.' });
  });
});

describe('withPhotoOfNow', () => {
  const [older, newer] = [form({ photo: { path: 'made-up/lunch_0.webp' } }), 'made-up/lunch_2.webp'];

  it('the photo of the logged meal is the one that it has now, also when it was changed or removed on another device', () => {
    expect(withPhotoOfNow(older, shown({ photo: newer })).photo).toEqual({ path: newer });
    expect(withPhotoOfNow(older, shown({ photo: null })).photo).toBeNull();
    expect(withPhotoOfNow(older, shown({ photo: newer, photoGone: true })).photo).toBeNull();
  });

  it('one that was just chosen stays, and so does it that there is none', () => {
    expect(withPhotoOfNow(form({ photo: PHOTO }), shown({ photo: newer })).photo).toEqual(PHOTO);
    expect(withPhotoOfNow(form(), shown({ photo: newer })).photo).toBeNull();
  });

  it('the meal was taken back on another device, and its photo with it', () => {
    expect(withPhotoOfNow(older, null).photo).toBeNull();
    expect(withPhotoOfNow(form({ photo: PHOTO }), null).photo).toEqual(PHOTO);
  });

  it('while nobody knows the logged meal, nothing is taken away', () => {
    expect(withPhotoOfNow(older, undefined)).toBe(older);
  });
});

describe('cutTo', () => {
  it('counts a letter as the database does, and never halves one', () => {
    expect(cutTo(80, 'x'.repeat(100))).toBe('x'.repeat(80));
    expect(cutTo(80, '🍛'.repeat(80))).toBe('🍛'.repeat(80));
    expect(cutTo(80, `${'x'.repeat(79)}🍛🍛`)).toBe(`${'x'.repeat(79)}🍛`);
    expect(cutTo(80, 'Dal')).toBe('Dal');
  });
});

describe('changedWithin', () => {
  it('there is room: what was typed', () => {
    expect(changedWithin(10, 'Dal', 'Dal rice')).toBe('Dal rice');
    expect(changedWithin(10, 'Dal and rice', '')).toBe('');
  });

  it.each([['at the end', 'abcdeX'], ['in the middle', 'abXcde'], ['at the start', 'Xabcde']])('a full text takes no new letter %s, and loses none', (_where, after) => {
    expect(changedWithin(5, 'abcde', after)).toBe('abcde');
  });

  it('of what is pasted there is as much as there is room for; what was there stays', () => {
    expect(changedWithin(5, '', 'abcdefgh')).toBe('abcde');
    expect(changedWithin(5, 'abc', 'abXYZc')).toBe('abXYc');
    expect(changedWithin(5, 'abcde', 'vwxyzz')).toBe('vwxyz');   // in the place of all that was there
  });

  it('words that are pasted in between keep their distance to those after them', () => {
    expect(changedWithin(15, 'Dal and rice', 'Dal makhani and rice')).toBe('Dal ma and rice');
  });

  it('what is pasted at the end is cut there, also when it ends like what was there', () => {
    expect(changedWithin(12, 'Dal', 'Dal and more dal')).toBe('Dal and more');
  });

  it('a longer word in the place of another one takes nothing from the end', () => {
    expect(changedWithin(12, 'teh dal rice', 'there dal rice')).toBe('the dal rice');
  });

  it('counts a letter as the database does, and never halves one', () => {
    expect(changedWithin(3, '🍛🍚🍛', '🍛🍛🍚🍛')).toBe('🍛🍚🍛');
    expect(changedWithin(3, 'a🍚', 'a🍛🍛🍚')).toBe('a🍛🍚');
  });
});

describe('limitWhenFull', () => {
  it('the field itself refuses once there is no room, and until then counts nothing', () => {
    expect(limitWhenFull(3, 'ab')).toBeUndefined();
    expect(limitWhenFull(3, '🍛🍛')).toBeUndefined();
    expect(limitWhenFull(3, 'abc')).toBe(3);
    expect(limitWhenFull(3, '🍛🍛a')).toBe(5);
  });
});

describe('readTypedFood', () => {
  const fields = (change: Partial<TypedFields> = {}): TypedFields => ({ name: 'Chicken curry', calories: '320', protein: '', carbs: '', fats: '', ...change });

  it('a name and its calories are enough; what they don’t know is unknown', () => {
    expect(readTypedFood(fields({ name: '  Chicken curry ' }))).toEqual({ ok: true, food: typedFood({ protein: null, carbs: null, fats: null }) });
  });

  it.each([['1,5', 1.5], ['1.5', 1.5], ['1,000', 1000], [' 24 ', 24], ['0', 0], ['12.34', 12.3]])('protein "%s" is %d', (protein, value) => {
    expect(readTypedFood(fields({ protein }))).toMatchObject({ ok: true, food: { protein: value } });
  });

  it('0 kcal and 5,000 kcal are fine', () => {
    for (const [calories, value] of [['0', 0], ['5,000', 5000]] as const) expect(readTypedFood(fields({ calories }))).toMatchObject({ ok: true, food: { calories: value } });
  });

  it.each([
    [{ name: '  ' }, { name: 'Give it a name.' }],
    [{ calories: '' }, { calories: 'Enter the calories.' }],
    [{ calories: '5001' }, { calories: 'Enter a number from 0 to 5,000.' }],
    [{ calories: '-1' }, { calories: 'Enter a number from 0 to 5,000.' }],
    [{ calories: 'many' }, { calories: 'Enter a number from 0 to 5,000.' }],
    [{ protein: '1001', carbs: 'x', fats: '1,000' }, { protein: 'Enter a number from 0 to 1,000, or leave it empty.', carbs: 'Enter a number from 0 to 1,000, or leave it empty.' }],
  ])('%j isn’t taken', (change, problems) => {
    expect(readTypedFood(fields(change))).toEqual({ ok: false, problems });
  });

  it('what it gives is a food that a meal can add up', () => {
    const read = readTypedFood(fields({ calories: '320', protein: '24', carbs: '12', fats: '18' }));
    expect(read.ok && eatenAmounts([read.food])).toEqual({ calories: 320, protein: 24, carbs: 12, fats: 18 });
  });
});

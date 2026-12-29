import type { EatenFood, MealLog } from '../../../../shared/meal-log';
import { firstChoices, ownChoices, searchChoices, type Choice } from './food-choices';
import { listFood } from './foodFixture';
import { at, food, mealId, mealLog, plannedMeal, planMeal, typedFood } from './mealFixture';
import type { ShownMeal } from './useMeals';

const nameOf = (choice: Choice) => (choice.kind === 'item' ? choice.item.food_name : choice.food.name);
const names = (choices: Choice[]) => choices.map(nameOf);
const kinds = (choices: Choice[]) => choices.map((choice) => `${choice.kind}: ${nameOf(choice)}`);
/** A food as it is in a plan or a logged meal. */
const eaten = (name: string, quantity = 100) => food({ food_id: name, food_name: name, quantity });
let count = 0;
/** What was eaten that day instead of the plan. */
const ate = (date: string, items: EatenFood[] | null, change: Partial<MealLog> = {}): ShownMeal =>
  ({ ...mealLog({ id: mealId(count += 1), date, status: 'other', items, planned: null, meal_type: 'Lunch', ...change }), delivery: 'synced' });
const LUNCH = planMeal('Lunch');   // rice, as a food
const BREAKFAST = planMeal('Breakfast');   // written as text

describe('firstChoices', () => {
  it('a plan of foods: its foods first, then what they ate lately, the newest first', () => {
    const logs = [ate('2026-12-27', [eaten('Dal')]), ate('2026-12-29', [eaten('Egg'), typedFood()]), ate('2026-12-28', [eaten('Apple')])];
    expect(kinds(firstChoices(LUNCH, logs))).toEqual(['item: Rice, white, cooked', 'item: Egg', 'typed: Chicken curry', 'item: Apple', 'item: Dal']);
  });

  it('a text plan has no foods to offer, and neither has no plan at all', () => {
    const logs = [ate('2026-12-28', [eaten('Apple')])];
    expect(names(firstChoices(BREAKFAST, logs))).toEqual(['Apple']);
    expect(names(firstChoices(null, logs))).toEqual(['Apple']);
    expect(firstChoices(null, [])).toEqual([]);
  });

  it('a food eaten five times is one choice, with the amount of the last time', () => {
    const logs = [25, 26, 27, 28, 29].map((day) => ate(`2026-12-${day}`, [eaten('Egg', day)]));
    expect(firstChoices(null, logs)).toEqual([{ kind: 'item', item: eaten('Egg', 29) }]);
  });

  it('a food of the plan that was eaten too is offered as it is planned', () => {
    expect(firstChoices(LUNCH, [ate('2026-12-28', [food({ quantity: 300 })])])).toEqual([{ kind: 'item', item: food() }]);
  });

  it('a typed food is offered again, once, with its newest numbers', () => {
    const logs = [ate('2026-12-27', [typedFood({ calories: 500 })]), ate('2026-12-28', [typedFood({ name: ' chicken CURRY ', calories: 320 })])];
    expect(firstChoices(null, logs)).toEqual([{ kind: 'typed', food: typedFood({ name: ' chicken CURRY ', calories: 320 }) }]);
  });

  it('two meals of one day: what was logged last comes first', () => {
    const logs = [ate('2026-12-29', [eaten('Oats')], { created_at: at('08:00') }), ate('2026-12-29', [eaten('Dal')], { created_at: at('13:00') })];
    expect(names(firstChoices(null, logs))).toEqual(['Dal', 'Oats']);
  });

  it('what was eaten as planned counts too; a skipped meal and one with only a photo have nothing', () => {
    const planned = plannedMeal({ items: [eaten('Poha')] });
    const logs = [
      ate('2026-12-29', null, { status: 'skipped', planned }), ate('2026-12-28', null, { photo: 'fictional.webp', planned }),
      ate('2026-12-27', null, { status: 'as_planned', planned }), ate('2026-12-26', null, { status: 'as_planned', planned: plannedMeal() }),
    ];
    expect(names(firstChoices(null, logs))).toEqual(['Poha']);
    expect(firstChoices(null, logs.slice(0, 2))).toEqual([]);
  });

  it('cooking oil isn’t offered: it has a control of its own', () => {
    const oil = food({ food_id: 'cooking-oil', food_name: 'Cooking oil' });
    expect(names(firstChoices({ ...LUNCH, items: [food(), oil] }, [ate('2026-12-28', [oil, eaten('Dal')])]))).toEqual(['Rice, white, cooked', 'Dal']);
  });

  it('a food of the plan that a logged meal can’t hold isn’t offered; the others are', () => {
    expect(firstChoices({ ...LUNCH, items: [food({ quantity: 0 })] }, [])).toEqual([]);
    expect(names(firstChoices({ ...LUNCH, items: [food(), food({ food_id: 'dal', quantity: 0 }), eaten('Curd')] }, []))).toEqual(['Rice, white, cooked', 'Curd']);
  });

  it('at most 12; the search still finds the others', () => {
    const logs = Array.from({ length: 15 }, (_, index) => ate(`2026-12-${29 - index}`, [typedFood({ name: `Dish ${String.fromCharCode(97 + index)}` })]));
    expect(names(firstChoices(LUNCH, logs))).toHaveLength(12);
    expect(firstChoices(LUNCH, logs)).toEqual(ownChoices(LUNCH, logs).slice(0, 12));
    expect(names(searchChoices('dish o', [], ownChoices(LUNCH, logs)))).toEqual(['Dish o']);
  });
});

const LIST = [
  listFood('Rice, white, cooked', { id: 'rice', portions: [{ label: 'cup', plural: 'cups', base_amount: 158 }] }), listFood('Rice, fried, with chicken', { diet_tag: 'non_veg' }),
  listFood('Bread, chappatti or roti', { id: 'roti', aliases: ['chapati', 'chapathi'] }), listFood('Bread, white'),
  listFood('Egg, whole, cooked, omelet', { diet_tag: 'egg' }), listFood('Egg, whole, raw', { diet_tag: 'egg' }),
  listFood('Chicken, breast, boneless, skinless, raw', { diet_tag: 'non_veg' }),
];

describe('searchChoices', () => {
  it.each([['chapati', 'Bread, chappatti or roti'], ['omelette', 'Egg, whole, cooked, omelet'], ['200 g rice', 'Rice, white, cooked']])('“%s” finds %s', (text, name) => {
    expect(searchChoices(text, LIST, [])[0]).toEqual({ kind: 'food', food: LIST.find((each) => each.name === name) });
  });

  it('a vegetarian finds chicken: nobody’s diet is asked, and nothing is put behind other foods for it', () => {
    expect(names(searchChoices('chicken', LIST, firstChoices(LUNCH, [])))).toEqual(['Chicken, breast, boneless, skinless, raw', 'Rice, fried, with chicken']);
    const curries = [listFood('Sauce, made with curry'), listFood('Fish curry', { diet_tag: 'non_veg' })];
    expect(names(searchChoices('curry', curries, []))).toEqual(['Fish curry', 'Sauce, made with curry']);
  });

  it('the client’s own foods come first when they match, and none is there twice', () => {
    const own = firstChoices(LUNCH, [ate('2026-12-28', [typedFood({ name: 'Lemon rice' }), eaten('Dal')])]);
    expect(kinds(searchChoices('rice', LIST, own))).toEqual(['item: Rice, white, cooked', 'typed: Lemon rice', 'food: Rice, fried, with chicken']);
    expect(kinds(searchChoices('200 g rice', LIST, own))).toEqual(['item: Rice, white, cooked', 'typed: Lemon rice', 'food: Rice, fried, with chicken']);
  });

  it('their own food is found by another name that only the list knows', () => {
    const own: Choice[] = [{ kind: 'item', item: food({ food_id: 'roti', food_name: 'Bread, chappatti or roti', unit: 'roti' }) }];
    expect(searchChoices('chapati', LIST, own)).toEqual(own);
  });

  it('without a list, the plan’s and earlier foods are still found, also by their unit', () => {
    const own: Choice[] = [
      { kind: 'item', item: food({ food_id: 'banana', food_name: 'Banana, raw', unit: 'medium', unit_plural: 'medium', unit_base_amount: 115 }) }, { kind: 'typed', food: typedFood() },
    ];
    expect(names(searchChoices('2 medium banana', [], own))).toEqual(['Banana, raw']);
    expect(names(searchChoices('curry', [], own))).toEqual(['Chicken curry']);
    expect(searchChoices('rice', [], own)).toEqual([]);
  });

  it('a dish they typed in another script is found by typing it, or a part of it', () => {
    const own: Choice[] = [{ kind: 'typed', food: typedFood({ name: 'ചോറ് with curd' }) }, { kind: 'typed', food: typedFood({ name: 'പുട്ട്' }) }];
    expect(names(searchChoices('ചോറ്', LIST, own))).toEqual(['ചോറ് with curd']);
    expect(names(searchChoices(' പുട്', LIST, own))).toEqual(['പുട്ട്']);
    expect(searchChoices('ദോശ', LIST, own)).toEqual([]);
    expect(searchChoices('  ', LIST, own)).toEqual([]);
  });

  it('their own foods are made ready for the first search only', () => {
    let read = 0;
    const dal = Object.defineProperty(eaten('Dal'), 'unit', { get: () => { read += 1; return 'g'; } });
    const search = (text: string) => { read = 0; const found = names(searchChoices(text, LIST, ownChoices({ ...LUNCH, items: null }, [ate('2026-12-28', [dal])]))); return { found, read: read > 0 }; };
    expect(search('dal')).toEqual({ found: ['Dal'], read: true });
    expect(search('da')).toEqual({ found: ['Dal'], read: false });
  });

  it('gives 20 at most, and nothing for no text', () => {
    const many = Array.from({ length: 30 }, (_, index) => listFood(`Soup, number ${index}`));
    const own: Choice[] = [{ kind: 'typed', food: typedFood({ name: 'Tomato soup' }) }];
    expect(searchChoices('soup', many, own)).toHaveLength(20);
    expect(nameOf(searchChoices('soup', many, own)[0])).toBe('Tomato soup');
    expect(searchChoices('  ', many, own)).toEqual([]);
  });
});

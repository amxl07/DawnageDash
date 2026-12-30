import type { EatenFood, MealLog } from '../../../../shared/meal-log';
import { itemLine } from '../../../../shared/nutrition/describe';
import { itemNutrients } from '../../../../shared/nutrition/compute';
import { searchFoods } from '../../../../shared/nutrition/search';
import type { Food } from '../../../../shared/nutrition/types';
import { chosenFood, clientAmount, firstChoices, ownChoices, searchChoices, typedName, type Choice } from './food-choices';
import { listFood, USDA } from './foodFixture';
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

  it('what the meal has already isn’t offered first, and others come in its place', () => {
    const logs = [ate('2026-12-28', Array.from({ length: 13 }, (_, n) => eaten(`Food ${n + 1}`)))];
    expect(names(firstChoices(LUNCH, logs, [food({ quantity: 80 }), eaten('Food 1')]))).toEqual(Array.from({ length: 12 }, (_, n) => `Food ${n + 2}`));
    expect(names(firstChoices(null, [ate('2026-12-28', [typedFood(), eaten('Egg')])], [typedFood({ calories: 100 })]))).toEqual(['Egg']);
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

describe('the order of the list’s foods', () => {
  const ALL = Object.values(USDA);
  /** What the dashboard's search finds, in its order. */
  const inDashboard = (text: string, foods: Food[] = ALL) => searchFoods(foods, text, 'Non-Vegetarian', { showAll: true, limit: Infinity }).map((match) => match.food.name);
  const found = (text: string, foods: Food[] = ALL, own: Choice[] = []) => names(searchChoices(text, foods, own));

  it.each(['2 chapati', 'chapati'])('“%s” is the one to eat, and flour comes last', (text) => {
    expect(inDashboard(text)).toEqual(['Whole wheat flour', 'Bread, chappatti or roti']);
    expect(found(text)).toEqual(['Bread, chappatti or roti', 'Whole wheat flour']);
  });

  it.each([['atta', 'Whole wheat flour'], ['wheat flour', 'Wheat flour, whole-grain'], ['besan', 'Chickpea flour (besan)']])('“%s” still finds flour first', (text, first) => {
    const foods = [...ALL, listFood('Tortilla, wheat flour, shelf stable'), listFood('Besan chilla'), listFood('Wheat flour, whole-grain'), listFood('Chickpea flour (besan)')];
    expect(found(text, foods)).toEqual(inDashboard(text, foods));
    expect(found(text, foods)[0]).toBe(first);
  });

  it('only flour itself comes last, also behind a food whose amount can’t be used', () => {
    const foods = [listFood('Corn flour, yellow', { portions: [{ label: 'cup', base_amount: 114 }] }), listFood('Barley flour or meal'), listFood('Seeds, sesame flour, low-fat'), listFood('Tortilla, corn flour, shelf stable'), listFood('Corn, sweet'), listFood('Barley, cooked'), listFood('Sesame bar')];
    expect(found('corn', foods)).toEqual(['Corn, sweet', 'Tortilla, corn flour, shelf stable', 'Corn flour, yellow']);
    expect(found('2 cups corn', foods).at(-1)).toBe('Corn flour, yellow');
    expect(found('barley', foods).at(-1)).toBe('Barley flour or meal');
    expect(found('sesame', foods).at(-1)).toBe('Seeds, sesame flour, low-fat');
  });

  it.each(['tea', '1 cup tea', 'Tea', '2 teas', '200 ml tea', '1 small tea', '3 pieces tea', '2 glass tea', '2 glasses tea', '1 cup of tea', 'a cup of tea'])('“%s”: the tea that people drink comes first', (text) => {
    expect(inDashboard(text)[0]).not.toBe('Tea with milk and sugar (chai)');
    expect(found(text).slice(0, 2)).toEqual(['Tea with milk and sugar (chai)', 'Tea or coffee (no milk)']);
    expect([...found(text)].sort()).toEqual([...inDashboard(text)].sort());
  });

  it('another tea is what was asked for', () => {
    expect(found('ginger tea')[0]).toBe('Tea, ginger');
    expect(found('bubble tea')).toEqual(inDashboard('bubble tea'));
    expect(found('tea', [USDA.gingerTea, USDA.coffee])).toEqual(['Tea, ginger']);
    expect(found('constructor', [listFood('Constructor bar')])).toEqual(['Constructor bar']);   // every object in JavaScript has one
  });

  it('with an amount, the foods that it can be used for come first; without one nothing moves', () => {
    const foods = [listFood('Idli'), listFood('Idli, rava', { portions: [{ label: 'item', base_amount: 40 }] }), listFood('Idli, podi'), listFood('Idli, ragi, steamed', { portions: [{ label: 'item', base_amount: 40 }] })];
    expect(inDashboard('2 idli', foods)[0]).toBe('Idli');
    expect(found('2 idli', foods)).toEqual(['Idli, rava', 'Idli, ragi, steamed', 'Idli', 'Idli, podi']);
    expect(found('idli', foods)).toEqual(inDashboard('idli', foods));
    expect(found('0 idli', foods)).toEqual(inDashboard('0 idli', foods));
  });

  it('the client’s own foods keep their place before all of these', () => {
    const own: Choice[] = [{ kind: 'item', item: eaten('Whole wheat flour', 40) }, { kind: 'typed', food: typedFood({ name: 'Mint tea' }) }];
    expect(found('chapati', ALL, own)).toEqual(['Whole wheat flour', 'Bread, chappatti or roti']);
    expect(found('2 chapati', ALL, own)).toEqual(['Whole wheat flour', 'Bread, chappatti or roti']);
    expect(found('tea', ALL, own).slice(0, 3)).toEqual(['Mint tea', 'Tea with milk and sugar (chai)', 'Tea or coffee (no milk)']);
  });

  it('20 at most, and what comes first isn’t cut off', () => {
    const many = [...Array.from({ length: 30 }, (_, index) => listFood(`Tea, no. ${index}`)), ...ALL];
    expect(found('tea', many)).toHaveLength(20);
    expect(found('tea', many).slice(0, 2)).toEqual(['Tea with milk and sugar (chai)', 'Tea or coffee (no milk)']);
  });
});

describe('clientAmount: what a client starts with', () => {
  const amount = (food: Food) => { const { unit, quantity } = clientAmount(food); return `${quantity} ${unit.label}`; };

  it.each<[keyof typeof USDA, string]>([
    ['chai', '1 cup'], ['tea', '1 cup'], ['coffee', '1 cup'], ['banana', '1 medium'], ['idli', '1 item'], ['rice', '1 cup'], ['bread', '1 slice'], ['papaya', '1 cup'], ['roti', '1 medium chappatti or roti'],
    ['almonds', '30 g'], ['almondKernels', '30 g'], ['almondsBlanched', '30 g'], ['peanutButter', '30 g'], ['peanutButterLowerSodium', '1 single serving'], ['honey', '5 g'],
  ])('%s: %s', (food, expected) => { expect(amount(USDA[food])).toBe(expected); });

  const withPortions = (calories: number, ...portions: [string, number][]) => listFood('Something', { calories, portions: portions.map(([label, base_amount]) => ({ label, base_amount })) });

  it('a portion weighs from 20 to 300 g', () => {
    expect(amount(withPortions(50, ['piece', 19.9], ['bowl', 300.5], ['slice', 20]))).toBe('1 slice');
    expect(amount(withPortions(50, ['piece', 19.9], ['bowl', 300]))).toBe('1 bowl');
    expect(amount(withPortions(50, ['piece', 19.9], ['bowl', 300.5]))).toBe('100 g');
  });

  it('nobody counts ounces; a container of ten is a container', () => {
    expect(amount(withPortions(50, ['fl oz', 30], ['fl oz (no ice)', 31], ['oz', 28.35], ['oz, boneless', 28.35]))).toBe('100 g');
    expect(amount(withPortions(50, ['fl oz', 30], ['10 oz container', 283]))).toBe('1 10 oz container');
  });

  it('a measure may have 400 kcal and no more, and then no other portion is tried', () => {
    expect(amount(withPortions(160, ['cup', 250], ['slice', 40]))).toBe('1 cup');
    expect(amount(withPortions(161, ['cup', 250], ['slice', 40]))).toBe('100 g');
    expect(amount(withPortions(161, ['Cups, diced', 250]))).toBe('100 g');
    expect(amount(withPortions(300, ['burger', 250]))).toBe('1 burger');   // that is what was eaten
  });

  it('rich food without a better amount starts at 30 g, from more than 400 kcal in 100', () => {
    expect(amount(withPortions(401))).toBe('30 g');
    expect(amount(withPortions(400))).toBe('100 g');
    expect(amount(listFood('Nut bar', { serving_size: 50, calories: 201 }))).toBe('30 g');
    expect(amount(listFood('Nut drink', { serving_unit: 'ml', calories: 401 }))).toBe('30 ml');
    expect(amount(listFood('Ghee', { calories: 900 }))).toBe('5 g');
    expect(amount(listFood('Not weighed', { serving_size: 0, calories: 900 }))).toBe('100 g');
  });

  it('a food that is counted starts with one, as on the dashboard', () => {
    expect(amount(listFood('Whole egg', { serving_unit: 'egg', serving_size: 1, calories: 72, portions: [{ label: 'cup', base_amount: 4.86, grams: 243 }] }))).toBe('1 egg');
    expect(amount(listFood('Nut brittle', { serving_unit: 'bar', serving_size: 1, calories: 600 }))).toBe('1 bar');
  });
});

describe('chosenFood: what comes into the meal', () => {
  const RICE = listFood('Rice, white, cooked', { id: 'rice', calories: 130, portions: [{ label: 'cup', plural: 'cups', base_amount: 160, grams: 160 }] });
  const IDLI = listFood('Idli');
  const said = (choice: Choice, text: string, foods = [RICE, IDLI]) => {
    const { food: chosen, note } = chosenFood(choice, text, foods);
    return ['typed' in chosen ? chosen.name : itemLine(chosen), note];
  };

  it('a food of the list has the amount that was typed, else a usual one', () => {
    expect(said({ kind: 'food', food: RICE }, '200 g rice')).toEqual(['Rice, white, cooked — 200 g', null]);
    expect(said({ kind: 'food', food: RICE }, '2 cups rice')).toEqual(['Rice, white, cooked — 2 cups (320 g)', null]);
    expect(said({ kind: 'food', food: RICE }, 'rice')).toEqual(['Rice, white, cooked — 1 cup (160 g)', null]);
  });

  const offered = (text: string) => {
    const foods = Object.values(USDA);
    const { food: first, note } = chosenFood(searchChoices(text, foods, [])[0], text, foods);
    if ('typed' in first) throw new Error('Not of the list');
    return [itemLine(first), Math.round(itemNutrients(first).calories), note];
  };
  it('chai is a cup of it, and “200 g rice” stays that', () => {
    expect(offered('chai')).toEqual(['Tea with milk and sugar (chai) — 1 cup (240 g)', 122, null]);
    expect(offered('2 cups tea')).toEqual(['Tea with milk and sugar (chai) — 2 cups (480 g)', 245, null]);
    expect(offered('200 g rice')).toEqual(['Rice, cooked — 200 g', 258, null]);
    expect(offered('200 g of rice')).toEqual(offered('200 g rice'));
    expect(offered('2 slices of bread')).toEqual(['Bread, white — 2 slices (56 g)', 150, null]);
    expect(offered('chapati')).toEqual(['Bread, chappatti or roti — 1 medium chappatti or roti (40 g)', 120, null]);
    expect(offered('2 chapati')).toEqual(['Bread, chappatti or roti — 2 medium chappatti or rotis (80 g)', 239, null]);
  });

  it('an amount that can’t be used keeps its note, and starts from the usual one', () => {
    const note = (typed: string) => `You typed ${typed}, but the weight of that isn’t known for this food. Check the grams.`;
    expect(offered('2 glasses idli')).toEqual(['Idli — 1 item (38 g)', 49, note('2 glasses')]);
    expect(offered('2 glasses of idli')).toEqual(['Idli — 1 item (38 g)', 49, note('2 glasses')]);
    expect(offered('2 glass tea')).toEqual(['Tea with milk and sugar (chai) — 1 cup (240 g)', 122, note('2 glass')]);
    expect(offered('2-3 cups rice')).toEqual(['Rice, cooked — 1 cup (158 g)', 204, 'You typed 2-3. Choose one amount.']);
  });

  it('a unit that was typed without a number is one of it, but a food’s own name is no unit', () => {
    expect(offered('tbsp honey')[0]).toBe('Honey — 1 tbsp (21 g)');
    expect(offered('large tea')[0]).toBe('Tea with milk and sugar (chai) — 1 large (600 g)');
    expect(said({ kind: 'food', food: USDA.almondKernels }, 'almonds')).toEqual(['Nuts, almonds — 30 g', null]);
    expect(said({ kind: 'food', food: USDA.almondKernels }, '10 almonds')).toEqual(['Nuts, almonds — 10 almonds (12 g)', null]);
  });

  it('one of their own has its amount of last time, until they type another', () => {
    const own: Choice = { kind: 'item', item: food() };
    expect(said(own, '')).toEqual(['Rice, white, cooked — 150 g', null]);
    expect(said(own, 'rice')).toEqual(['Rice, white, cooked — 150 g', null]);
    expect(said(own, '2 cups rice')).toEqual(['Rice, white, cooked — 2 cups (320 g)', null]);
  });

  it('and also without the food list, in the units it has', () => {
    const own: Choice = { kind: 'item', item: food({ quantity: 1, unit: 'cup', unit_plural: 'cups', unit_base_amount: 160, unit_grams: 160, unit_step: 0.5 }) };
    expect(said(own, '2 cups rice', [])).toEqual(['Rice, white, cooked — 2 cups (320 g)', null]);
    expect(said(own, '200 g rice', [])).toEqual(['Rice, white, cooked — 200 g', null]);
    expect(said({ kind: 'item', item: food() }, '200 g rice', [])).toEqual(['Rice, white, cooked — 200 g', null]);
  });

  it('an amount that can’t be used is said to be so', () => {
    expect(said({ kind: 'food', food: IDLI }, '2 idli')).toEqual(['Idli — 100 g', 'You typed 2, but the weight of one isn’t known. Check the grams.']);
    expect(said({ kind: 'item', item: eaten('Idli', 80) }, '2 idli')).toEqual(['Idli — 80 g', 'You typed 2, but the weight of one isn’t known. Check the grams.']);
  });

  it('what they once typed in comes as it was', () => {
    expect(chosenFood({ kind: 'typed', food: typedFood() }, '2 chicken curry', [])).toEqual({ food: typedFood(), note: null });
  });
});

describe('typedName', () => {
  it.each([
    ['2 cups rice', 'Rice'], ['1 cup of rice', 'Rice'], ['two katoris sambar', 'Sambar'], ['half a plate biryani', 'Biryani'], ['1/2 bowl curd rice', 'Curd rice'], ['3 slices banana bread', 'Banana bread'],
    ['2 pcs ladoo', 'Ladoo'], ['2 pieces ladoo', 'Ladoo'], ['1 tbsp honey', 'Honey'], ['2 tablespoons peanut chutney', 'Peanut chutney'], ['1.5 tsp jam', 'Jam'], ['2 glasses buttermilk', 'Buttermilk'],
    ['5 oz fish', 'Fish'], ['8 fl oz juice', 'Juice'], ['200 g fish molee', 'Fish molee'], ['200 g of fish molee', 'Fish molee'], ['1,5 kg pumpkin', 'Pumpkin'], ['rice 2 cups', 'Rice'], ['fish molee 200 ml', 'Fish molee'], ['2-3 cups rice', 'Rice'],
  ])('"%s" is %s: its amount and the unit aren’t part of the name', (text, name) => { expect(typedName(text)).toBe(name); });

  it.each([
    ['2 eggs', 'Eggs'], ['1 protein bar', 'Protein bar'], ['2 egg slices', 'Egg slices'], ['cup cake', 'Cup cake'], ['cup noodles 2', 'Cup noodles'], ['fish molee', 'Fish molee'], ['Mum’s dal (thick)', 'Mum’s dal (thick)'], ['ചോറ്', 'ചോറ്'], ['  ', ''],
  ])('"%s" is %s: nothing else is taken away', (text, name) => { expect(typedName(text)).toBe(name); });

  it.each([
    ['200 g crème brûlée', 'Crème brûlée'], ['2 Mum\'s dal', 'Mum\'s dal'], ['2 Mum’s dal (thick)', 'Mum’s dal (thick)'], ['two jalapeños', 'Jalapeños'], ['half a jalapeño', 'Jalapeño'], ['200 g ചോറ്', 'ചോറ്'], ['ചോറ് 2 cups', 'ചോറ്'], ['2 cups 🍚', '🍚'],
    ['2 cups Rice Pulao', 'Rice Pulao'], ['200 g mac & cheese', 'Mac & cheese'], ['1 bowl half-and-half', 'Half-and-half'], ['half and half 2 cups', 'Half and half'], ['200 g three bean salad', 'Three bean salad'], ['2% milk 200 ml', '2% milk'], ['7 Up 200 ml', '7 Up'], ['7 Up 2 cups', '7 Up'],
    ['200 g cup noodles', 'Cup noodles'], ['2 pcs cup noodles', 'Cup noodles'], ['half and half 1/2', 'Half and half'], ['half and half', 'Half and half'], ['omega-3 capsules', 'Omega-3 capsules'], ['2 cups 7 Up', '7 Up'], ['200 g 5 Star', '5 Star'],
  ])('"%s" is %s: the rest of the words stay as they were typed', (text, name) => { expect(typedName(text)).toBe(name); });

  it.each([
    ['chicken 200 g curry', 'Chicken curry'], ['Rice, 2 cups', 'Rice'], ['rice - 2 cups', 'Rice'], ['Rice (200 g)', 'Rice'], ['Rice ( 200 g )', 'Rice'], ['200g rice', 'Rice'], ['2pcs ladoo', 'Ladoo'], ['2roti', 'Roti'], ['2 x roti', 'Roti'], ['a cup of rice', 'Rice'], ['2 - 3 cups rice', 'Rice'], ['1 cup of', '1 cup of'],
    ['1 1/2 cups rice', 'Rice'], ['1 1/2 kg pumpkin', 'Pumpkin'], ['½ cup rice', 'Rice'], ['1½ cups rice', 'Rice'], ['rice 1½ cups', 'Rice'], ['8fl oz juice', 'Juice'], ['2 fl. oz juice', 'Juice'],
  ])('"%s" is %s: wherever the amount is', (text, name) => { expect(typedName(text)).toBe(name); });

  it('only an amount: it stays as it was typed, so that there is something to change', () => {
    expect(typedName('2 cups')).toBe('2 cups');
    expect(typedName('200 g')).toBe('200 g');
  });
});

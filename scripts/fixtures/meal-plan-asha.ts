import type { DietTag, Food, FoodPortion, Meal, MealKey } from '../../client/src/lib/nutrition/types';
import { itemFromFood, unitOptions } from '../../client/src/lib/nutrition/units';

type Vals = [number, number, number, number];
function food(id: string, name: string, unit: 'g' | 'ml', [calories, protein, carbs, fats]: Vals, tag: DietTag | null,
  portions: FoodPortion[] = [], aliases: string[] = []): Food {
  return { id, name, serving_size: 100, serving_unit: unit, calories, protein, carbs, fats,
    verified: true, diet_tag: tag, aliases, portions, coach_id: null };
}

export const foods = {
  egg: food('f-egg', 'Whole egg', 'g', [144, 12.6, 0.8, 9.6], 'egg', [{ label: 'egg', plural: 'eggs', base_amount: 50, grams: 50, step: 1 }]),
  bread: food('f-bread', 'Wheat bread', 'g', [233.3, 10, 47, 3.33], 'veg', [{ label: 'slice', plural: 'slices', base_amount: 30, grams: 30, step: 1 }]),
  milk: food('f-milk', 'Low fat milk', 'ml', [60, 3.3, 4.8, 3.1], 'veg', [{ label: 'glass', base_amount: 200, grams: 200 }]),
  banana: food('f-banana', 'Banana', 'g', [89, 1.1, 22.8, 0.3], 'veg', [{ label: 'medium', base_amount: 118, grams: 118 }]),
  almonds: food('f-almonds', 'Almonds', 'g', [583, 20.8, 21.7, 50], 'veg', [{ label: 'almond', plural: 'almonds', base_amount: 1.2, grams: 1.2, step: 1 }], ['badam']),
  rice: food('f-rice', 'Rice, raw', 'g', [355, 9, 78, 0], 'veg'),
  dal: food('f-dal', 'Masoor dal, cooked', 'g', [158, 8.56, 25.45, 2.8], 'veg', [{ label: 'katori', base_amount: 150, grams: 150 }]),
  curd: food('f-curd', 'Curd (dahi)', 'g', [59, 3.8, 4.3, 3], 'veg', [{ label: 'katori', base_amount: 100, grams: 100 }]),
  vegetables: food('f-veg', 'Mixed vegetables', 'g', [30, 1.5, 5, 0.2], 'veg', [{ label: 'katori', base_amount: 100, grams: 100 }]),
  whey: food('f-whey', 'Whey protein', 'g', [400, 76.7, 8.7, 6], 'veg', [{ label: 'scoop', base_amount: 30, grams: 30 }]),
  apple: food('f-apple', 'Apple', 'g', [53.3, 0.27, 14.3, 0.2], 'veg', [{ label: 'medium', base_amount: 150, grams: 150 }]),
  roti: food('f-roti', 'Roti (wheat flour)', 'g', [350, 9, 77, 0.8], 'veg', [{ label: 'roti', base_amount: 30, grams: 30 }]),
  eggWhite: food('f-eggwhite', 'Egg white', 'g', [51.5, 10.9, 0.6, 0.3], 'egg', [{ label: 'egg white', plural: 'egg whites', base_amount: 33, grams: 33, step: 1 }]),
  lowFatPaneer: food('f-paneer-lf', 'Low fat paneer', 'g', [170, 21, 4.5, 8], 'veg'),
  fullFatPaneer: food('f-paneer-ff', 'Full fat paneer', 'g', [375, 14, 3, 23], 'veg'),
  tofu: food('f-tofu', 'Tofu', 'g', [153, 16.6, 7.2, 6.4], 'vegan'),
  chicken: food('f-chicken', 'Chicken breast, raw', 'g', [120, 22.5, 0, 2.6], 'non_veg'),
  peanutButter: food('f-pb', 'Peanut butter', 'g', [640, 26, 19, 51], 'veg', [], ['peanut']),
};

export const allFoods: Food[] = Object.values(foods);

const unit = (f: Food, id: string) => unitOptions(f).find((u) => u.id === id)!;
const item = (f: Food, id: string, qty: number) => itemFromFood(f, unit(f, id), qty);

export function ashaMeals(): Meal[] {
  const m = (key: MealKey, title: string, items: Meal['items']): Meal => ({ key, title, items });
  return [
    m('breakfast', 'Eggs on toast with milk', [item(foods.egg, 'egg', 2), item(foods.bread, 'slice', 2), item(foods.milk, 'ml', 200)]),
    m('mid_morning_snack', 'Banana and almonds', [item(foods.banana, 'medium', 1), item(foods.almonds, 'almond', 10)]),
    m('lunch', 'Dal, rice and curd', [item(foods.rice, 'g', 60), item(foods.dal, 'katori', 1), item(foods.curd, 'katori', 1), item(foods.vegetables, 'katori', 1)]),
    m('evening_snack', 'Whey and an apple', [item(foods.whey, 'scoop', 1), item(foods.apple, 'medium', 1)]),
    m('dinner', 'Roti, egg whites and vegetables', [item(foods.roti, 'roti', 2), item(foods.eggWhite, 'egg white', 4), item(foods.vegetables, 'katori', 1)]),
  ];
}

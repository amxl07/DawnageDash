import { dayFacts, type MealLog } from '../../../../../shared/meal-log';
import { dayPlan, food, mealId, mealLog, plannedMeal, typedFood } from '../mealFixture';
import { amountsWords, coachWords, dayName, dayWords, foodsLine, fromCoach, kcalWords, loggedLabel, loggedWords, mealName, planLines, standingWords } from './meal-words';

const other = (change: Partial<MealLog> = {}) => mealLog({ status: 'other', items: [food(), typedFood()], calories: 515, protein: 28.1, carbs: 54, fats: 18.5, ...change });
const lunch = (change: Partial<MealLog> = {}) => other({ id: mealId(2), meal_type: 'Lunch', ...change });
const extra = (change: Partial<MealLog> = {}) => other({ id: mealId(3), meal_type: 'Extra', planned: null, items: [typedFood()], calories: 320, protein: 24, ...change });

it('the meals are called as on the dashboard, and the last one isn’t "Extra"', () => {
  expect((['Breakfast', 'Mid Morning Snack', 'Lunch', 'Evening Snack', 'Dinner', 'Extra'] as const).map(mealName)).toEqual(['Breakfast', 'Mid-morning snack', 'Lunch', 'Evening snack', 'Dinner', 'Anything else']);
});

it('how a meal stands beside the plan: "Different" has no colour, and without a plan there is nothing to say', () => {
  expect(standingWords(mealLog())).toEqual({ label: 'As planned', tone: 'success' });
  expect(standingWords(other({ calories: 430 }))).toEqual({ label: 'Close to plan', tone: 'success' });
  expect(standingWords(other({ calories: 900 }))).toEqual({ label: 'Different', tone: 'muted' });
  expect(standingWords(other({ calories: 100 }))).toEqual({ label: 'Different', tone: 'muted' });
  expect(standingWords(mealLog({ status: 'skipped', calories: null }))).toEqual({ label: 'Skipped', tone: 'muted' });
  expect(standingWords(other({ items: null, calories: null }))).toEqual({ label: 'No numbers', tone: 'muted' });
  expect(standingWords(other({ planned: null }))).toBeNull();
  expect(standingWords(extra())).toBeNull();
});

it('a number that isn’t known has no words, and 0 has', () => {
  expect(kcalWords(1239.6)).toBe('1,240 kcal');
  expect(kcalWords(0)).toBe('0 kcal');
  expect(kcalWords(null)).toBeNull();
});

it('what a meal comes to: a number that isn’t known is said to be so beside one that is, and is left out in the short words', () => {
  const amounts = { calories: 1346.6, protein: 15.6 };
  expect([amountsWords(amounts), amountsWords(amounts, 'short')]).toEqual(['1,347 kcal · 16 g protein', '1,347 kcal · 16 g']);
  expect([amountsWords({ ...amounts, protein: null }), amountsWords({ ...amounts, protein: null }, 'short')]).toEqual(['1,347 kcal · protein not known', '1,347 kcal']);
  expect([amountsWords({ ...amounts, calories: null }), amountsWords({ ...amounts, calories: null }, 'short')]).toEqual(['16 g protein', '16 g']);
  expect([amountsWords({ calories: null, protein: null }), amountsWords({ calories: null, protein: null }, 'short')]).toEqual([null, null]);
  expect(amountsWords({ calories: 0, protein: 0 })).toBe('0 kcal · 0 g protein');
});

it('when it was logged, by the clock of the phone: with the day when that was another one', () => {
  const at = (day: number, hour: number, minute: number) => new Date(2026, 11, day, hour, minute).toISOString();
  expect(loggedWords({ date: '2026-12-29', created_at: at(29, 13, 20) })).toBe('Logged 1:20 pm');
  expect(loggedWords({ date: '2026-12-19', created_at: at(20, 8, 5) })).toBe('Logged Sun 20 Dec, 8:05 am');
});

it('the plan of a meal: the lines of its text, or its foods when it has none', () => {
  expect(planLines(plannedMeal())).toEqual(['Oats with milk', 'Oats · 60 g']);
  expect(planLines({ description: '  \n ', items: [food()] })).toEqual(['Rice, white, cooked — 150 g']);
  expect(planLines({ description: null, items: null })).toEqual([]);
  expect(planLines(null)).toEqual([]);
});

it('the foods in one line, told apart although some names have commas', () => {
  expect(foodsLine([food(), typedFood()])).toBe('Rice, white, cooked · Chicken curry');
  expect(foodsLine(null)).toBeNull();
});

describe('a day in numbers', () => {
  it('are those of dayFacts, which the coach reads too', () => {
    const logs = [mealLog(), lunch(), extra()];
    const facts = dayFacts(logs);
    expect(facts).toMatchObject({ onPlan: 1, meals: 5, calories: 1235, protein: 72.1, target: { calories: 1800, protein: 100 } });
    expect(dayWords(logs, dayPlan())).toEqual({
      onPlan: { count: '1 of 5', share: 0.2 }, logged: null,
      calories: { value: '1,235', rest: 'of 1,800 kcal', share: 1235 / 1800 }, protein: { value: '72', rest: 'of 100 g protein', share: 0.721 },
      notes: [],
    });
  });

  it('keep the targets of the day when the plan has changed since', () => {
    const words = dayWords([mealLog({ planned: plannedMeal({ day: { meals: 3, calories: 1500, protein: 90 } }) })], dayPlan());
    expect(words).toMatchObject({ onPlan: { count: '1 of 3' }, calories: { rest: 'of 1,500 kcal' }, protein: { rest: 'of 90 g protein' } });
  });

  it('take the targets of the plan until a meal of it is logged', () => {
    const none = { onPlan: { count: '0 of 5', share: 0 }, calories: { value: '0', rest: 'of 1,800 kcal', share: 0 }, protein: { value: '0', rest: 'of 100 g protein', share: 0 } };
    expect(dayWords([], dayPlan())).toMatchObject(none);
    expect(dayWords([extra()], dayPlan())).toMatchObject({ onPlan: none.onPlan, calories: { value: '320', rest: 'of 1,800 kcal' } });
  });

  it('meals that were logged without a plan are the sums alone, as the coach reads them, also when there is a plan by now', () => {
    expect(dayWords([mealLog({ status: 'other', planned: null })], dayPlan())).toMatchObject({ onPlan: null, logged: '1 meal logged', calories: { value: '400', rest: 'kcal', share: null } });
  });

  it('never say more than all: a plan that became shorter, and a day above its target', () => {
    const short = plannedMeal({ day: { meals: 1, calories: 500, protein: 20 } });
    const words = dayWords([mealLog({ planned: short }), lunch({ planned: short })], dayPlan());
    expect(words).toMatchObject({ onPlan: { count: '1 of 2', share: 0.5 }, calories: { value: '915', rest: 'of 500 kcal', share: 1 } });
  });

  it('without a target there is no "of"', () => {
    const words = dayWords([mealLog({ planned: plannedMeal({ day: { meals: 5, calories: null, protein: null } }) })], dayPlan({ target: null }));
    expect(words).toMatchObject({ onPlan: { count: '1 of 5' }, calories: { value: '400', rest: 'kcal', share: null }, protein: { value: '20', rest: 'g protein', share: null } });
  });

  it('without a plan they are the sums alone', () => {
    expect(dayWords([other({ planned: null }), extra()], null)).toEqual({
      onPlan: null, logged: '2 meals logged', calories: { value: '835', rest: 'kcal', share: null }, protein: { value: '52', rest: 'g protein', share: null }, notes: [],
    });
    expect(dayWords([], null)).toEqual({ onPlan: null, logged: 'No meals logged', calories: null, protein: null, notes: [] });
  });

  it('say which meals are missing in them, and never 0 for what isn’t known', () => {
    const photo = lunch({ items: null, calories: null, protein: null, carbs: null, fats: null });
    expect(dayWords([mealLog(), photo], dayPlan())).toMatchObject({ calories: { value: '400' }, notes: ['1 meal without numbers'] });
    expect(dayWords([photo], dayPlan())).toMatchObject({ calories: null, protein: null, notes: ['1 meal without numbers'] });
    expect(dayWords([mealLog({ protein: null }), lunch({ protein: null }), extra()], dayPlan())).toMatchObject({ calories: { value: '1,235' }, protein: { value: '24' }, notes: ['2 meals without protein'] });
    expect(dayWords([mealLog({ status: 'skipped', calories: null, protein: null })], dayPlan())).toMatchObject({ calories: { value: '0' }, notes: [] });
  });
});

it('the name of a day', () => {
  expect(dayName('2026-12-29', '2026-12-29')).toBe('Today');
  expect(dayName('2026-12-26', '2026-12-29')).toBe('Saturday');
});

describe('the coach', () => {
  it('liked it, answered it, or both; their first name is enough', () => {
    expect(coachWords({ liked: true, body: null }, 'Riya Menon')).toEqual({ icon: 'heart', text: 'Riya liked this', spoken: 'Riya liked this' });
    expect(coachWords({ liked: false, body: '\nNice swap.\nMore dal tomorrow?' }, 'Riya Menon')).toEqual({ icon: 'chat', text: 'Nice swap.', spoken: 'Riya replied: Nice swap.' });
    expect(coachWords({ liked: true, body: 'Nice swap.' }, null)).toEqual({ icon: 'heart', text: 'Nice swap.', spoken: 'Your coach liked this, and replied: Nice swap.' });
  });

  it('has said nothing', () => {
    expect(coachWords(null, 'Riya Menon')).toBeNull();
    expect(coachWords({ liked: false, body: null }, 'Riya Menon')).toBeNull();
    expect(coachWords({ liked: false, body: ' \n' }, 'Riya Menon')).toBeNull();
  });
});

it('all of what the coach said, for the page of the meal', () => {
  expect(fromCoach({ liked: false, body: ' Nice swap.\nMore dal tomorrow? ' }, 'Riya Menon')).toEqual({ who: 'Riya · Coach', body: 'Nice swap.\nMore dal tomorrow?', liked: null });
  expect(fromCoach({ liked: true, body: 'Nice swap.' }, null)).toEqual({ who: 'Your coach', body: 'Nice swap.', liked: 'Your coach liked this' });
  expect(fromCoach({ liked: true, body: null }, 'Riya Menon')).toEqual({ who: 'Riya · Coach', body: null, liked: 'Riya liked this' });
  for (const nothing of [null, { liked: false, body: ' ' }]) expect(fromCoach(nothing, 'Riya Menon')).toEqual({ who: 'Riya · Coach', body: null, liked: null });
});

it.each<[string, MealLog, string]>([
  ['as planned', mealLog(), 'Breakfast. As planned: Oats with milk, 400 kcal.'],
  ['close', other({ calories: 430 }), 'Breakfast. Close to plan. Eaten: Rice, white, cooked · Chicken curry, 430 kcal. Planned: Oats with milk, 400 kcal.'],
  ['different, with a photo', other({ photo: 'a.webp' }), 'Breakfast. Different. Eaten: Rice, white, cooked · Chicken curry, 515 kcal. Planned: Oats with milk, 400 kcal. With a photo.'],
  ['skipped', mealLog({ status: 'skipped', calories: null }), 'Breakfast. Skipped. Planned: Oats with milk, 400 kcal.'],
  ['only a photo', other({ items: null, calories: null, photo: 'a.webp' }), 'Breakfast. No numbers. Planned: Oats with milk, 400 kcal. With a photo.'],
  ['without a plan', other({ planned: null }), 'Breakfast. Eaten: Rice, white, cooked · Chicken curry, 515 kcal.'],
  ['outside the plan', extra(), 'Anything else. Eaten: Chicken curry, 320 kcal.'],
])('a logged meal for a screen reader: %s', (_name, log, words) => {
  expect(loggedLabel(log, null)).toBe(words);
  expect(loggedLabel(log, 'Riya liked this')).toBe(`${words} Riya liked this.`);
});

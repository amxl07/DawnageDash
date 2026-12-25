// Converting the old text templates (Task 12): what is converted, what the owner is asked, and the SQL that comes out. Made-up data only.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fromTemplateContent } from '../client/src/lib/nutrition/plan-io';
import { seedTemplates, trialFoods, uuid as id } from './fixtures/template-foods';
import { toCsv } from './food-list/csv';
import { answerKey, convertTemplates, type Answers, type Conversion } from './template-conversion/convert';
import { foodsFromCsv, templatesFromCsv } from './template-conversion/input';
import { checkAnswers, codeIn, readAnswers, textOf } from './template-conversion/read-review';
import { checkCode, writeReview } from './template-conversion/review';
import { conversionSql } from './template-conversion/sql';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** [name, serving size, unit, kcal, P, C, F], as the export has them: no verified, diet_tag, aliases or portions yet. */
const FOODS: [string, number, string, number, number, number, number][] = [
  ['Almonds', 1, 'pcs', 7, 0.25, 0.26, 0.6], ['Almond Butter', 100, 'g', 614, 21, 19, 56], ['Rice', 100, 'g', 355, 9, 78, 0], ['Vegetables', 100, 'g', 30, 1.5, 5, 0.2],
  ['Egg Whites', 1, 'pcs', 17, 3.6, 0.2, 0.1], ['Cashew Nuts', 1, 'pcs', 11, 0.36, 0.88, 0.6], ['Cashews Raw', 100, 'g', 25, 1.9, 31, 43.2], ['Full Fat Paneer', 100, 'g', 375, 14, 3, 23],
  ['Low Fat Paneer', 100, 'g', 170, 21, 4.5, 8], ['Paneer', 100, 'g', 30, 0, 2, 20],   // 188 kcal by its macros
  ['Dal, cooked', 100, 'g', 116, 7, 20, 0.4], ['Tea', 100, 'ml', 17, 0.5, 2.8, 0.5], ['Coffee Black', 100, 'g', 400, 0.1, 0, 0], ['Coffee Creamer', 100, 'g', 390, 2, 55, 18], ['Black Coffee', 100, 'ml', 0, 0, 0, 0],
];
const foodCsv = toCsv([['id', 'name', 'serving_size', 'serving_unit', 'calories', 'protein', 'carbs', 'fats', 'created_at'],
  ...FOODS.map(([name, size, unit, ...n], i) => [uuid(100 + i), name, `${size}.00`, unit, ...n.map(String), '2026-01-12'])]);
const foods = foodsFromCsv(foodCsv);

const KEYS = ['breakfast', 'mid_morning_snack', 'lunch', 'evening_snack', 'dinner'] as const;
type Written = [name: string, kcal: number];
const content = (...meals: Written[]) => JSON.stringify(Object.fromEntries(KEYS.map((key, i) => {
  const [name, calories] = meals[i] ?? ['Almonds (10 pcs)', 70];
  return [key, { name, calories, protein: 2.5, carbs: 2.6, fats: 6 }];
})), null, 2);   // the live templates are written over several lines
const HEADER = ['id', 'name', 'calories_target', 'diet_type', 'content', 'created_at', 'updated_at', 'coach_id'];
const csvOf = (...rows: [name: string, kcal: number, diet: string, content: string, coach?: string][]) =>
  toCsv([HEADER, ...rows.map(([name, kcal, diet, text, coach], i) => [uuid(i + 1), name, String(kcal), diet, text, '2026-01-11', '2026-01-11', coach ?? ''])]);
const convert = (csv: string, answers: Record<string, string> = {}): Conversion =>
  convertTemplates(templatesFromCsv(csv), foods, new Map(Object.entries(answers).map(([text, answer]) => [answerKey(text), answer])) as Answers);
const one = (meals: Written[], answers?: Record<string, string>, diet = 'Vegetarian') => convert(csvOf(['Plan 1200', 1200, diet, content(...meals)]), answers);

// ---------------------------------------------------------------- what is converted
test('converts "Almond (10 pcs)" to 10 almonds, never almond butter; leaves "Vegetables" open without an amount', () => {
  const { templates: [t], questions } = one([['Almond (10 pcs)', 70], ['Rice (40 g), Vegetables', 142]]);
  const [almonds] = t.meals[0].converted!.items;
  assert.deepEqual([almonds.food_name, almonds.quantity, almonds.unit], ['Almonds', 10, 'pcs']);
  assert.equal(t.meals[0].after.calories, 70);
  assert.equal(t.meals[1].converted, null, 'one part without an amount keeps the whole meal as text');
  assert.deepEqual(questions.map((q) => [q.text, q.uses, q.why]), [['Vegetables', 1, 'The text gives no amount.']]);
  assert.deepEqual(questions[0].options, [{ answer: '100 g', food: 'Vegetables — 100 g', kcal: 30, example: true }]);
});

test('a meal with an open part stays exactly as it was written', () => {
  const { templates: [t] } = one([['Rice (40 g), Vegetables', 143]]);
  const now = JSON.parse(t.content!).breakfast;
  const { name, calories, protein, carbs, fats } = JSON.parse(content(['Rice (40 g), Vegetables', 143])).breakfast;
  assert.deepEqual({ name: now.name, calories: now.calories, protein: now.protein, carbs: now.carbs, fats: now.fats }, { name, calories, protein, carbs, fats });
  assert.deepEqual([now.legacy, now.items], [true, []]);
});

test('calories, diet type and targets of the template stay the same', () => {
  const { templates: [t] } = one([['Rice (100 g)', 300]], undefined, 'Eggetarian');
  const plan = fromTemplateContent(t.content!);
  assert.equal(plan.targets.calories, 1200);
  assert.equal(plan.dietType, 'Eggetarian');
  assert.deepEqual([t.before.calories, t.after.calories, t.moved], [580, 635, true]);   // 55 kcal is more than 2%
});

test('a day is flagged only when it moves by more than 2%', () => {
  const day = (kcal: number) => one([['Rice (100 g)', kcal]]).templates[0];
  assert.equal(day(355).moved, false);
  assert.equal(day(347).moved, false);   // 627 to 635: 1.3%
  assert.equal(day(340).moved, true);    // 620 to 635: 2.4%
});

test('a written total that its own foods do not add up to is pointed out; vegetables nobody counted are not', () => {
  const meals: Written[] = [['Rice (100 g), Vegetables', 335], ['Rice (100 g), Vegetables', 355], ['Almonds (10 pcs), Cashew (5 pcs)', 125]];
  // Also while the vegetables are still open. A food that isn't known yet counts for what the written total leaves for it.
  for (const answers of [{}, { Vegetables: '100 g' }] as Record<string, string>[]) {
    const { templates: [t], questions } = one(meals, answers);
    assert.deepEqual(t.meals.map((m) => m.foodsKcal), [355, 355, 125, 70, 70]);
    assert.deepEqual(t.meals.map((m) => m.oddTotal), [true, false, false, false, false]);
    assert.match(writeReview(one(meals, answers)), /One written total is probably wrong[\s\S]*breakfast:\*\* the text says 335 kcal, but its foods add up to 355 kcal/);
    assert.deepEqual(questions.map((q) => [q.text, q.today]), [['Vegetables', 0], ['Cashew (5 pcs)', 55]]);
  }
  // A drink the written total never counted: the answer adds it, so the written total isn't called wrong.
  const tea = one([['Rice (100 g), Tea/Coffee (1 cup)', 355]], { 'Tea/Coffee (1 cup)': 'Tea 150 ml' }).templates[0].meals[0];
  assert.deepEqual([tea.after.calories, tea.oddTotal], [381, false]);
});

test('an answer that names a food whose numbers look wrong is not used without a "yes"', () => {
  const text = 'Full Fat Paneer (100 g)';
  const answered = (answer: string) => { const { templates: [t], questions: [q] } = one([[`Rice (100 g), ${text}`, 730]], { [text]: answer }); return { meal: t.meals[0], problem: q.problem }; };
  const paneer = answered('Paneer');
  assert.equal(paneer.meal.converted, null);
  assert.match(paneer.problem!, /numbers for Paneer look wrong: 30 kcal per 100 g, but its protein, carbs and fat add up to 188 kcal.*“yes, Paneer”/);
  assert.match(answered('Full Fat Paneer 150 g').problem!, /375 kcal per 100 g.*“yes, Full Fat Paneer 150 g”/);
  // With a yes it is the owner's own decision.
  assert.deepEqual([answered('yes, Paneer').meal.after.calories, answered('yes, Paneer').problem], [385, null]);
  assert.equal(answered('yes').meal.after.calories, 730);
});

test('when an answer changes a meal, the file says that, and never blames the written total', () => {
  const text = 'Full Fat Paneer (100 g)';
  const meals: Written[] = [[`Rice (100 g), ${text}`, 730], [`Almonds (10 pcs), ${text}`, 445]];
  const file = (answer: string) => writeReview(one(meals, { [text]: answer }));
  for (const answer of ['Low Fat Paneer', 'yes, Paneer']) assert.doesNotMatch(file(answer), /probably wrong/, answer);
  assert.match(file('Low Fat Paneer'), /“Full Fat Paneer \(100 g\)” becomes Low Fat Paneer — 100 g.* 375 kcal .* 170 kcal.* 205 kcal less in 2 meals/);
  assert.doesNotMatch(file('yes'), /” becomes/);
  // Nor when the text names no food of the list: what the written total leaves for it says what was meant.
  const cashew = writeReview(one([['Almonds (10 pcs), Cashew (5 pcs)', 125]], { 'Cashew (5 pcs)': 'Cashew Nuts 10 pcs' }));
  assert.match(cashew, /“Cashew \(5 pcs\)” becomes Cashew Nuts — 10 pcs.* 55 kcal more in 1 meal/);
  assert.doesNotMatch(cashew, /probably wrong/);
});

test('two foods in one part are a question, and neither gets the other’s amount', () => {
  const text = 'Rice (60 g) and Almonds (10 pcs)';
  const { templates: [t], questions: [q] } = one([[text, 283]], { [text]: 'Rice' });
  assert.equal(t.meals[0].converted, null);
  assert.equal(q.text, text);
  assert.match(q.problem!, /isn't clear/);
});

// ---------------------------------------------------------------- one answer for each text
test('one answer settles every use of a text', () => {
  const csv = csvOf(['A 1200', 1200, 'Vegetarian', content(['Rice (40 g), Vegetables', 142], ['Vegetables', 0])], ['B 1400', 1400, 'Eggetarian', content(['vegetables ', 0])]);
  assert.deepEqual(convert(csv).questions.map((q) => [q.text, q.uses, q.templates.length]), [['Vegetables', 3, 2]]);
  const { templates, questions } = convert(csv, { Vegetables: 'Vegetables 100 g' });
  assert.deepEqual(templates.flatMap((t) => t.meals.map((m) => m.converted !== null)), Array(10).fill(true));
  const item = templates[0].meals[0].converted!.items[1];
  assert.deepEqual([item.food_name, item.quantity, item.unit], ['Vegetables', 100, 'g']);
  assert.deepEqual([questions[0].answer, questions[0].problem], ['Vegetables 100 g', null]);
});

/** What an answer makes of a text: "Cashew Nuts 5 pcs", or why it can't be used. */
const answered = (written: string, answer: string): string => {
  const { templates: [t], questions: [q] } = one([[written, 0]], { [written]: answer });
  const item = t.meals[0].converted?.items[0];
  return item ? `${item.food_name} ${item.quantity} ${item.unit}` : q.problem ?? 'stays as text';
};

test('the forms an answer can take', () => {
  assert.equal(answered('Vegetables', '100 g'), 'Vegetables 100 g');                    // the food is known, the amount wasn't
  assert.equal(answered('Vegetables', '100g'), 'Vegetables 100 g');
  assert.equal(answered('Vegetables', 'Vegetables (150 g)'), 'Vegetables 150 g');
  assert.equal(answered('Cashew (5 pcs)', 'Cashew Nuts'), 'Cashew Nuts 5 pcs');          // the text already gives the amount
  assert.equal(answered('Cashew (5 pcs)', 'cashew nuts 6 pcs'), 'Cashew Nuts 6 pcs');
  assert.equal(answered('Tea/Coffee (1 cup)', 'Tea, 150 ml'), 'Tea 150 ml');
  assert.equal(answered('Dal (100 g)', 'Dal, cooked 100 g'), 'Dal, cooked 100 g');       // the only way to a name with a comma
  assert.equal(answered('Dal (100 g)', 'Dal, cooked'), 'Dal, cooked 100 g');
  assert.equal(answered('Full Fat Paneer (100 g)', 'yes'), 'Full Fat Paneer 100 g');
  // Anything unclear is a problem to report, never a guess.
  assert.match(answered('Vegetables', 'yes'), /needs an amount, for example “Vegetables 100 g”/);
  assert.match(answered('Cashew (5 pcs)', 'yes'), /needs a food, for example “Cashew Nuts”/);
  assert.match(answered('Vegetables', '100'), /unit/);
  assert.match(answered('Vegetables', 'Vegetable 1 katori'), /no “katori” for Vegetables.*“Vegetables 100 g”/);
  assert.match(answered('Vegetables', 'Gravy 100 g'), /No food in the list is called “Gravy”/);
});

test('answers as people write them', () => {
  for (const [written, answer, becomes] of [
    ['Vegetables', '100 g Vegetables', 'Vegetables 100 g'], ['Vegetables', '100g of vegetables.', 'Vegetables 100 g'], ['Vegetables', '“100 grams”', 'Vegetables 100 g'],
    ['Cashew (5 pcs)', '5 pcs cashew nuts', 'Cashew Nuts 5 pcs'], ['Cashew (5 pcs)', 'Cashew Nuts.', 'Cashew Nuts 5 pcs'], ['Cashew (5 pcs)', 'Cashew nuts 5 pcs!', 'Cashew Nuts 5 pcs'],
    ['Tea/Coffee (1 cup)', '150 ml Tea', 'Tea 150 ml'], ['Tea/Coffee (1 cup)', 'Black coffee 150ml', 'Black Coffee 150 ml'],
    ['Full Fat Paneer (100 g)', 'yes, it is right', 'Full Fat Paneer 100 g'], ['Full Fat Paneer (100 g)', "Yes it's correct.", 'Full Fat Paneer 100 g'], ['Full Fat Paneer (100 g)', 'OK', 'Full Fat Paneer 100 g'],
    ['Full Fat Paneer (100 g)', 'No, use Low Fat Paneer', 'Low Fat Paneer 100 g'], ['Full Fat Paneer (100 g)', 'Paneer 100 g, yes', 'Paneer 100 g'],
    ['Vegetables', 'vegetables,100 gm', 'Vegetables 100 g'], ['Vegetables', 'about 100 g', 'Vegetables 100 g'], ['Vegetables', 'It should be 100 g', 'Vegetables 100 g'],
    ['Full Fat Paneer (100 g)', 'yes, 375 is right', 'Full Fat Paneer 100 g'], ['Full Fat Paneer (100 g)', 'yes 375', 'Full Fat Paneer 100 g'],
    ['Vegetables', 'skip', 'stays as text'], ['Vegetables', 'Skip this one', 'stays as text'], ['Vegetables', "don't know", 'stays as text'], ['Vegetables', 'not sure.', 'stays as text'], ['Vegetables', 'no change', 'stays as text'],
  ]) assert.equal(answered(written, answer), becomes, answer);
});

test('an answer that cannot be used says what is wrong with it, and what to write', () => {
  for (const [written, answer, why] of [
    ['Vegetables', '100-150 g', /range.*one amount/], ['Vegetables', 'Vegetables 100 to 150 g', /range.*one amount/], ['Vegetables', '1-2 g', /range/],
    ['Tea/Coffee (1 cup)', 'Tea 1 cup (150 ml)', /two amounts/], ['Rice (60 g) and Almonds (10 pcs)', 'Rice 60 g and Almonds 10 pcs', /two amounts/],
    ['Tea/Coffee (1 cup)', 'Tea', /no “cup” for Tea, only 100 ml.*“Tea 150 ml”/],
    ['Cashew (5 pcs)', '5 cashew nuts', /needs a unit.*“Cashew Nuts 5 pcs”/],
    ['Full Fat Paneer (100 g)', '275 kcal', /calories.*food list/], ['Full Fat Paneer (100 g)', 'No, 275 calories', /calories.*food list/],
    ['Vegetables', '100 g gravy', /No food in the list is called “gravy”/], ['Vegetables', 'skip the oil, 100 g', /No food/], ['Rice and Dal (100 g)', 'Rice', /isn't clear.*“Rice 10 g”/],
    // The owner is asked which number is right, so the number alone is about calories, not about grams.
    ['Full Fat Paneer (100 g)', '275', /calories.*food list/], ['Full Fat Paneer (100 g)', '275 is right', /calories.*food list/],
    ['Full Fat Paneer (100 g)', 'It is 275', /calories.*food list/], ['Full Fat Paneer (100 g)', 'yes, 275', /calories.*food list/],
    ['Cashew (5 pcs)', 'Cashews Raw', /look wrong.*no “pcs” for Cashews Raw/], ['Cashew (5 pcs)', '5', /needs a food, for example “Cashew Nuts”/], ['Vegetables', '0 g', /The amount “0 g” isn't clear/],
    // Said in passing, or against it: neither is a yes to what is odd.
    ['Full Fat Paneer (100 g)', 'ok, Paneer', /look wrong/], ['Full Fat Paneer (100 g)', 'no low fat paneer', /No food in the list is called “no low fat paneer”.*Closest: Low Fat Paneer/],
    ['Tea/Coffee (1 cup)', 'Coffee', /No food in the list is called “Coffee”.*Closest: .*Black Coffee/],
  ] as [string, string, RegExp][]) assert.match(answered(written, answer), why, answer);
});

test('an odd amount in an answer is not used without a "yes"', () => {
  for (const [written, answer, why, sure] of [
    ['Vegetables', '1000 g', /“1000 g” is a lot.*300 kcal.*“yes, 1000 g”/, 'Vegetables 1000 g'], ['Vegetables', 'Vegetables 1,000 g', /a lot/, 'Vegetables 1000 g'],
    ['Vegetables', 'Almond Butter 100 g', /a lot.*614 kcal/, 'Almond Butter 100 g'], ['Cashew (5 pcs)', 'Cashew Nuts 50 pcs', /a lot.*550 kcal/, 'Cashew Nuts 50 pcs'],
    ['Vegetables', '1 g', /“1 g” is very little.*“yes, 1 g”/, 'Vegetables 1 g'], ['Vegetables', '1.000 g', /very little/, 'Vegetables 1 g'],
    ['Full Fat Paneer (100 g)', 'Paneer 600 g', /look wrong.*a lot.*“yes, Paneer 600 g”/, 'Paneer 600 g'],
  ] as [string, string, RegExp, string][]) {
    assert.match(answered(written, answer), why, answer);
    assert.equal(answered(written, `yes, ${answer}`), sure);
  }
  // A comma that can be read in two ways is no amount at all, also with a yes.
  for (const answer of ['1,00 g', 'Vegetables 1,00 g', '2,50 g', 'yes, 1,00 g']) assert.match(answered('Vegetables', answer), /“\d,\d\d” isn't clear.*without a comma/, answer);
  assert.match(answered('Vegetables', '1.0.0 g'), /isn't clear/);
  for (const [answer, amount] of [['100 g', '100'], ['400 g', '400'], ['62,5 g', '62.5'], ['5 g', '5']]) assert.equal(answered('Vegetables', answer), `Vegetables ${amount} g`);
  assert.equal(answered('Cashew (5 pcs)', 'Cashew Nuts 0,5 pcs'), 'Cashew Nuts 0.5 pcs');
});

test('every answer the file suggests can be used as it stands; a food with wrong-looking numbers is not suggested', () => {
  const meals: Written[] = [['Rice (100 g), Vegetables', 355], ['Cashew (5 pcs)', 55], ['Full Fat Paneer (100 g)', 375], ['Rice (100 g), Tea/Coffee (1 cup)', 355]];
  const { questions } = one(meals);
  assert.deepEqual(Object.fromEntries(questions.map((q) => [q.text, q.options.map((o) => o.answer)])), {
    Vegetables: ['100 g'], 'Cashew (5 pcs)': ['Cashew Nuts'], 'Full Fat Paneer (100 g)': ['yes', 'Low Fat Paneer'],
    'Tea/Coffee (1 cup)': ['Tea 150 ml', 'Black Coffee 150 ml', 'Coffee Creamer 10 g'],
  });
  for (const q of questions) for (const o of q.options) {
    const [used] = one([[q.text, 0]], { [q.text]: o.answer }).questions;
    assert.deepEqual([used.problem, used.becomes?.kcal], [null, o.kcal], `${q.text}: ${o.answer}`);
  }
  const file = writeReview(one(meals));
  // Question 3: what counts today, what "yes" does, which other number the food points to, and where it is put right.
  const paneer = file.slice(file.indexOf('“Full Fat Paneer (100 g)”'), file.indexOf('“Tea/Coffee'));
  for (const part of [/Today the templates count 375 kcal for it/, /375 kcal per 100 g, but its protein, carbs and fat add up to 275 kcal/, /`yes`: .*375 kcal, as today/, /`Low Fat Paneer`: .*170 kcal, 205 less than today/, /can't be corrected here.*food list/s, /Not yet: “Paneer” \(30 kcal per 100 g/]) assert.match(paneer, part);
  // Question 4: it needs an amount in ml.
  assert.match(file, /`Tea 150 ml`: 26 kcal, 26 more than today/);
  assert.match(file, /The food list has no “cup” for Tea, Black Coffee and Coffee Creamer, so those amounts are only examples/);
  assert.match(file, /the food first, then the amount/);
});

test('a question says what an answer does to a day, and why it is fine to count a food that was not counted', () => {
  // 900 kcal a day with three times vegetables: 100 g each time is 90 kcal, 10%. The second one has them once: 30 of 2,000 kcal, 1.5%.
  const csv = csvOf(['A', 900, 'Vegetarian', content(['Rice (100 g), Vegetables', 355], ['Vegetables', 0], ['Rice (100 g), Vegetables', 355], ['Almonds (15 pcs)', 105], ['Almonds (12 pcs)', 84])],
    ['B', 2000, 'Vegetarian', content(['Rice (400 g), Vegetables', 1420], ['Almonds (30 pcs)', 210])]);
  const file = writeReview(convert(csv));
  assert.match(file, /With `100 g` a day goes up by 30 to 90 kcal\. That alone is more than 2% in 1 of the 2 templates\. ⚠ marks the days below that change by more than 2% in total\./);
  assert.match(file, /The food is in the plan today already, only nobody counted it\./);
  // It does change what clients read: the text gave no amount.
  assert.doesNotMatch(file, /stays the same\.\n\n\*\*Your answer/);
  assert.match(file, /With `100 g`, clients read “Vegetables — 100 g” in the app, where it says “Vegetables” today\. So give the amount you want them to eat, or leave this empty to keep it open\./);
  // Nothing to explain where the food is counted already.
  assert.doesNotMatch(writeReview(one([['Cashew (5 pcs)', 55]])), /nobody counted it|goes up by/);
  // The same for one template, or one amount.
  assert.match(writeReview(one([['Rice (100 g), Vegetables', 355]])), /With `100 g` a day goes up by 30 kcal\. That alone is more than 2% in that template\./);
  // Once it is answered, with the answer itself.
  assert.match(writeReview(convert(csv, { Vegetables: '200 g' })), /With your answer a day goes up by 60 to 180 kcal\. That alone is more than 2% in all 2 templates\./);
  assert.match(writeReview(convert(csv, { Vegetables: '10 g' })), /With your answer a day goes up by 3 to 9 kcal\. That is not more than 2% in any template\./);
});

test('an answered question says how the answer was read, and what it does', () => {
  const file = writeReview(one([['Cashew (5 pcs)', 55], ['Rice (100 g), Tea/Coffee (1 cup)', 355]], { 'Cashew (5 pcs)': '5 pcs cashew nuts', 'Tea/Coffee (1 cup)': '150 ml tea' }));
  assert.match(file, /I read this as: \*\*Cashew Nuts — 5 pcs\*\*, 55 kcal, as today\./);
  assert.match(file, /I read this as: \*\*Tea — 150 ml\*\*, 26 kcal, 26 more than today\./);
  assert.deepEqual([...readAnswers(file).values()].sort(), ['150 ml tea', '5 pcs cashew nuts']);
});

test('a question says what clients read after the answer, and when a choice is gone', () => {
  const about = (text: string, answer = '') => writeReview(one([[text, 0]], { [text]: answer }));
  assert.match(about('Tea/Coffee (1 cup)'), /With `Tea 150 ml`, clients read “Tea — 150 ml” in the app, where it says “Tea\/Coffee \(1 cup\)” today\. They no longer see that they can choose\./);
  assert.match(about('Tea/Coffee (1 cup)', 'Black Coffee 150 ml'), /With your answer, clients read “Black Coffee — 150 ml”.*no longer see that they can choose/);
  assert.match(about('Full Fat Paneer (100 g)'), /With `Low Fat Paneer`, clients read “Low Fat Paneer — 100 g” in the app, where it says “Full Fat Paneer \(100 g\)” today\.\n/);
  assert.match(about('Cashew (5 pcs)'), /clients read “Cashew Nuts — 5 pcs” in the app, where it says “Cashew \(5 pcs\)” today\.\n/);
  assert.doesNotMatch(about('Full Fat Paneer (100 g)', 'yes'), /clients read/, 'the same food and amount');
});

test('asking to correct a food is not a "yes" to its numbers', () => {
  for (const answer of ['correct it', 'yes, please correct', 'Please correct this', 'yes correct it', 'ok, correct the calories'])
    assert.match(one([['Full Fat Paneer (100 g)', 375]], { 'Full Fat Paneer (100 g)': answer }).questions[0].problem ?? '', /say which number is right/, answer);
  for (const answer of ['correct', 'yes, correct', 'yes, that is correct']) assert.equal(one([['Full Fat Paneer (100 g)', 375]], { 'Full Fat Paneer (100 g)': answer }).questions[0].problem, null, answer);
});

test('"leave" and an empty answer keep the text, and neither is a problem', () => {
  for (const answer of ['', '  ', 'leave', 'Leave as text', 'no']) {
    const { templates: [t], questions: [q] } = one([['Vegetables', 0]], { Vegetables: answer });
    assert.equal(t.meals[0].converted, null, answer);
    assert.equal(q.problem, null, answer);
  }
});

test('a food whose numbers look wrong is asked about, not converted', () => {
  const { templates: [t], questions: [q] } = one([['Full Fat Paneer (100 g)', 375]]);
  assert.equal(t.meals[0].converted, null);
  assert.match(q.why, /375 kcal.*275 kcal/);
});

test('an answer that does not fit the diet type of a template is a problem', () => {
  const csv = csvOf(['A', 1200, 'Vegetarian', content(['Protein', 100])], ['B', 1200, 'Eggetarian', content(['Protein', 100])]);
  const { templates, questions: [q] } = convert(csv, { Protein: 'Egg Whites 6 pcs' });
  assert.equal(templates[0].meals[0].converted, null);
  assert.match(q.problem!, /Egg Whites.*vegetarian/i);
});

test('a food that a written meal cannot reach because of the comma in its name is named', () => {
  const { questions: [cashew, dal] } = one([['Dal (100 g)', 116], ['Cashew (5 pcs)', 55]]);
  assert.deepEqual(dal.comma, ['Dal, cooked']);
  assert.deepEqual(cashew.comma, []);
  assert.deepEqual([cashew.options.map((o) => o.answer), cashew.wrong.map((f) => f.name)], [['Cashew Nuts'], ['Cashews Raw']]);
  assert.match(writeReview(one([['Dal (100 g)', 116]])), /“Dal, cooked”.*comma/);
});

// ---------------------------------------------------------------- what is left alone
test('a coach’s own template is listed and left alone, and so is one that cannot be read', () => {
  const result = convert(csvOf(['Shared', 1200, 'Vegetarian', content()], ['Junk', 1200, 'Vegetarian', content(['as', 0]), uuid(9)], ['Broken', 1400, 'Vegetarian', '{"breakfast":']));
  assert.deepEqual(result.templates.map((t) => t.name), ['Shared']);
  assert.deepEqual(result.leftAlone.map((t) => t.name), ['Junk', 'Broken']);
  assert.ok(!result.questions.some((q) => q.text === 'as'), 'no question about a template that is left alone');
  assert.ok(!conversionSql(result).includes(uuid(2)));
});

test('a template that already has its foods is not converted again', () => {
  const first = one([['Rice (100 g)', 355]]).templates[0].content!;
  const again = convert(csvOf(['Plan 1200', 1200, 'Vegetarian', first]));
  assert.equal(again.templates.length, 0);
  assert.match(again.leftAlone[0].why, /already/);
});

test('columns from the food review are used once they are in the export: hidden foods, other names, units', () => {
  const reviewed = foodsFromCsv(toCsv([['id', 'name', 'serving_size', 'serving_unit', 'calories', 'protein', 'carbs', 'fats', 'verified', 'diet_tag', 'aliases', 'portions', 'coach_id', 'hidden'],
    [uuid(1), 'Cashews, whole', '100', 'g', '565', '18', '30', '44', 'true', 'veg', '{Cashew,"kaju, plain"}', '[{"label":"piece","base_amount":1.5}]', '', 'false'],
    [uuid(2), 'Cashew', '100', 'g', '9', '0', '0', '0', 'false', '', '{}', '[]', '', 'true'],
    [uuid(3), 'Cashew', '100', 'g', '9', '0', '0', '0', 'false', '', '{}', '[]', uuid(7), 'false']]));
  assert.deepEqual(reviewed.map((f) => [f.name, f.verified, f.aliases, f.hidden]), [['Cashews, whole', true, ['Cashew', 'kaju, plain'], false], ['Cashew', false, [], true]], 'a coach’s own food never goes in a shared template');
  const { templates: [t] } = convertTemplates(templatesFromCsv(csvOf(['P', 1200, 'Vegetarian', content(['Cashew (5 pcs)', 42])])), reviewed, new Map());
  assert.deepEqual([t.meals[0].converted?.items[0].food_name, t.meals[0].after.calories], ['Cashews, whole', 42]);
});

// ---------------------------------------------------------------- the review file
test('the file reads on a phone: lists, and no tables', () => {
  const file = writeReview(one([['Rice (100 g), Vegetables', 355], ['Rice (100 g)', 340]], { Vegetables: '100 g' }));
  assert.doesNotMatch(file, /^\|/m);
  assert.match(file, /- \*\*Plan 1200:\*\* 905 → 950 kcal \(\+45, \+5%\) ⚠/);
  assert.match(file, /⚠ marks a day that changes by more than 2%/);
  assert.doesNotMatch(file, /not the final numbers/);
  assert.match(writeReview(one([['Rice (100 g), Vegetables', 355], ['Vegetables', 0]])), /2 meals still wait for your answers.*not the final numbers yet/);
});

test('the file shows what each meal becomes, and how it looks in the app', () => {
  const file = writeReview(one([['Almond (10 pcs), Rice (40 g)', 212], ['Rice (100 g), Vegetables', 355], ['Cashew (5 pcs)', 55]], { 'Cashew (5 pcs)': 'Cashew Nuts' }));
  assert.match(file, /^- \*\*Breakfast:\*\* Almonds 10 pcs, Rice 40 g\. 212 kcal, as today\./m);
  assert.match(file, /^- \*\*Mid-morning snack\*\* waits for question \d: Rice 100 g, “Vegetables”\. 355 kcal, as today\./m);
  assert.match(file, /^- \*\*Lunch:\*\* Cashew Nuts 5 pcs \(written as “Cashew \(5 pcs\)”\)\. 55 kcal, as today\./m);
  assert.match(file, /```\nAlmonds and Rice\nAlmonds — 10 pcs\nRice — 40 g\n```/, 'as the app shows it');
  assert.match(writeReview(one([['Cashew (5 pcs), Vegetables', 55], ['Vegetables', 0]])), /^- \*\*Breakfast\*\* waits for questions 1 and 2: “Cashew \(5 pcs\)”, “Vegetables”\./m);
  assert.match(writeReview(one([['Rice (100 g), Vegetables', 355]], { Vegetables: 'skip' })), /^- \*\*Breakfast\*\* stays as text: Rice \(100 g\), Vegetables\. 355 kcal, as today\./m);
  // Protein, carbs and fat are mentioned where they change by a gram or more: written 2.5, 2.6 and 6.
  assert.match(writeReview(one([['Rice (100 g)', 355]])), /Rice 100 g\. 355 kcal, as today\. Protein 2\.5 → 9 g, carbs 2\.6 → 78 g, fat 6 → 0 g\./);
});

test('what counts today comes from the written totals, also for a food whose numbers look wrong', () => {
  // Written when the food had other numbers: 320 kcal, not the 375 in the list.
  const written: Written[] = [['Rice (100 g), Full Fat Paneer (100 g)', 675], ['Almonds (10 pcs), Full Fat Paneer (100 g)', 390]];
  const file = writeReview(one(written));
  assert.match(file, /Today the templates count 320 kcal for it/);
  assert.match(file, /`yes`: it stays Full Fat Paneer — 100 g, 375 kcal, 55 more than today/);
  assert.match(file, /If 275 is right, each of these meals goes down by 45 kcal/);
  assert.doesNotMatch(file, /probably wrong/);
});

test('every template says why its numbers change', () => {
  const text = 'Full Fat Paneer (100 g)';
  const meals: Written[] = [['Rice (100 g), Vegetables', 355], [`Rice (100 g), ${text}, Vegetables`, 730], ['Rice (100 g)', 340]];
  const why = (answers: Record<string, string>) => writeReview(one(meals, answers)).match(/^Why: .*$/m)?.[0];
  assert.equal(why({}), 'Why: written totals that didn\'t fit their foods +15.');
  assert.equal(why({ Vegetables: '100 g', [text]: 'yes' }), 'Why: “Vegetables” counted for the first time +60; written totals that didn\'t fit their foods +15.');
  assert.equal(why({ Vegetables: '100 g', [text]: 'Low Fat Paneer' }), `Why: “Vegetables” counted for the first time +60; “${text}” becomes Low Fat Paneer −205; written totals that didn't fit their foods +15.`);
  assert.equal(writeReview(one([['Rice (100 g)', 355]])).match(/^Why: /m), null, 'nothing changes');
});

test('foods with wrong-looking numbers are listed first, with the templates they touch', () => {
  const row = (name: string, meal: string, kcal: number): [string, number, string, string] => [name, 1200, 'Vegetarian', content(['Almonds (10 pcs)', 70], [meal, kcal])];
  const csv = csvOf(row('Veg Plan 2400', 'Full Fat Paneer (100 g)', 375), row('Veg Plan 2600', 'Full Fat Paneer (100 g)', 375), row('Other', 'Rice (100 g)', 355), row('Egg Plan 1800', 'Full Fat Paneer (100 g)', 375));
  const file = writeReview(convert(csv));
  const first = file.slice(file.indexOf('## Foods to correct first'), file.indexOf('## Questions for you'));
  assert.match(first, /\*\*Full Fat Paneer:\*\* 375 kcal per 100 g, but its protein, carbs and fat add up to 275 kcal/);
  assert.match(first, /3 templates: Veg Plan 2400, 2600; Egg Plan 1800\. .*numbers in this file will change/s);
  assert.match(first, /If 275 is right, each of these meals goes down by 100 kcal/);
  assert.match(first, /\*\*Paneer:\*\* 30 kcal per 100 g, .*188 kcal.*No template uses it.*answer to question 1/s);
  assert.match(file, /1\. \*\*Tell me the right numbers\*\* for Full Fat Paneer\./);
  assert.match(first, /in a message\. What you write in this chapter isn't read/);
  assert.match(file, /2\. \*\*Answer the open question\.\*\* Question 1 goes away once Full Fat Paneer is corrected\./);
  // Not once the owner has decided, and not when there is nothing wrong.
  assert.doesNotMatch(writeReview(convert(csv, { 'Full Fat Paneer (100 g)': 'yes' })), /Foods to correct first/);
  assert.doesNotMatch(writeReview(one([['Rice (100 g)', 355]])), /Foods to correct first|Questions for you\n\nWrite/);
  assert.match(writeReview(one([['Rice (100 g)', 355]])), /nothing to answer.*approve this file/is);
});

test('answers written in the review file are read back, whatever is around them', () => {
  const result = one([['Rice (40 g), Vegetables', 142], ['Cashew (5 pcs)', 55]]);
  const file = writeReview(result);
  assert.deepEqual([...readAnswers(file).entries()], [['cashew (5 pcs)', ''], ['vegetables', '']]);
  let n = 0;
  const filled = file.replace(/^(\*\*Your answer:.*)$/gm, (line) => (n++ === 0 ? `${line}\n\n  Cashew Nuts` : `${line} “Vegetables 100 g” `)).replace(/\n/g, '\r\n');
  assert.deepEqual([...readAnswers(filled).entries()], [['cashew (5 pcs)', 'Cashew Nuts'], ['vegetables', 'Vegetables 100 g']]);
  assert.throws(() => readAnswers(file.replace('**Your answer:**', '**Your answer:** Cashew Nuts\nor maybe raisins')), /more than one line/);
  assert.throws(() => readAnswers('# Something else'), /can't find the questions/i);
});

test('a question whose heading or answer line was changed is reported, so no answer is lost', () => {
  const file = writeReview(one([['Rice (40 g), Vegetables', 142], ['Cashew (5 pcs)', 55]])).replace(/\*\*Your answer:\*\*/, '**Your answer:** Cashew Nuts');
  // “Cashew” comes first: both are used once.
  assert.deepEqual([...readAnswers(file).entries()], [['cashew (5 pcs)', 'Cashew Nuts'], ['vegetables', '']]);
  for (const [changed, why] of [
    [file.replace('**Your answer:** Cashew Nuts', 'Cashew Nuts'), /question 1 \(“Cashew \(5 pcs\)”\) has no line that starts with “Your answer:”.*Put it back/is],
    [file.replace('**Your answer:** Cashew Nuts', '**My answer:** Cashew Nuts'), /question 1.*has no line/is],
    [file.replace('### 1. “Cashew (5 pcs)”\n', ''), /answer “Cashew Nuts”.*without a question above it/is],
    [file.replace('### 1. “Cashew (5 pcs)”\n', '### My cashews\n'), /answer “Cashew Nuts”.*without a question above it/is],
    [file.replace('### 2. “Vegetables”\n', ''), /more than one line|two answers/i],
  ] as [string, RegExp][]) assert.throws(() => readAnswers(changed), why);
  // Small changes around the text don't matter.
  for (const same of [file.replace('**Your answer:** Cashew', '**Your answer** : Cashew'), file.replace('**Your answer:** Cashew', 'your answer: Cashew'), file.replace('### 1. “Cashew (5 pcs)”', '### 1. Cashew (5 pcs)'), file.replace('### 1. “', '## 1) "')]) {
    assert.equal(readAnswers(same).get('cashew (5 pcs)'), 'Cashew Nuts');
  }
});

test('a copy without its markup can be read: pasted, or saved as text from Word', () => {
  const result = one([['Rice (40 g), Vegetables', 142], ['Cashew (5 pcs)', 55]], { Vegetables: '100 g', 'Cashew (5 pcs)': 'Cashew Nuts' });
  const pasted = writeReview(result).replace(/^#+ /gm, '').replace(/[*`]/g, '').replace(/^- /gm, '•\t');
  const word = pasted.replace(/^(\d+)\. /gm, '$1.\t').replace(/ /g, '\u00a0').replace(/\n/g, '\r\n');
  // A document that was turned into markdown again.
  const escaped = writeReview(result).replace(/^### (\d+)\./gm, '### $1\\.').replace(/\(5 pcs\)/g, '\\(5 pcs\\)');
  const windows = Buffer.from(word.replace(/\u00a0/g, ' ').replace(/[“”’—−→]/g, (c) => ({ '“': '\x93', '”': '\x94', '’': '\x92', '—': '\x97' })[c] ?? '?'), 'latin1');
  for (const [name, copy] of [['pasted', Buffer.from(pasted)], ['Word', Buffer.from(word)], ['with a mark in front', Buffer.from(`\ufeff${word}`)], ['UTF-16', Buffer.from(`\ufeff${word}`, 'utf16le')], ['Windows', windows], ['escaped', Buffer.from(escaped)]] as [string, Buffer][]) {
    const text = textOf(copy);
    assert.deepEqual([...readAnswers(text).entries()], [['cashew (5 pcs)', 'Cashew Nuts'], ['vegetables', '100 g']], name);
    assert.equal(codeIn(text), checkCode(result), name);
  }
});

test('a file that cannot be read says what to do', () => {
  for (const start of ['PK\x03\x04\x14\x00', '{\\rtf1\\ansi', '\xd0\xcf\x11\xe0', '%PDF-1.7', '<html xmlns:o="urn:schemas-microsoft-com">']) assert.throws(() => textOf(Buffer.from(start, 'latin1')), /isn't plain text.*Save As.*Plain Text.*or copy all of its text/is, start);
  assert.throws(() => readAnswers('# Something else'), /can't find the questions.*1\. “Vegetables”.*Your answer:.*all of it/is);
});

test('an answer about a text that is not asked about is reported, unless every question is there', () => {
  const asks = (...texts: string[]) => one(texts.map((text) => [text, 0]));
  const answers = (entries: Record<string, string>) => new Map(Object.entries(entries)) as Answers;
  const lost = (result: Conversion, a: Answers) => { try { return checkAnswers(result, a); } catch (error) { return (error as Error).message; } };
  // The heading was edited: the answer has no question, and a question has no answer.
  assert.match(lost(asks('Vegetables'), answers({ vegetable: '100 g' })) as string, /“vegetable”, answered “100 g”.*not asked.*“Vegetables”/is);
  // The question is gone, because the food was corrected. The answer isn't needed any more, and that is said.
  assert.deepEqual(lost(asks('Vegetables'), answers({ vegetables: '', 'full fat paneer (100 g)': 'yes' })), ['“full fat paneer (100 g)” isn\'t asked any more. Its answer was “yes”.']);
  assert.deepEqual(lost(asks('Vegetables'), answers({ vegetables: '100 g' })), []);
  // Nothing was typed there, so nothing is lost.
  assert.deepEqual(lost(asks('Vegetables'), answers({ vegetable: '' })), []);
  assert.deepEqual(lost(asks('Vegetables'), new Map()), []);
});

test('writing the review again keeps the answers and brings the totals up to date', () => {
  const csv = csvOf(['Plan 1200', 1200, 'Vegetarian', content(['Rice (100 g), Vegetables', 355])]);
  const first = writeReview(convert(csv));
  assert.match(first, /635 kcal/);
  const answers = readAnswers(first.replace('**Your answer:**', '**Your answer:** 100 g'));
  const second = writeReview(convertTemplates(templatesFromCsv(csv), foods, answers));
  assert.match(second, /\*\*Your answer:\*\* 100 g\n/);
  assert.match(second, /665 kcal/);
});

// ---------------------------------------------------------------- the exports
test('an export whose line endings were changed is refused, because no template would match its text in the database', () => {
  const csv = csvOf(['Plan 1200', 1200, 'Vegetarian', content(['Rice (100 g)', 355])]);
  assert.match(csv, /\r\n$/, 'rows may end that way');
  assert.equal(templatesFromCsv(csv).length, 1);
  assert.equal(templatesFromCsv(csv.replace(/\r\n/g, '\n')).length, 1);
  // Saved by a spreadsheet or an editor: every line now ends the same way, also those inside a template.
  for (const ending of ['\r\n', '\r']) assert.throws(() => templatesFromCsv(csv.replace(/\r?\n/g, ending)), /line endings.*Plan 1200.*Use the export as it was downloaded/s);
  // One template that really holds such an ending, in an export that is otherwise untouched.
  const own = csvOf(['Plan 1200', 1200, 'Vegetarian', content()], ['Typed on Windows', 1400, 'Vegetarian', content().replace(/\n/g, '\r\n')]);
  assert.equal(templatesFromCsv(own).length, 2);
});

// ---------------------------------------------------------------- the SQL
test('the SQL changes only the exported text, one row by id, and never deletes', () => {
  const written = content(['Rice (100 g)', 355], ["Baker's rice (1 g)", 4]);
  const result = convert(csvOf(["Priya's plan", 1200, 'Vegetarian', written], ['Untouched', 1400, 'Vegetarian', JSON.stringify({ breakfast: { name: 'Vegetables', calories: 0 } })]));
  const sql = conversionSql(result);
  assert.ok(sql.includes(createHash('md5').update(written).digest('hex')));
  assert.ok(sql.includes("'Priya''s plan'") && sql.includes("Baker''s rice"), 'quotes are doubled');
  assert.ok(!sql.includes(uuid(2)), 'a template where nothing converts is not in it');
  assert.doesNotMatch(sql.replace(/^--.*$/gm, ''), /\b(delete|insert|truncate|drop|alter)\b/i);
  assert.equal(sql.match(/\bupdate public\./g)!.length, 1);
  assert.throws(() => conversionSql(convert(csvOf(['Untouched', 1400, 'Vegetarian', JSON.stringify({ breakfast: { name: 'Vegetables', calories: 0 } })]))), /nothing to convert/i);
  assert.throws(() => conversionSql(one([['Vegetables', 0]], { Vegetables: 'Gravy 5 g' })), /Gravy/);
});

/** The script itself, on files in a folder of its own. `fill` writes the answer to the only question. */
function onFiles(work: (at: { run: (...args: string[]) => { status: number | null; stdout: string; stderr: string }; fill: (answer: string) => void; path: (name: string) => string; review: string; out: string; paths: string[] }) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'convert-templates-'));
  const path = (name: string) => join(dir, name);
  const [review, out, paths] = [path('review.md'), path('convert.sql'), [path('templates.csv'), path('foods.csv'), path('review.md')]];
  try {
    writeFileSync(paths[0], csvOf(['Plan 1200', 1200, 'Vegetarian', content(['Rice (100 g), Vegetables', 355])]));
    writeFileSync(paths[1], foodCsv);
    work({
      path, review, out, paths,
      run: (...args) => spawnSync(process.execPath, ['--import', 'tsx', 'scripts/convert-meal-templates.ts', ...args], { encoding: 'utf8', cwd: join(import.meta.dirname, '..') }),
      fill: (answer) => writeFileSync(review, readFileSync(review, 'utf8').replace(/(\*\*Your answer:\*\*).*/, `$1 ${answer}`)),
    });
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test('the runs on files: review, fill in, review again, SQL; a bad answer writes no SQL', () => onFiles(({ run, fill, path, review, out, paths }) => {
  assert.equal(run('review', ...paths).status, 0);
  fill('Gravy 100 g');
  const bad = run('sql', ...paths, out);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /Vegetables.*Gravy/s);
  assert.equal(existsSync(out), false);
  fill('100 g');
  assert.equal(run('review', ...paths).status, 0, 'the totals with the answer in them');
  assert.match(readFileSync(review, 'utf8'), /\*\*Your answer:\*\* 100 g/, 'the answer is still there');
  const good = run('sql', ...paths, out);
  assert.equal(good.status, 0, good.stderr);
  assert.match(readFileSync(out, 'utf8'), /"food_name":"Vegetables"/);
  assert.ok(existsSync(path('convert.rollback.sql')));
  assert.notEqual(run('sql', paths[0], paths[1]).status, 0, 'missing paths');
}));

test('no SQL from a file whose totals are not those of its answers', () => onFiles(({ run, fill, review, out, paths }) => {
  const refused = (why: string) => {
    const { status, stderr } = run('sql', ...paths, out);
    assert.equal(status, 1, why);
    assert.match(stderr, /totals in .*review\.md are not the ones this SQL would give.*Run “review”.*owner/s, why);
    assert.equal(existsSync(out), false, why);
  };
  run('review', ...paths);
  fill('100 g');
  refused('answered, but the totals are from before');
  run('review', ...paths);
  fill('150 g');
  refused('another answer than the totals were made with');
  run('review', ...paths);
  const approved = readFileSync(review, 'utf8');
  writeFileSync(review, approved.replace(/check code/i, ''));
  refused('nothing says which answers the totals belong to');
  writeFileSync(review, approved);
  writeFileSync(paths[1], foodCsv.replace(',355,', ',365,'));
  refused('the food list was exported again since');
  writeFileSync(paths[1], foodCsv);
  writeFileSync(review, approved.replace(/\n/g, '\r\n').replace(/\*\*/g, ''));
  assert.equal(run('sql', ...paths, out).status, 0, 'the approved file, also when it was saved another way');
}));

test('running it again never writes over an answer that cannot be placed', () => onFiles(({ run, fill, review, out, paths }) => {
  run('review', ...paths);
  fill('100 g');
  const filled = readFileSync(review, 'utf8');
  for (const changed of [filled.replace('“Vegetables”', '“Greens”'), filled.replace('**Your answer:** 100 g', '100 g')]) {
    writeFileSync(review, changed);
    for (const done of [run('review', ...paths), run('sql', ...paths, out)]) assert.equal(done.status, 1);
    assert.equal(readFileSync(review, 'utf8'), changed);
  }
  // A question that isn't in the file at all: fine for a first look at it, not for the SQL.
  writeFileSync(review, filled.replace(/### 1\.[\s\S]*?(?=\n## )/, 'None.\n'));
  assert.match(run('sql', ...paths, out).stderr, /doesn't ask about “Vegetables”/);
  assert.equal(existsSync(out), false);
}));

test('nothing that came back, and no way back, is written over', () => onFiles(({ run, fill, path, review, out, paths }) => {
  run('review', ...paths);
  fill('100 g');
  const returned = readFileSync(review, 'utf8').replace('### 1.', 'Paneer is 275 on the pack\n\n### 1.');
  writeFileSync(review, returned);
  assert.match(run('review', ...paths).stdout, /as it came back is kept in .*review\.returned\.md.*only the answers are read/is);
  assert.equal(readFileSync(path('review.returned.md'), 'utf8'), returned);
  run('review', ...paths);
  assert.equal(readFileSync(path('review.returned.md'), 'utf8'), returned);
  assert.ok(existsSync(path('review.returned-2.md')));
  assert.equal(run('sql', ...paths, out).status, 0);
  assert.equal(run('sql', ...paths, out).status, 0, 'the same SQL again');
  const back = readFileSync(path('convert.rollback.sql'), 'utf8');
  writeFileSync(paths[0], csvOf(['Another plan', 1200, 'Vegetarian', content(['Rice (100 g), Vegetables', 355])]));
  run('review', ...paths);
  const second = run('sql', ...paths, out);
  assert.equal(second.status, 1);
  assert.match(second.stderr, /convert\.rollback\.sql puts back other templates.*another name/s);
  assert.equal(readFileSync(path('convert.rollback.sql'), 'utf8'), back);
}));

test('an answer may start with the number of its question, as in a message', () => {
  const file = (answer: string) => writeReview(one([['Vegetables', 0]])).replace('**Your answer:**', `**Your answer:** ${answer}`);
  for (const [typed, read] of [['1: 100 g', '100 g'], ['1) 100 g', '100 g'], ['2: 100 g', '2: 100 g'], ['1.5 cups', '1.5 cups'], ['1:2', '1:2']]) assert.deepEqual([...readAnswers(file(typed)).values()], [read]);
});

test('the file says which version is the one to approve', () => {
  const meals: Written[] = [['Rice (100 g), Vegetables', 355]];
  assert.match(writeReview(one(meals)), /you get this file back with the new totals\. \*\*Approve that one, not this one\.\*\*/);
  assert.match(writeReview(one(meals, { Vegetables: '100 g' })), /totals below include your answers.*approve/is);
  assert.doesNotMatch(writeReview(one(meals, { Vegetables: '100 g' })), /not this one/);
  assert.match(writeReview(one(meals, { Vegetables: 'Gravy 100 g' })), /not this one/, 'an answer that could not be used is not in the totals');
  // Leaving a question empty is an answer too, as long as another one is filled in.
  assert.match(writeReview(one([...meals, ['Cashew (5 pcs)', 55]], { Vegetables: '100 g' })), /totals below include your answers.*1 question is open.*stay as they are written/is);
});

test('“80 g” and “80g” are the same text: one question, one answer', () => {
  const meals: Written[] = [['Boiled Rice (80 g)', 284], ['Boiled Rice (80g)', 284], ['Boiled rice (80 G)', 284]];
  assert.deepEqual(one(meals).questions.map((q) => [q.text, q.uses]), [['Boiled Rice (80 g)', 3]]);
  const answered = one(meals, { 'Boiled Rice (80g)': 'Rice' });
  assert.deepEqual(answered.templates[0].meals.slice(0, 3).map((m) => m.parts[0].food), Array(3).fill('Rice — 80 g'));
  // Another amount is another question, and so is a space that isn't between a number and its unit.
  assert.equal(new Set(['Rice (40 g)', 'Rice (400 g)', 'Vitamin B 12', 'Vitamin B12'].map(answerKey)).size, 4);
});

// ---------------------------------------------------------------- the 27 shared templates, with the foods of the small import
const savedAnswers = () => readAnswers(readFileSync(join(import.meta.dirname, '../data/meal-templates/answers.md'), 'utf8'));

test('the drinks of the live templates convert', () => {
  const [breakfast, evening] = ['Wheat Bread (2 pcs), Green Tea (1 cup)', 'Low Fat Milk (200ml), Tea/Coffee (1 cup)'];
  const live = JSON.stringify({ breakfast: { name: breakfast, calories: 140 }, mid_morning_snack: { name: 'Banana (100g)', calories: 89 }, lunch: { name: 'Rice (40g)', calories: 142 }, evening_snack: { name: evening, calories: 120 }, dinner: { name: 'Vegetables', calories: 0 } }, null, 2);
  const { templates: [t] } = convertTemplates([{ id: id(1), name: 'Plan', calories: 1200, diet: 'Vegetarian', content: live, coachId: null }], trialFoods(), savedAnswers());
  const foodsOf = (n: number) => t.meals[n].converted?.items.map((i) => [i.food_name, i.quantity, i.unit]);
  assert.deepEqual(foodsOf(0), [['Whole wheat bread', 2, 'slice'], ['Green tea', 1, 'cup']]);
  assert.deepEqual(foodsOf(3), [['Low fat milk', 200, 'ml'], ['Tea or coffee (no milk)', 1, 'cup']]);
  assert.deepEqual(foodsOf(4), [['Mixed vegetables (cooked)', 150, 'g']]);
});

test('all 27 seed templates convert with the template foods', () => {
  for (const live of [false, true]) {
    const result = convertTemplates(seedTemplates({ live }), trialFoods(), savedAnswers());
    assert.deepEqual([result.templates.length, result.leftAlone], [27, []]);
    assert.deepEqual(result.questions.filter((q) => !q.becomes || q.problem).map((q) => q.text), [], 'no open question');
    assert.deepEqual(result.templates.flatMap((t) => t.meals.filter((m) => !m.converted).map((m) => m.written.description)), [], 'no meal is left as text');
    assert.ok(result.templates.every((t) => t.meals.length === 5));
    // The amounts are those of the text: only the vegetables had none.
    for (const m of result.templates.flatMap((t) => t.meals)) {
      assert.equal(m.converted!.items.length, m.parts.length);
      m.converted!.items.forEach((item, i) => assert.equal(item.quantity, Number(m.parts[i].text.match(/\d+/)?.[0] ?? 150), m.parts[i].text));
    }
    // Nothing in the answers is unused, so none of them is about a text that was misspelled.
    if (live) assert.deepEqual(checkAnswers(result, savedAnswers(), true), []);
  }
});

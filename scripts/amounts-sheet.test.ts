// The sheet with the new amounts for the head coach (docs/superpowers/plans/2026-12-25-meal-template-amounts.md, Task 4). Trial values only.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fromTemplateContent } from '../client/src/lib/nutrition/plan-io';
import { seedTemplates, trialFoods, trialFoodsCsv } from './fixtures/template-foods';
import { parseCsvObjects, toCsv } from './food-list/csv';
import { checkSheet, fittedConversion, planAmounts, readAmounts, remarks, withCoachAmounts, writeAmounts, type SheetDay } from './template-conversion/amounts-sheet';
import { convertTemplates } from './template-conversion/convert';
import { readAnswers } from './template-conversion/read-review';
import { checkCode } from './template-conversion/review';

const ANSWERS = join(import.meta.dirname, '../data/meal-templates/answers.md');
const FOODS = trialFoods();
const convert = (rows = seedTemplates({ live: true })) => convertTemplates(rows, FOODS, readAnswers(readFileSync(ANSWERS, 'utf8')));
const CONVERSION = convert();
const DAYS = planAmounts(CONVERSION, FOODS);
const FIRST = writeAmounts(CONVERSION, DAYS);

type Line = Record<string, string>;
const lines = (csv: string): Line[] => parseCsvObjects(csv);
const save = (rows: Line[]) => toCsv([Object.keys(rows[0]), ...rows.map((r) => Object.values(r))]);
const at = (template: string, meal: string, food = '') => (l: Line) => l.template === template && l.meal === meal && (!food || l.food === food);
const total = (csv: string, template: string) => lines(csv).find(at(template, 'DAY TOTAL'))!;
/** The sheet as it comes back: what the coach typed in one column of some lines. */
const filled = (csv: string, ...edits: [template: string, meal: string, food: string, column: 'coach_amount' | 'note', text: string][]) => {
  const rows = lines(csv);
  for (const [template, meal, food, column, text] of edits) rows.find(at(template, meal, food))![column] = text;
  return save(rows);
};
/** What `review` does with a sheet that is there already. */
const again = (csv: string) => {
  const sheet = readAmounts(csv);
  checkSheet(DAYS, sheet);
  const days = withCoachAmounts(DAYS, sheet);
  return { days, csv: writeAmounts(CONVERSION, days, sheet) };
};
const dayOf = (days: SheetDay[], label: string) => days.find((d) => d.label === label)!;
const BREAD = ['Non-Vegetarian 1800', 'Breakfast', 'Whole wheat bread'] as const;

test('every food of every template is there once', () => {
  const rows = lines(FIRST);
  assert.deepEqual(Object.keys(rows[0]), ['template', 'meal', 'food', 'old_amount', 'new_amount', 'unit', 'kcal', 'changed', 'coach_amount', 'note']);
  const written = CONVERSION.templates.flatMap((t) => t.meals.flatMap((m) => m.converted!.items.map((i) => `${t.diet} ${t.calories}|${m.meal.key}|${i.food_name}`)));
  const foods = rows.filter((l) => l.food && l.meal !== 'DAY TOTAL');
  const KEYS: Record<string, string> = { Breakfast: 'breakfast', 'Mid-morning snack': 'mid_morning_snack', Lunch: 'lunch', 'Evening snack': 'evening_snack', Dinner: 'dinner' };
  assert.equal(new Set(written).size, written.length);
  assert.deepEqual(foods.map((l) => `${l.template}|${KEYS[l.meal]}|${l.food}`).sort(), [...written].sort());
  assert.equal(rows.filter((l) => l.meal === 'DAY TOTAL').length, 27);
});

test('a line says what changes, as the phone will show it', () => {
  const line = (template: string, meal: string, food: string) => { const l = lines(FIRST).find(at(template, meal, food))!; return [l.old_amount, l.new_amount, l.unit, l.kcal, l.changed]; };
  assert.deepEqual(line(...BREAD), ['4 slices', '2 slices', 'slice', '162', 'yes']);
  assert.deepEqual(line('Non-Vegetarian 1800', 'Lunch', 'White rice (raw)'), ['55 g', '55 g', 'g', '201', '']);
  assert.deepEqual(line('Vegetarian 1200', 'Breakfast', 'Mixed vegetables (cooked)'), ['no amount', '150 g', 'g', '45', 'new']);
  assert.deepEqual(line('Vegetarian 1200', 'Mid-morning snack', 'Banana'), ['100 g', '1 medium', 'medium', '107', 'unit']);
  assert.match(lines(FIRST).find((l) => l.food === 'Low fat milk')!.note, /^\[.*whole milk.*\]$/);
  assert.ok(lines(FIRST).every((l) => l.coach_amount === ''));
});

test('a day has the written calories, the real ones before, and the numbers after', () => {
  const day = total(FIRST, 'Non-Vegetarian 1800');
  const { template: t } = dayOf(DAYS, 'Non-Vegetarian 1800');
  assert.equal(day.food, 'Target 1,800 kcal and 135 g protein');
  assert.equal(day.old_amount, `${t.before.calories.toLocaleString('en-US')} kcal written, ${t.after.calories.toLocaleString('en-US')} real`);
  assert.match(day.new_amount, /^1,80\d kcal, protein 14\d(\.\d)? g, carbs \d+(\.\d)? g, fat \d+(\.\d)? g \(2\d%\)$/);
  assert.equal(day.note, '');
});

test('an edited amount is used as written', () => {
  const { days, csv } = again(filled(FIRST, [...BREAD, 'coach_amount', '3']));
  assert.equal(dayOf(days, BREAD[0]).meals[0].items[0].quantity, 3);
  const [before, after] = [total(FIRST, BREAD[0]), total(csv, BREAD[0])];
  assert.equal(Number(after.kcal) - Number(before.kcal), 81);
  const line = lines(csv).find(at(...BREAD))!;
  assert.deepEqual([line.new_amount, line.coach_amount, line.kcal, line.changed], ['2 slices', '3', '243', 'yes']);
  assert.equal(again(csv).csv, csv, 'a second run changes nothing more');
  // With its unit, or as a spreadsheet writes it, it is the same number.
  for (const typed of ['3 slices', '3 slice', ' 3 ', '3.0', '3.00']) assert.equal(dayOf(again(filled(FIRST, [...BREAD, 'coach_amount', typed])).days, BREAD[0]).meals[0].items[0].quantity, 3, typed);
  for (const typed of ['0', '-2', 'two', '3 g', '2-3', '1,00']) assert.throws(() => readAmounts(filled(FIRST, [...BREAD, 'coach_amount', typed])), /Non-Vegetarian 1800, Breakfast, Whole wheat bread/, typed);
});

test('a day that breaks a rule is marked', () => {
  const note = (csv: string, template: string) => total(csv, template).note;
  // 5 slices: 1,804 + 243 kcal.
  const { csv, days } = again(filled(FIRST, [...BREAD, 'coach_amount', '5']));
  assert.match(note(csv, BREAD[0]), /^\[2,0\d\d kcal, and it should be 1,764 to 1,836.*\]$/);
  assert.equal(dayOf(days, BREAD[0]).meals[0].items[0].quantity, 5, 'and not corrected');
  // Off its step or limits, or a food that the rules keep the same everywhere.
  assert.match(note(again(filled(FIRST, ['Non-Vegetarian 1800', 'Lunch', 'White rice (raw)', 'coach_amount', '82'])).csv, 'Non-Vegetarian 1800'), /White rice \(raw\) at lunch: 82 g is not in steps of 5 g/);
  assert.match(note(again(filled(FIRST, ['Non-Vegetarian 1800', 'Lunch', 'White rice (raw)', 'coach_amount', '125'])).csv, 'Non-Vegetarian 1800'), /125 g is not between 30 g and 120 g/);
  assert.match(note(again(filled(FIRST, ['Vegetarian 1200', 'Breakfast', 'Mixed vegetables (cooked)', 'coach_amount', '100'])).csv, 'Vegetarian 1200'), /Mixed vegetables \(cooked\) at breakfast: 100 g, where the rules have 150 g in every meal/);
  // Less than the level below: the mark is on the day that has less, also when the lower one was edited.
  const more = again(filled(FIRST, ['Non-Vegetarian 1600', 'Breakfast', 'Whole wheat bread', 'coach_amount', '4'])).csv;
  assert.match(note(more, 'Non-Vegetarian 1800'), /Whole wheat bread at breakfast: 2 slices, less than the 4 slices at 1,600 kcal/);
});

test('the coach’s “ok” holds for the totals it was given for, and other words stay', () => {
  const broken = again(filled(FIRST, [...BREAD, 'coach_amount', '5'])).csv;
  const okayed = (csv: string) => dayOf(again(csv).days, BREAD[0]).okayed;
  const mark = total(broken, BREAD[0]).note;
  assert.equal(okayed(broken), false);
  for (const text of ['ok', 'OK.', `ok ${mark}`, `${mark} ok`, 'Okay, they train twice a day']) assert.equal(okayed(filled(broken, [BREAD[0], 'DAY TOTAL', '', 'note', text])), true, text);
  for (const text of ['not ok', 'is this ok?', mark.replace(']', ' ok]'), 'looks wrong']) assert.equal(okayed(filled(broken, [BREAD[0], 'DAY TOTAL', '', 'note', text])), false, text);
  // Given before the new totals were seen, it doesn't count.
  const early = filled(FIRST, [...BREAD, 'coach_amount', '5'], [BREAD[0], 'DAY TOTAL', '', 'note', 'ok']);
  assert.equal(okayed(early), false);
  assert.doesNotMatch(total(again(early).csv, BREAD[0]).note, /\bok\b/);
  // Kept through another run, and so is what is written on a food.
  const kept = again(filled(broken, [BREAD[0], 'DAY TOTAL', '', 'note', 'ok'], [...BREAD, 'note', 'they like toast'])).csv;
  assert.equal(total(kept, BREAD[0]).note, `ok ${mark}`);
  assert.equal(okayed(kept), true);
  assert.equal(lines(kept).find(at(...BREAD))!.note, 'they like toast');
});

test('what the coach writes anywhere else is never passed over in silence', () => {
  const said = (csv: string) => { const sheet = readAmounts(csv); checkSheet(DAYS, sheet); return remarks(DAYS, withCoachAmounts(DAYS, sheet), sheet); };
  const NV20 = ['Non-Vegetarian 2000', 'DAY TOTAL', '', 'note'] as const;
  assert.deepEqual(said(FIRST), []);
  // Words on a food or on a day, also on a day that breaks no rule.
  assert.deepEqual(said(filled(FIRST, [...NV20, 'NOT ok, too much rice'], ['Non-Vegetarian 2200', 'Lunch', 'White rice (raw)', 'note', 'please make this 50 g'])),
    ['Non-Vegetarian 2000, DAY TOTAL: “NOT ok, too much rice”', 'Non-Vegetarian 2200, Lunch, White rice (raw): “please make this 50 g”']);
  assert.deepEqual(said(filled(FIRST, [...NV20, 'ok'])), []);
  // An “ok” with a condition isn't one.
  const broken = again(filled(FIRST, [...BREAD, 'coach_amount', '5'])).csv;
  for (const text of ['ok but only once the milk is back to 200 ml', 'ok, except the rice', 'ok if they train', 'Okay, make the rice 50 g', 'ok after 1 January', 'ok, not the milk']) {
    assert.equal(dayOf(again(filled(broken, [BREAD[0], 'DAY TOTAL', '', 'note', text])).days, BREAD[0]).okayed, false, text);
    assert.deepEqual(said(filled(broken, [BREAD[0], 'DAY TOTAL', '', 'note', text])), [`Non-Vegetarian 1800, DAY TOTAL: “${text}”`]);
  }
  // Words in brackets of the coach's own, on a line with our brackets.
  const MILK = ['Vegetarian 1200', 'Evening snack', 'Low fat milk'] as const;
  const ours = lines(FIRST).find(at(...MILK))!.note;
  for (const text of [`[250 ml] ${ours}`, `[250 ml ${ours}`]) assert.match(said(filled(FIRST, [...MILK, 'note', text])).join(), /Low fat milk: .*250 ml/, text);
  const mark = total(broken, BREAD[0]).note;
  assert.match(said(filled(broken, [BREAD[0], 'DAY TOTAL', '', 'note', mark.replace(']', ' too much bread]')])).join(), /DAY TOTAL: .*too much bread/);
  // Numbers typed over ours.
  const typed = (key: (l: Line) => boolean, column: string, text: string) => save(lines(FIRST).map((l) => (key(l) ? { ...l, [column]: text } : l)));
  assert.deepEqual(said(typed(at(...BREAD), 'kcal', '100')), ['Non-Vegetarian 1800, Breakfast, Whole wheat bread, kcal: “100” in the sheet, “162” in this run']);
  assert.match(said(typed(at(...BREAD), 'changed', 'no')).join(), /changed: “no” in the sheet, “yes” in this run/);
  assert.match(said(typed(at('Vegetarian 1200', 'DAY TOTAL'), 'new_amount', '1,250 kcal')).join(), /DAY TOTAL, new_amount: “1,250 kcal” in the sheet/);
  const refuses = (csv: string, why: RegExp) => assert.throws(() => said(csv), why);
  refuses(typed(at('Vegetarian 1200', 'DAY TOTAL'), 'food', 'Target 1,200 kcal and 100 g protein'), /Vegetarian 1200, DAY TOTAL.*100 g protein.*fit-rules\.json/s);
  refuses(typed(at(...BREAD), 'old_amount', '3 slices'), /Whole wheat bread.*“3 slices” in old_amount/s);
  refuses(typed(at('Vegetarian 1400', 'Dinner', 'Almonds'), 'unit', 'g'), /Almonds.*“g” in unit/s);
  // A column of the coach's own, with or without a name. An empty one, as a spreadsheet may add, is nothing.
  const rows = FIRST.trimEnd().split('\r\n');
  const wider = (head: string, cell: string) => rows.map((r, i) => `${r},${i === 0 ? head : i === 5 ? cell : ''}`).join('\r\n');
  for (const head of ['comments', '']) refuses(wider(head, 'too much milk'), /too much milk.*note/s);
  assert.deepEqual(said(wider('', '')), []);
  // The first coach's amount that was given before: its totals are old, and nothing was typed over.
  assert.deepEqual(said(broken), []);
});

test('a sheet with a missing line is refused', () => {
  const rows = lines(FIRST);
  const without = (test: (l: Line) => boolean) => () => { const sheet = readAmounts(save(rows.filter((l) => !test(l)))); checkSheet(DAYS, sheet); };
  assert.throws(without(at(...BREAD)), /Non-Vegetarian 1800, Breakfast, Whole wheat bread.*isn't there/s);
  assert.throws(without(at('Vegetarian 1200', 'DAY TOTAL')), /Vegetarian 1200, DAY TOTAL/);
  assert.throws(without((l) => l.template.startsWith('Check code')), /check code/i);
  assert.throws(() => checkSheet(DAYS, readAmounts(save(rows.map((l) => (at(...BREAD)(l) ? { ...l, food: 'Brown bread' } : l))))), /Brown bread/);
  // The coach's number in the wrong column would be lost.
  assert.throws(() => checkSheet(DAYS, readAmounts(save(rows.map((l) => (at(...BREAD)(l) ? { ...l, new_amount: '3 slices' } : l))))), /“3 slices”.*“2 slices”.*coach_amount/s);
  assert.throws(() => readAmounts(save([...rows, rows.find(at(...BREAD))!])), /Whole wheat bread.*twice/s);
  assert.throws(() => readAmounts('a;b;c\n1;2;3\n'), /columns/);
});

test('a changed export makes the sheet out of date', () => {
  assert.equal(readAmounts(FIRST).code, checkCode(fittedConversion(CONVERSION, DAYS)));
  // An amount that the sheet's totals don't have yet.
  const edited = withCoachAmounts(DAYS, readAmounts(filled(FIRST, [...BREAD, 'coach_amount', '3'])));
  assert.notEqual(checkCode(fittedConversion(CONVERSION, edited)), readAmounts(FIRST).code);
  // A template that was saved again with another text, though every amount is the same.
  const rows = seedTemplates({ live: true });
  const changed = convert(rows.map((r, i) => (i === 0 ? { ...r, content: r.content.replace('"calories": 310', '"calories": 311') } : r)));
  assert.notEqual(checkCode(fittedConversion(changed, planAmounts(changed, FOODS))), readAmounts(FIRST).code);
});

test('what goes to the database: the same template with the new amounts, and the targets of the sheet', () => {
  const { templates } = fittedConversion(CONVERSION, DAYS);
  assert.equal(templates.length, 27);
  // The protein target is the one that the sheet shows and the coach confirms, not what the day happens to have.
  for (const t of templates) assert.equal(total(FIRST, `${t.diet} ${t.calories}`).food, `Target ${t.calories.toLocaleString('en-US')} kcal and ${fromTemplateContent(t.content!).targets.protein} g protein`);
  for (const t of templates) {
    const plan = fromTemplateContent(t.content!);
    const day = DAYS.find((d) => d.template.id === t.id)!;
    assert.deepEqual(plan.meals.map((m) => [m.key, m.items]), JSON.parse(JSON.stringify(day.meals.map((m) => [m.key, m.items]))));
    assert.deepEqual(plan.targets, { ...day.totals, calories: t.calories, protein: day.target.protein });
    assert.deepEqual([plan.dietType, t.old, t.after], [t.diet, CONVERSION.templates.find((x) => x.id === t.id)!.old, day.totals]);
  }
});

test('a text without an answer, or two templates for the same clients, stop the sheet', () => {
  assert.throws(() => planAmounts(convertTemplates(seedTemplates({ live: true }), FOODS, new Map()), FOODS), /“Vegetables”/);
  const rows = seedTemplates({ live: true });
  assert.throws(() => planAmounts(convert([...rows, { ...rows[0], id: 'other' }]), FOODS), /Vegetarian 1200.*twice/);
});

test('the command makes the sheet, and keeps the one that came back', () => {
  const dir = mkdtempSync(join(tmpdir(), 'amounts-'));
  const file = (name: string) => join(dir, name);
  const rows = seedTemplates({ live: true });
  writeFileSync(file('templates.csv'), toCsv([['id', 'name', 'calories_target', 'diet_type', 'content', 'coach_id'], ...rows.map((r) => [r.id, r.name, String(r.calories), r.diet, r.content, ''])]));
  writeFileSync(file('foods.csv'), trialFoodsCsv());
  const review = () => spawnSync('npx', ['tsx', 'scripts/fit-meal-templates.ts', 'review', file('templates.csv'), file('foods.csv'), ANSWERS, file('amounts.csv')], { cwd: join(import.meta.dirname, '..'), encoding: 'utf8' });
  try {
    const first = review();
    assert.equal(first.status, 0, first.stderr);
    assert.match(first.stdout, /27 templates.*0 break a rule/s);
    assert.equal(readFileSync(file('amounts.csv'), 'utf8').replace(/^\ufeff/, ''), FIRST);
    writeFileSync(file('amounts.csv'), filled(FIRST, [...BREAD, 'coach_amount', '5']));
    const second = review();
    assert.equal(second.status, 0, second.stderr);
    assert.match(second.stdout, /Non-Vegetarian 1800: 2,0\d\d kcal/);
    assert.doesNotMatch(second.stdout, /also wrote/);
    writeFileSync(file('amounts.csv'), filled(readFileSync(file('amounts.csv'), 'utf8').replace(/^\ufeff/, ''), [...BREAD, 'note', 'or 2 rotis']));
    assert.match(review().stdout, /also wrote.*nothing was changed for it.*Whole wheat bread: “or 2 rotis”/is);
    rmSync(file('amounts.returned-2.csv'));
    assert.deepEqual(readdirSync(dir).sort(), ['amounts.csv', 'amounts.returned.csv', 'foods.csv', 'templates.csv']);
    writeFileSync(file('amounts.csv'), save(lines(FIRST).slice(1)));
    const refused = review();
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /isn't there/);
    assert.equal(readFileSync(file('amounts.csv'), 'utf8'), save(lines(FIRST).slice(1)), 'a refused sheet is not written over');
    assert.equal(readFileSync(ANSWERS, 'utf8').includes('Option'), false);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('SQL is only made from the approved sheet', () => {
  const dir = mkdtempSync(join(tmpdir(), 'amounts-sql-'));
  const file = (name: string) => join(dir, name);
  const exportOf = (rows: ReturnType<typeof seedTemplates>) => toCsv([['id', 'name', 'calories_target', 'diet_type', 'content', 'coach_id'], ...rows.map((r) => [r.id, r.name, String(r.calories), r.diet, r.content, ''])]);
  const rows = seedTemplates({ live: true });
  writeFileSync(file('templates.csv'), exportOf(rows));
  writeFileSync(file('foods.csv'), trialFoodsCsv());
  const run = (step: 'review' | 'sql', ...more: string[]) => spawnSync(process.execPath, ['--import', 'tsx', 'scripts/fit-meal-templates.ts', step, file('templates.csv'), file('foods.csv'), ANSWERS, file('amounts.csv'), ...more], { cwd: join(import.meta.dirname, '..'), encoding: 'utf8' });
  const refused = (why: RegExp) => {
    const { status, stderr } = run('sql', file('new.sql'));
    assert.equal(status, 1);
    assert.match(stderr, why);
    assert.deepEqual(readdirSync(dir).filter((name) => name.endsWith('.sql')), [], 'and nothing is written');
  };
  try {
    assert.equal(run('sql').status, 2, 'the name of the SQL file is missing');
    // An amount whose totals the coach hasn't seen, then a day that breaks a rule, then the coach's “ok” beside it.
    writeFileSync(file('amounts.csv'), filled(FIRST, [...BREAD, 'coach_amount', '5']));
    refused(/totals .* are not the ones this SQL would give.*“review”/s);
    const { csv } = again(filled(FIRST, [...BREAD, 'coach_amount', '5']));
    writeFileSync(file('amounts.csv'), csv);
    refused(/Non-Vegetarian 1800: 2,0\d\d kcal, and it should be 1,764 to 1,836.*“ok”/s);
    // The day above now has less bread than this one. An “ok” counts for its own day only.
    const above = 'Non-Vegetarian 2000';
    writeFileSync(file('amounts.csv'), filled(csv, [BREAD[0], 'DAY TOTAL', '', 'note', 'ok']));
    refused(/break a rule[^\n]*\n- Non-Vegetarian 2000: Whole wheat bread at breakfast: 4 slices, less than the 5 slices at 1,800 kcal\nThe coach/);
    // Something the coach wrote on a day that breaks no rule.
    const okayed = filled(csv, [BREAD[0], 'DAY TOTAL', '', 'note', 'ok'], [above, 'DAY TOTAL', '', 'note', 'ok, they run']);
    writeFileSync(file('amounts.csv'), filled(okayed, ['Vegetarian 2000', 'DAY TOTAL', '', 'note', 'NOT ok, too much rice']));
    refused(/Vegetarian 2000, DAY TOTAL: “NOT ok, too much rice”/);
    writeFileSync(file('amounts.csv'), okayed);
    const done = run('sql', file('new.sql'));
    assert.equal(done.status, 0, done.stderr);
    assert.match(done.stdout, /Non-Vegetarian 2000: 2,0\d\d kcal, marked “ok, they run”/);
    assert.deepEqual(readdirSync(dir).filter((name) => name.endsWith('.sql')).sort(), ['new.rollback.sql', 'new.sql']);
    const [sql, back] = ['new.sql', 'new.rollback.sql'].map((name) => readFileSync(file(name), 'utf8'));
    assert.match(sql, /^-- .*amounts of the approved sheet.*scripts\/fit-meal-templates\.ts/s);
    assert.doesNotMatch(sql, /convert-meal-templates|review file/);
    // Other SQL under the same name would lose the way back that may still be needed.
    writeFileSync(file('amounts.csv'), FIRST);
    const other = run('sql', file('new.sql'));
    assert.equal(other.status, 1);
    assert.match(other.stderr, /new\.rollback\.sql puts back other templates/);
    assert.deepEqual(['new.sql', 'new.rollback.sql'].map((name) => readFileSync(file(name), 'utf8')), [sql, back]);
    rmSync(file('new.sql')); rmSync(file('new.rollback.sql'));
    // An export without one of the templates: no sheet either, because the levels next to it would have nothing to compare with.
    writeFileSync(file('templates.csv'), exportOf(rows.slice(1)));
    refused(/26 shared templates.*27/s);
    assert.equal(run('review').status, 1);
    // One made after the SQL was run, when only a template that was left alone is still text.
    const done27 = fittedConversion(CONVERSION, DAYS).templates;
    writeFileSync(file('templates.csv'), exportOf(rows.map((r, i) => (i === 0 ? r : { ...r, content: done27.find((t) => t.id === r.id)!.content! }))));
    rmSync(file('amounts.csv'));
    const after = run('review');
    assert.equal(after.status, 1);
    assert.match(after.stderr, /26 of the shared templates have foods already.*rollback/s);
    assert.ok(!readdirSync(dir).includes('amounts.csv'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

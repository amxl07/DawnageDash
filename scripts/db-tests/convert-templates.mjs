// The template conversion from end to end, on a throwaway local Postgres only:
//   sh scripts/db-tests/with-local-pg.sh scripts/db-tests/convert-templates.mjs
// Puts templates and foods in the database, exports both to CSV, runs scripts/convert-meal-templates.ts on the files (review, an
// answer, review, SQL), and runs that SQL. Then checks that only untouched shared templates changed, and that the rollback puts the text back.
// Ends with the 27 shared templates of the repo's seed files and scripts/fit-meal-templates.ts: the sheet, a number of the coach, the SQL,
// the checks of docs/review/meal-template-amounts-runbook.md as they are written there, and the way back.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { tsImport } from 'tsx/esm/api';

const root = path.resolve(import.meta.dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const url = process.env.LOCAL_DATABASE_URL;
if (!url || !/@(localhost|127\.0\.0\.1)[:/]/.test(url)) {
  console.error('LOCAL_DATABASE_URL must point at a throwaway local database (use with-local-pg.sh).');
  process.exit(2);
}
const db = new pg.Client({ connectionString: url });
await db.connect();
const q = (sql, params) => db.query(sql, params);

let failed = 0;
async function step(name, work) {
  try { await work(); console.log(`ok - ${name}`); } catch (error) {
    failed += 1;
    console.log(`not ok - ${name}\n  ${String(error.stack).split('\n').slice(0, 6).join('\n  ')}`);
  }
}

// ---------------------------------------------------------------- data: made up
await q(read('scripts/db-tests/local-supabase-stub.sql'));
const coach = randomUUID();
await q(`insert into public.users (id, role) values ($1, 'coach')`, [coach]);
for (const [name, size, unit, ...n] of [['Rice', 100, 'g', 355, 9, 78, 0], ['Almonds', 1, 'pcs', 7, 0.25, 0.26, 0.6], ['Vegetables', 100, 'g', 30, 1.5, 5, 0.2], ['Cashew Nuts', 1, 'pcs', 11, 0.36, 0.88, 0.6],
  ['Oats', 100, 'g', 389, 16.9, 66.3, 6.9], ['Banana', 100, 'g', 89, 1.1, 22.8, 0.3]]) {
  await q(`insert into public.food_items (name, serving_size, serving_unit, calories, protein, carbs, fats) values ($1, $2, $3, $4, $5, $6, $7)`, [name, size, unit, ...n]);
}
const KEYS = ['breakfast', 'mid_morning_snack', 'lunch', 'evening_snack', 'dinner'];
const written = (lunch, note = '') => `{\n${KEYS.map((key) => `  "${key}": {\n     "name": "${key === 'lunch' ? lunch : `Almonds (10 pcs)${note}`}",\n    "calories": ${key === 'lunch' ? 355 : 70}, "protein": 2.5, "carbs": 2.6, "fats": 6\n  }`).join(',\n')}\n}`;
const add = async (name, kcal, diet, content, owner = null) =>
  (await q(`insert into public.meal_templates (name, calories_target, diet_type, content, coach_id, updated_at) values ($1, $2, $3, $4, $5, '2026-01-11 23:36:43.465833') returning id`, [name, kcal, diet, content, owner])).rows[0].id;
const id = {
  plain: await add("Coach's café plan", 1200, 'Vegetarian', written('Rice (100 g), Vegetables')),
  half: await add('Half', 1400, 'Vegetarian', written('Rice (100 g), Raisins (5 g)')),
  edited: await add('Edited', 1600, 'Vegetarian', written('Rice (100 g)')),
  space: await add('One space', 1800, 'Vegetarian', written('Rice (100 g)')),
  moved: await add('Moved', 2000, 'Vegetarian', written('Rice (100 g)')),
  taken: await add('Now a coach’s', 2200, 'Vegetarian', written('Rice (100 g)')),
  gone: await add('Gone', 2400, 'Vegetarian', written('Rice (100 g)')),
  corrected: await add('Food corrected', 2600, 'Vegetarian', written('Oats (50 g), Banana (100 g)')),
  own: await add('A coach’s own', 1200, 'Vegetarian', written('Rice (100 g)'), coach),
};
const rows = async () => Object.fromEntries((await q('select * from public.meal_templates')).rows.map((r) => [r.id, r]));

// ---------------------------------------------------------------- the files: export, review, answer, SQL
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'convert-templates-'));
const file = (name) => path.join(dir, name);
/** Every value in quotes, null as nothing: the same shape as the live export. */
const exportCsv = async (table) => {
  const { rows: data, fields } = await q(`select * from public.${table}`);
  const text = (v) => (v instanceof Date ? v.toISOString() : typeof v === 'object' ? JSON.stringify(v) : String(v));
  const cell = (v) => (v === null ? '' : `"${text(v).replace(/"/g, '""')}"`);
  fs.writeFileSync(file(`${table}.csv`), `${[fields.map((f) => f.name).join(','), ...data.map((r) => fields.map((f) => cell(r[f.name])).join(','))].join('\n')}\n`);
};
const run = (...args) => {
  const done = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/convert-meal-templates.ts', args[0], file('meal_templates.csv'), file('food_items.csv'), ...args.slice(1)], { cwd: root, encoding: 'utf8' });
  assert.equal(done.status, 0, done.stderr);
};
await exportCsv('meal_templates');
await exportCsv('food_items');
const exported = await rows();
run('review', file('review.md'));
fs.writeFileSync(file('review.md'), fs.readFileSync(file('review.md'), 'utf8').replace(/(### \d+\. “Vegetables”[\s\S]*?\*\*Your answer:\*\*)/, '$1 100 g'));
run('review', file('review.md'));   // the totals with the answer: what the owner approves
run('sql', file('review.md'), file('convert.sql'));
const sql = fs.readFileSync(file('convert.sql'), 'utf8');
const rollback = fs.readFileSync(file('convert.rollback.sql'), 'utf8');

/** Runs a file as the SQL editor does, and gives the rows of its last statement: template -> result. */
const apply = async (text) => {
  const results = [await q(text)].flat();
  return Object.fromEntries(results.at(-1).rows.map((r) => [r.template, r.result]));
};

// ---------------------------------------------------------------- the checks
await step('before migration 18 it refuses and changes nothing', async () => {
  await assert.rejects(q(sql), /Apply migration 18 first/);
  assert.deepEqual(await rows(), exported);
});

await step('also when it runs one statement at a time, as psql does, and goes on after the error', async () => {
  let last;
  for (const statement of sql.split(/(?<=;)\n\n/)) last = await q(statement).catch((error) => error);
  assert.deepEqual(await rows(), exported);
  assert.deepEqual([...new Set(last.rows.map((r) => r.result))], ['not changed: apply migration 18 first']);
});

await q(read('sqlmigrationfiles/2026-12-21_18_meal_items_and_reviews.sql'));

// What people did between the export and the SQL.
await q(`update public.meal_templates set content = $2 where id = $1`, [id.edited, written('Rice (100 g)', ' and a note')]);
await q(`update public.meal_templates set content = content || ' ' where id = $1`, [id.space]);
await q(`update public.meal_templates set calories_target = 2050 where id = $1`, [id.moved]);
await q(`update public.meal_templates set coach_id = $2 where id = $1`, [id.taken, coach]);
await q(`delete from public.meal_templates where id = $1`, [id.gone]);
await q(`update public.food_items set calories = 370 where name = 'Oats'`);
await q(`update public.food_items set hidden = false, verified = true, diet_tag = 'veg' where name = 'Rice'`);   // reviewed, with the same numbers
const late = await add('Added later', 2800, 'Vegetarian', written('Rice (100 g)'));
const before = await rows();

let converted;
await step('converts the untouched shared templates and leaves every changed row alone', async () => {
  assert.deepEqual(await apply(sql), {
    "Coach's café plan": 'converted',
    Half: 'converted',
    Edited: 'left alone: it was changed since the export',
    'One space': 'left alone: it was changed since the export',
    Moved: 'left alone: it was changed since the export',
    'Now a coach’s': 'left alone: it was changed since the export',
    Gone: 'left alone: it no longer exists',
    'Food corrected': 'left alone: changed in the food list since the export: Oats',
  });
  converted = await rows();
  assert.deepEqual(Object.keys(converted).sort(), Object.keys(before).sort(), 'no row added or removed');
  for (const [key, row] of Object.entries(converted)) {
    if (key === id.plain || key === id.half) continue;
    assert.deepEqual(row, before[key], row.name);
  }
  assert.ok(late in converted && id.own in converted);
});

await step('in a converted row only the content and the time of the change are different', async () => {
  for (const key of [id.plain, id.half]) {
    const { content: _c, updated_at: when, ...rest } = converted[key];
    const { content: _o, updated_at: _w, ...old } = before[key];
    assert.deepEqual(rest, old);
    assert.ok(Date.now() - when.getTime() < 24 * 60 * 60 * 1000);
  }
});

await step('the new content holds foods where every part was clear, and the old text and numbers where not', async () => {
  const plain = JSON.parse(converted[id.plain].content);
  assert.deepEqual([plain.version, plain.dietType, plain.targets.calories], [2, 'Vegetarian', 1200]);
  assert.deepEqual(plain.lunch.items.map((i) => [i.food_name, i.quantity, i.unit]), [['Rice', 100, 'g'], ['Vegetables', 100, 'g']]);
  assert.deepEqual([plain.lunch.name, plain.lunch.calories], ['Rice and Vegetables\nRice — 100 g\nVegetables — 100 g', 385]);
  const half = JSON.parse(converted[id.half].content);
  const old = JSON.parse(before[id.half].content);
  const numbers = ({ name, calories, protein, carbs, fats }) => ({ name, calories, protein, carbs, fats });
  assert.deepEqual(numbers(half.lunch), numbers(old.lunch), 'raisins have no food, so lunch stays as it was');
  assert.deepEqual([half.lunch.legacy, half.lunch.items], [true, []]);
  assert.deepEqual(half.dinner.items.map((i) => [i.food_name, i.quantity]), [['Almonds', 10]]);
});

await step('a template that is open in the dashboard while the SQL runs is not saved over it', async () => {
  // The dashboard saves only while updated_at is what it read, as text from the API.
  await q(`update public.users set can_edit_global_templates = true where id = $1`, [coach]);
  const stamp = async (key) => (await q(`select to_json(updated_at)::text as t from public.meal_templates where id = $1`, [key])).rows[0].t.replace(/"/g, '');
  const saveAs = async (key, seen) => {
    await q('begin');
    await q('set local role authenticated');
    await q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: coach, role: 'authenticated' })]);
    const { rowCount } = await q(`update public.meal_templates set name = 'Saved', updated_at = '2026-12-19T04:45:00.123Z' where id = $1 and updated_at = $2`, [key, seen]);
    await q('rollback');
    return rowCount;
  };
  assert.equal(await saveAs(id.half, '2026-01-11T23:36:43.465833'), 0, 'opened before the SQL ran');
  assert.equal(await saveAs(id.half, await stamp(id.half)), 1, 'opened after it');
  assert.equal(await saveAs(id.edited, '2026-01-11T23:36:43.465833'), 1, 'microseconds and all');
});

await step('a food that left the list since the export counts as changed, and a template converts once its foods are as exported', async () => {
  const only = async () => (await apply(sql))['Food corrected'];
  await q('begin');
  await q(`delete from public.food_items where name = 'Banana'`);
  assert.equal(await only(), 'left alone: changed in the food list since the export: Banana, Oats');
  await q('rollback');
  await q('begin');
  await q(`update public.food_items set calories = 389 where name = 'Oats'`);
  assert.equal(await only(), 'converted');
  await q('rollback');
});

await step('running it again changes nothing', async () => {
  const again = await apply(sql);
  assert.equal(again.Half, 'left alone: already converted');
  assert.deepEqual(await rows(), converted);
});

await step('the rollback puts the old text back, except where a converted template was edited since', async () => {
  await q(`update public.meal_templates set content = replace(content, '"title":""', '"title":"Mine"') where id = $1`, [id.half]);
  const edited = (await rows())[id.half];
  const result = await apply(rollback);
  assert.equal(result["Coach's café plan"], 'put back');
  assert.equal(result.Half, 'left alone: it was changed since the export');
  const now = await rows();
  assert.equal(now[id.plain].content, exported[id.plain].content);
  assert.deepEqual(now[id.half], edited);
  for (const key of [id.edited, id.space, id.moved, id.taken, id.own, late]) assert.deepEqual(now[key], before[key]);
});

// ---------------------------------------------------------------- the 27 shared templates with the coach's amounts
// The foods have the trial values of the plan, as test data only, rounded to what the columns keep.
const { seedTemplates, trialFoodsCsv } = await tsImport('../fixtures/template-foods.ts', import.meta.url);
const { parseCsvObjects, toCsv } = await tsImport('../food-list/csv.ts', import.meta.url);
await q('delete from public.meal_templates');
await q('delete from public.food_items');
for (const f of parseCsvObjects(trialFoodsCsv())) {
  await q(`insert into public.food_items (id, name, serving_size, serving_unit, calories, protein, carbs, fats, verified, diet_tag, portions, source) values ($1, $2, $3, $4, $5, $6, $7, $8, true, $9, $10, $11)`,
    [f.id, f.name, f.serving_size, f.serving_unit, Math.round(Number(f.calories)), f.protein, f.carbs, f.fats, f.diet_tag, f.portions, f.source]);
}
for (const t of seedTemplates({ live: true })) await add(`${t.diet} Plan ${t.calories}`, t.calories, t.diet, t.content);
const ownTemplate = await add('Vegetarian Plan 1200, my way', 1200, 'Vegetarian', written('Rice (100 g), Vegetables'), coach);
const client = randomUUID();
await q(`insert into public.users (id, role, coach_id) values ($1, 'client', $2)`, [client, coach]);
await q(`insert into public.meal_plans (user_id, day_of_week, meal_type, description, calories) values ($1, 'Daily', 'Lunch', 'Rice (100 g)', 355)`, [client]);
const plans = async () => (await q('select * from public.meal_plans order by id')).rows;
const boxes = Object.fromEntries([...read('docs/review/meal-template-amounts-runbook.md').matchAll(/<!-- run: ([\w-]+) -->\s*```sql\n([\s\S]*?)```/g)].map((m) => [m[1], m[2]]));

await exportCsv('meal_templates');
await exportCsv('food_items');
const [shared, plansBefore] = [await rows(), await plans()];
const fit = (...args) => {
  const done = spawnSync(process.execPath, ['--import', 'tsx', 'scripts/fit-meal-templates.ts', args[0], file('meal_templates.csv'), file('food_items.csv'), 'data/meal-templates/answers.md', ...args.slice(1)], { cwd: root, encoding: 'utf8' });
  assert.equal(done.status, 0, done.stderr);
};
const sheet = () => parseCsvObjects(fs.readFileSync(file('amounts.csv'), 'utf8').replace(/^\ufeff/, ''));
const EDITED = 'Non-Vegetarian 1800';
const fill = (template, meal, food, column, text) => {
  const lines = sheet();
  lines.find((l) => l.template === template && l.meal === meal && (!food || l.food === food))[column] = text;
  fs.writeFileSync(file('amounts.csv'), toCsv([Object.keys(lines[0]), ...lines.map((l) => Object.values(l))]));
};
fit('review', file('amounts.csv'));
fill(EDITED, 'Breakfast', 'Whole wheat bread', 'coach_amount', '5');   // too many calories, and more than the day above it has: both need an “ok”
fit('review', file('amounts.csv'));
for (const template of [EDITED, 'Non-Vegetarian 2000']) fill(template, 'DAY TOTAL', '', 'note', 'ok');
fit('sql', file('amounts.csv'), file('amounts.sql'));
const [newAmounts, wayBack] = ['amounts.sql', 'amounts.rollback.sql'].map((name) => fs.readFileSync(file(name), 'utf8'));
const approved = sheet().filter((l) => l.food && l.meal !== 'DAY TOTAL');
const targets = Object.fromEntries(sheet().filter((l) => l.meal === 'DAY TOTAL').map((l) => [l.template, l.food]));

const all = (result) => Object.fromEntries(Object.values(shared).filter((t) => !t.coach_id).map((t) => [t.name, result]));
const MEAL = { Breakfast: 'breakfast', 'Mid-morning snack': 'mid_morning_snack', Lunch: 'lunch', 'Evening snack': 'evening_snack', Dinner: 'dinner' };
let fitted;

await step('27 templates get their new amounts', async () => {
  assert.equal(Object.keys(all('')).length, 27);
  assert.deepEqual(await apply(newAmounts), all('converted'));
  fitted = await rows();
  assert.deepEqual(Object.keys(fitted).sort(), Object.keys(shared).sort(), 'no row added or removed');
  // Every line of the sheet is in the database, and nothing else is.
  const inDatabase = Object.values(fitted).filter((t) => !t.coach_id).flatMap((t) => Object.entries(MEAL).flatMap(([meal, key]) =>
    JSON.parse(t.content)[key].items.map((i) => [`${t.diet_type} ${t.calories_target}`, meal, i.food_name, i.quantity, i.unit].join('|'))));
  assert.deepEqual(inDatabase.sort(), approved.map((l) => [l.template, l.meal, l.food, Number.parseFloat(l.coach_amount || l.new_amount), l.unit].join('|')).sort());
  assert.ok(inDatabase.includes(`${EDITED}|Breakfast|Whole wheat bread|5|slice`), 'the coach’s own number');
  for (const t of Object.values(fitted)) if (!t.coach_id) assert.match(targets[`${t.diet_type} ${t.calories_target}`], new RegExp(` and ${JSON.parse(t.content).targets.protein} g protein$`), 'the protein target of the sheet');
  for (const [key, { content: _c, updated_at: _u, ...rest }] of Object.entries(fitted)) {
    const { content: _o, updated_at: _w, ...old } = shared[key];
    assert.deepEqual(rest, old, 'only the content and the time of the change are different');
  }
});

await step('a coach\'s own template is never touched', async () => {
  assert.deepEqual(fitted[ownTemplate], shared[ownTemplate]);
  assert.ok(!newAmounts.includes(ownTemplate) && !wayBack.includes(ownTemplate));
  assert.deepEqual(await plans(), plansBefore, 'and no client’s plan');
});

await step('the checks of the runbook, as they are written there', async () => {
  assert.deepEqual((await q(boxes.count)).rows.map((r) => [Number(r.shared_templates), Number(r.client_meals)]), [[27, 1]]);
  const check = async () => (await q(boxes.check)).rows.map((r) => [`${r.diet_type} ${r.calories_target}`, Number(r.meals_with_foods), Number(r.kcal), r.result]);
  const days = await check();
  assert.equal(days.length, 27);
  assert.deepEqual(days.filter((d) => d[3] !== 'ok').map((d) => [d[0], d[1], d[3]]), [[EDITED, 5, 'LOOK']], 'only the day that the coach made larger');
  for (const [label, , kcal] of days) assert.ok(Math.abs(kcal - approved.filter((l) => l.template === label).reduce((sum, l) => sum + Number(l.kcal), 0)) <= 6, `${label}: the total of its lines`);
  // A meal that is still text.
  await q('begin');
  await q(`update public.meal_templates set content = $1 where name = 'Vegetarian Plan 1400'`, [written('Rice (100 g)')]);
  assert.deepEqual((await check()).find((d) => d[0] === 'Vegetarian 1400'), ['Vegetarian 1400', 0, 0, 'LOOK']);
  await q('rollback');
});

await step('running it twice changes nothing more', async () => {
  assert.deepEqual(await apply(newAmounts), all('left alone: already converted'));
  assert.deepEqual(await rows(), fitted);
});

await step('the way back restores the old text', async () => {
  assert.deepEqual(await apply(wayBack), all('put back'));
  const now = await rows();
  for (const key of Object.keys(shared)) assert.equal(now[key].content, shared[key].content);
  assert.deepEqual(await plans(), plansBefore);
});

await step('a template changed since the export stays as it is', async () => {
  const text = Object.values(shared).find((t) => t.name === 'Eggetarian Plan 2800').content.replace('Oats (65 g)', 'Oats (50 g)');
  assert.notEqual(text, shared[Object.keys(shared).find((key) => shared[key].name === 'Eggetarian Plan 2800')].content);
  await q(`update public.meal_templates set content = $1 where name = 'Eggetarian Plan 2800'`, [text]);
  const mine = (await rows());
  assert.deepEqual(await apply(newAmounts), { ...all('converted'), 'Eggetarian Plan 2800': 'left alone: it was changed since the export' });
  const now = await rows();
  for (const [key, t] of Object.entries(mine)) if (t.name === 'Eggetarian Plan 2800' || t.coach_id) assert.deepEqual(now[key], t);
  const look = (await q(boxes.check)).rows.filter((r) => r.result === 'LOOK').map((r) => [`${r.diet_type} ${r.calories_target}`, Number(r.meals_with_foods)]);
  assert.deepEqual(look, [['Eggetarian 2800', 0], [EDITED, 5]], 'the check of the runbook shows it, and says nothing against the others');
});

await step('and it gets its amounts the way the runbook says: the way back, new exports, a new sheet of all 27', async () => {
  assert.deepEqual(await apply(wayBack), { ...all('put back'), 'Eggetarian Plan 2800': 'left alone: it was changed since the export' });
  await exportCsv('meal_templates');
  await exportCsv('food_items');
  fit('review', file('second.csv'));
  fit('sql', file('second.csv'), file('second.sql'));
  assert.deepEqual(await apply(fs.readFileSync(file('second.sql'), 'utf8')), all('converted'));
  assert.deepEqual([...new Set((await q(boxes.check)).rows.map((r) => r.result))], ['ok']);
});

fs.rmSync(dir, { recursive: true, force: true });
await db.end();
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);

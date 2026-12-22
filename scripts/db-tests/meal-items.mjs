// SQL tests for migration 18 (meal items, food list fields, weekly reviews, save_meal_plan), on a throwaway local
// Postgres only:
//   sh scripts/db-tests/with-local-pg.sh scripts/db-tests/meal-items.mjs
// Loads the Supabase stub, adds rows that exist before the migration, applies the migration twice (it must be
// safe to re-run), then runs each test inside a transaction that is rolled back. Ends with two saves at the same
// moment and the rollback file, which commit.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const root = path.resolve(import.meta.dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const MIGRATION = 'sqlmigrationfiles/2026-12-21_18_meal_items_and_reviews.sql';
const ROLLBACK = 'sqlmigrationfiles/rollback/2026-12-21_18_meal_items_and_reviews.rollback.sql';
const RUNBOOK = 'docs/review/2026-12-21-migration-18-runbook.md';
const url = process.env.LOCAL_DATABASE_URL;
if (!url || !/@(localhost|127\.0\.0\.1)[:/]/.test(url)) {
  console.error('LOCAL_DATABASE_URL must point at a throwaway local database (use with-local-pg.sh).');
  process.exit(2);
}

const db = new pg.Client({ connectionString: url });
await db.connect();
const q = (sql, params) => db.query(sql, params);
// A and A2 are C1's clients, B is C2's client. K has coach_id C1 but role coach (the users update policy only lets
// a coach edit users whose role is 'client').
const id = { A: randomUUID(), A2: randomUUID(), B: randomUUID(), C1: randomUUID(), C2: randomUUID(), ADM: randomUUID(), K: randomUUID() };
const MEAL_TYPES = ['Breakfast', 'Mid Morning Snack', 'Lunch', 'Evening Snack', 'Dinner'];
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const OLD_POINTER_A = '{"calories":1800,"dietType":"Vegetarian"}';
const OLD_POINTER_B = '{"calories":2000,"dietType":"Eggetarian"}';

await q(read('scripts/db-tests/local-supabase-stub.sql'));
await q(`insert into public.users (id, role, coach_id, active_meal_plan) values
  ($1,'client',$4,$7), ($2,'client',$4,null), ($3,'client',$5,$8), ($4,'coach',null,null), ($5,'coach',null,null), ($6,'admin',null,null)`,
[id.A, id.A2, id.B, id.C1, id.C2, id.ADM, OLD_POINTER_A, OLD_POINTER_B]);

// Rows that exist before the migration.
// A: an old Monday-to-Sunday plan for the current pointer (Monday's snack spelled with a hyphen), plus orphan
// 'Daily' rows of an older pointer. B: a 'Daily' plan whose snack is spelled with a hyphen.
const oldRows = [];
for (const day of DAYS) {
  for (const type of MEAL_TYPES) {
    const spelled = day === 'Monday' && type === 'Mid Morning Snack' ? 'Mid-Morning Snack' : type;
    oldRows.push([id.A, day, spelled, `${day} ${type}`, 1800, 'Vegetarian']);
  }
}
for (const type of MEAL_TYPES) oldRows.push([id.A, 'Daily', type, `Orphan ${type}`, 1500, 'Non-Vegetarian']);
for (const type of MEAL_TYPES) oldRows.push([id.B, 'Daily', type === 'Mid Morning Snack' ? 'Mid-Morning Snack' : type, `B ${type}`, 2000, 'Eggetarian']);
for (const [user, day, type, description, target, diet] of oldRows) {
  await q(`insert into public.meal_plans (user_id, day_of_week, meal_type, description, calories, protein, carbs, fats, calories_target, diet_type)
    values ($1, $2, $3, $4, 300, 20, 30, 10, $5, $6)`, [user, day, type, description, target, diet]);
}
await q(`insert into public.users (id, role, coach_id) values ($1, 'coach', $2)`, [id.K, id.C1]);
await q(`insert into public.meal_plans (user_id, day_of_week, meal_type, description) values ($1, 'Daily', 'Breakfast', 'K breakfast')`, [id.K]);
const hyphenRowB = (await q(`select id from public.meal_plans where user_id = $1 and meal_type = 'Mid-Morning Snack'`, [id.B])).rows[0].id;
const food = { paneer: randomUUID(), rice: randomUUID() };
await q(`insert into public.food_items (id, name, serving_size, serving_unit, calories, protein, carbs, fats) values
  ($1, 'Paneer', 100, 'g', 265, 18.3, 1.2, 20.8), ($2, 'Rice, cooked', 100, 'g', 130, 2.7, 28, 0.3)`, [food.paneer, food.rice]);
const week = { A1: randomUUID(), A2: randomUUID(), A3: randomUUID(), B1: randomUUID() };
await q(`insert into public.weekly_check_ins (id, user_id, created_at, week_start_date) values
  ($1, $5, '2026-12-01T08:00:00Z', '2026-11-30'), ($2, $5, '2026-12-08T08:00:00Z', '2026-12-07'),
  ($3, $5, '2026-12-15T08:00:00Z', '2026-12-14'), ($4, $6, '2026-12-02T08:00:00Z', '2026-11-30')`,
[week.A1, week.A2, week.A3, week.B1, id.A, id.B]);

// Everything the migration may change, to compare after the rollback.
const schemaState = async () => (await q(`
  select 'column' as kind, table_name || '.' || column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '') as item
    from information_schema.columns where table_schema = 'public'
  union all select 'policy', tablename || '.' || policyname || ' ' || cmd || ' ' || roles::text || ' ' || coalesce(qual, '') || ' ' || coalesce(with_check, '')
    from pg_policies where schemaname = 'public'
  union all select 'constraint', conrelid::regclass::text || '.' || conname || ' ' || pg_get_constraintdef(oid)
    from pg_constraint where connamespace = 'public'::regnamespace
  union all select 'index', indexdef from pg_indexes where schemaname = 'public'
  union all select 'table', table_name from information_schema.tables where table_schema = 'public'
  union all select 'function', p.oid::regprocedure::text || ' ' || coalesce(array_to_string(p.proacl, ','), '')
    from pg_proc p where p.pronamespace = 'public'::regnamespace
  union all select 'grant', table_name || ' ' || grantee || ' ' || privilege_type
    from information_schema.role_table_grants where table_schema = 'public'
  order by 1, 2`)).rows.map((row) => `${row.kind}: ${row.item}`);
const before = await schemaState();

const item = (name, foodId, quantity) => ({
  food_id: foodId, food_name: name, quantity, unit: 'g', unit_base_amount: quantity,
  base: { serving_size: 100, serving_unit: 'g', calories: 265, protein: 18.3, carbs: 1.2, fats: 20.8 },
});
const meals = (overrides = {}) => MEAL_TYPES.map((meal_type, index) => ({
  meal_type, description: `Paneer ${100 + index} g`, calories: 265 + index, protein: 18.25, carbs: 1.25, fats: 20.8,
  items: [item('Paneer', food.paneer, 100 + index)], ...overrides[meal_type],
}));
const POINTER = { calories: 1750, dietType: 'Vegetarian', protein: 120, carbs: null, fats: 55 };
// conn: another connection, for the concurrent-save test.
const save = (client, pointer = POINTER, list = meals(), conn = db) =>
  conn.query(`select * from public.save_meal_plan($1, $2::jsonb, $3::jsonb)`, [client, JSON.stringify(pointer), JSON.stringify(list)]);
const countOf = async (user) => Number((await q(`select count(*) as n from public.meal_plans where user_id = $1`, [user])).rows[0].n);
const rowsOf = async (user) => (await q(`
  select id, user_id, day_of_week, meal_type, description, calories, protein::float as protein, carbs::float as carbs, fats::float as fats,
         items, items is null as no_items, calories_target, diet_type, level, updated_at = now() as fresh
  from public.meal_plans where user_id = $1
  order by array_position(array['Breakfast', 'Mid Morning Snack', 'Lunch', 'Evening Snack', 'Dinner']::text[], meal_type::text), day_of_week`, [user])).rows;
const pointerOf = async (user) => (await q(`select active_meal_plan from public.users where id = $1`, [user])).rows[0].active_meal_plan;

async function as(user, work) {
  await q(user === 'anon' ? 'set local role anon' : 'set local role authenticated');
  await q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(user === 'anon' ? { role: 'anon' } : { sub: user, role: 'authenticated' })]);
  // A failed statement aborts the transaction; then reset role fails too, and must not hide the first error.
  try { return await work(); } finally { await q('reset role').catch(() => {}); }
}
// Runs a statement that may fail; returns its error code (null if it worked) and leaves the transaction usable.
async function attempt(work) {
  await q('savepoint attempt');
  try { await work(); } catch (error) { await q('rollback to savepoint attempt'); return error.code ?? error.message; }
  await q('release savepoint attempt');
  return null;
}

let failed = 0;
const report = (name, error) => {
  if (!error) { console.log(`ok - ${name}`); return; }
  failed += 1;
  console.log(`not ok - ${name}\n  ${String(error.stack).split('\n').slice(0, 4).join('\n  ')}`);
};
async function test(name, work) {
  await q('begin');
  try { await work(); report(name); } catch (error) { report(name, error); } finally { await q('rollback'); }
}
// For steps that must commit (applying the migration or the rollback, concurrent saves).
async function step(name, work) {
  try { await work(); report(name); } catch (error) { await q('rollback').catch(() => {}); report(name, error); }
}

const hyphenCount = async () => Number((await q(`select count(*) as n from public.meal_plans where meal_type = 'Mid-Morning Snack'`)).rows[0].n);

// The owner's runbook: every ```sql block has a "run" name, and a ```text block after it is its expected result
// (header line, then one line per row). The tests run the blocks as written, so the runbook can't drift.
const runbookBlocks = () => {
  const text = read(RUNBOOK);
  const blocks = new Map([...text.matchAll(/<!-- run: ([\w-]+) -->\n```sql\n([\s\S]*?)```(?:(?:(?!```|<!-- run:)[\s\S])*```text\n([\s\S]*?)```)?/g)]
    .map(([, name, sql, expected]) => [name, { sql, expected: expected?.trimEnd().split('\n') }]));
  assert.equal(blocks.size, text.match(/```sql/g).length, 'every SQL block in the runbook is named and run here');
  return blocks;
};
const runBlock = async (name) => {
  const block = runbookBlocks().get(name);
  assert.ok(block, `the runbook has ${name}`);
  const result = await q(block.sql);
  const lines = [result.fields.map((field) => field.name).join(' | '),
    ...result.rows.map((row) => result.fields.map((field) => String(row[field.name])).join(' | '))];
  return { lines, expected: block.expected, rows: result.rows };
};
const matchesRunbook = async (...names) => {
  for (const name of names) {
    const { lines, expected } = await runBlock(name);
    assert.ok(expected, `${name} states its expected result`);
    assert.deepEqual(lines, expected, name);
  }
};
// For long results the runbook lists only the rows to look for.
const containsRunbook = async (name) => {
  const { lines, expected } = await runBlock(name);
  assert.deepEqual(expected.filter((line) => !lines.includes(line)), [], name);
  return lines;
};

await step('runbook: the pre-checks run before the migration and find what they should', async () => {
  await matchesRunbook('is-applied-before', 'pre-negative-macros', 'pre-both-spellings');
  assert.deepEqual((await runBlock('pre-coach-not-client')).rows, [{ not_client: '1' }], 'K');
  assert.deepEqual((await runBlock('pre-hyphenated')).rows, [{ hyphenated: '2' }]);
  await q('begin');
  try {
    await q(`insert into public.meal_plans (user_id, day_of_week, meal_type, calories_target, diet_type, protein) values ($1, 'Daily', 'Mid Morning Snack', 2000, 'Eggetarian', -1)`, [id.B]);
    assert.equal((await runBlock('pre-both-spellings')).rows.length, 1);
    assert.deepEqual((await runBlock('pre-negative-macros')).rows, [{ negative_macros: '1' }]);
  } finally { await q('rollback'); }
});

// The repo's dry run (node scripts/db-tests/permissions.mjs --migration <file>) runs a file inside its own transaction
// with fixture rows, then rolls back. The file must not commit that transaction.
await step('a dry run (begin; fixture rows; migration; rollback) leaves no trace', async () => {
  const marker = randomUUID();
  await q('begin');
  try {
    await q(`insert into public.users (id, role) values ($1, 'admin')`, [marker]);
    await q(read(MIGRATION));
  } finally { await q('rollback'); }
  assert.equal(Number((await q(`select count(*) as n from public.users where id = $1`, [marker])).rows[0].n), 0, 'the fixture row is gone');
  assert.deepEqual(await schemaState(), before, 'the schema is unchanged');
  assert.equal(await hyphenCount(), 2, 'the data fix is rolled back too');
});

await step('the migration applies, and applies again without error', async () => {
  await q(read(MIGRATION));
  await q(read(MIGRATION));
});

await step('runbook: the checks after applying give exactly the results it lists', async () => {
  await matchesRunbook('is-applied', 'check-new-policies', 'check-row-security', 'check-functions', 'check-hyphenated');
  await containsRunbook('check-columns');
  const policies = (await runBlock('check-policies')).rows;
  assert.equal(policies.length, 21, 'as the runbook says');
  assert.equal(policies.some((row) => row.policyname === 'Signed-in users can read food items'), false);
  await q('begin');
  try {
    await q(`insert into public.meal_plans (user_id, day_of_week, meal_type) values ($1, 'Daily', 'Mid-Morning Snack')`, [id.A2]);
    await q(runbookBlocks().get('rename-again').sql);
    assert.equal(await hyphenCount(), 0, 'the repeated rename works');
  } finally { await q('rollback'); }
});

await step('a dry run of the rollback file (begin; rollback file; rollback) leaves the migration in place', async () => {
  const applied = await schemaState();
  await q('begin');
  try { await q(read(ROLLBACK)); } finally { await q('rollback'); }
  assert.deepEqual(await schemaState(), applied);
  assert.equal((await q(`select to_regnamespace('rollback_18') as s`)).rows[0].s, null, 'no stash schema is left behind');
});

await test('save_meal_plan replaces rows and pointer for own client', async () => {
  assert.equal(await countOf(id.A), 40);
  const returned = (await as(id.C1, () => save(id.A))).rows;
  assert.deepEqual(returned.map((row) => row.meal_type), MEAL_TYPES);
  const rows = await rowsOf(id.A);
  assert.equal(rows.length, 5, 'old Monday-Sunday rows and orphan rows of an older pointer are gone');
  assert.deepEqual(rows.map((row) => row.id), returned.map((row) => row.id), 'returns the new rows');
  assert.deepEqual(rows.map((row) => [row.user_id, row.day_of_week, row.calories_target, row.diet_type, row.level, row.fresh]),
    MEAL_TYPES.map(() => [id.A, 'Daily', 1750, 'Vegetarian', 'Beginner', true]));
  assert.deepEqual(rows.map((row) => [row.meal_type, row.description, row.calories, row.protein, row.carbs, row.fats, row.items]),
    meals().map((meal) => [meal.meal_type, meal.description, meal.calories, 18.3, 1.3, 20.8, meal.items]),
    'macros are kept to one decimal (18.25 -> 18.3, 1.25 -> 1.3)');
  assert.deepEqual(returned.map((row) => [row.protein, row.carbs]), MEAL_TYPES.map(() => ['18.3', '1.3']), 'and returned as stored');
  assert.deepEqual(JSON.parse(await pointerOf(id.A)), POINTER);
  assert.equal(await countOf(id.B), 5, "another client's rows are untouched");
  assert.equal(await pointerOf(id.B), OLD_POINTER_B);
});

await test("save_meal_plan refuses another coach's client", async () => {
  assert.equal(await as(id.C2, () => attempt(() => save(id.A))), '42501');
  assert.equal(await as(id.C1, () => attempt(() => save(id.B))), '42501');
  assert.equal(await as(id.C1, () => attempt(() => save(randomUUID()))), '42501', 'an unknown client');
  assert.equal(await countOf(id.A), 40);
  assert.equal(await pointerOf(id.A), OLD_POINTER_A);
  assert.equal(await countOf(id.B), 5);
});

await test("a coach saving for a user whose role is not 'client' is refused 42501, and their plan stays", async () => {
  // is_coach_of(K) is true, but the live users update policy refuses the pointer update, so the whole save rolls back.
  assert.equal(await as(id.C1, () => attempt(() => save(id.K))), '42501');
  assert.deepEqual((await q(`select description from public.meal_plans where user_id = $1`, [id.K])).rows, [{ description: 'K breakfast' }]);
  assert.equal(await pointerOf(id.K), null);
  assert.equal((await as(id.ADM, () => save(id.K))).rows.length, 5, 'an admin can');
});

await test('a caller with no role, or no users row, is refused by the permission check itself', async () => {
  const noRole = randomUUID();
  await q(`insert into public.users (id, role) values ($1, null)`, [noRole]);
  const refusal = async (user, sql, params) => {
    await q('savepoint refusal');
    try { await as(user, () => q(sql, params)); } catch (error) { await q('rollback to savepoint refusal'); await q('reset role'); return `${error.code} ${error.message}`; }
    return 'allowed';
  };
  for (const user of [noRole, randomUUID()]) {
    assert.equal(await refusal(user, `select * from public.save_meal_plan($1, $2::jsonb, $3::jsonb)`, [id.A, JSON.stringify(POINTER), JSON.stringify(meals())]),
      "42501 Only this client's coach or an admin can save their meal plan");
    assert.equal(await refusal(user, `select public.mark_weekly_reviewed($1, now())`, [id.A]),
      "42501 Only this client's coach or an admin can mark their check-ins reviewed");
  }
});

await test('a client cannot save a meal plan, even their own, and signed-out callers cannot call it', async () => {
  assert.equal(await as(id.A, () => attempt(() => save(id.A))), '42501');
  assert.equal(await as(id.B, () => attempt(() => save(id.A))), '42501');
  assert.equal(await as('anon', () => attempt(() => save(id.A))), '42501');
  assert.equal(await countOf(id.A), 40);
  assert.equal(await pointerOf(id.A), OLD_POINTER_A);
});

await test('save_meal_plan works for an admin', async () => {
  const pointer = { calories: 2100, dietType: 'Eggetarian' };
  const returned = (await as(id.ADM, () => save(id.B, pointer))).rows;
  const stored = { ...pointer, protein: null, carbs: null, fats: null };
  assert.equal(returned.length, 5);
  const rows = await rowsOf(id.B);
  assert.deepEqual(rows.map((row) => [row.meal_type, row.day_of_week, row.calories_target, row.diet_type]),
    MEAL_TYPES.map((type) => [type, 'Daily', 2100, 'Eggetarian']));
  assert.deepEqual(JSON.parse(await pointerOf(id.B)), stored);
  assert.equal(await as(id.ADM, () => attempt(() => save(randomUUID()))), '42501', 'an unknown client changes nothing');
});

await test('the stored pointer has only the known keys, with calories as a whole number', async () => {
  const raw = '{"calories": 1750.0, "dietType": "Vegetarian", "protein": 120.5, "junk": "x", "user_id": "someone"}';
  await as(id.C1, () => q(`select * from public.save_meal_plan($1, $2::jsonb, $3::jsonb)`, [id.A, raw, JSON.stringify(meals())]));
  const text = await pointerOf(id.A);
  assert.deepEqual(JSON.parse(text), { calories: 1750, dietType: 'Vegetarian', protein: 120.5, carbs: null, fats: null });
  assert.match(text, /"calories": 1750[,}]/);
  assert.equal((await rowsOf(id.A))[0].calories_target, 1750);
});

await test('save_meal_plan refuses 4 meals or a bad diet type', async () => {
  const swap = (list, from, to) => list.map((meal) => (meal.meal_type === from ? { ...meal, meal_type: to } : meal));
  const bad = [
    ['4 meals', POINTER, meals().slice(0, 4)],
    ['6 meals', POINTER, [...meals(), meals()[0]]],
    ['a meal type twice and one missing', POINTER, swap(meals(), 'Dinner', 'Lunch')],
    ['the hyphenated snack', POINTER, swap(meals(), 'Mid Morning Snack', 'Mid-Morning Snack')],
    ['meals not a list', POINTER, { Breakfast: meals()[0] }],
    ['a meal that is not an object', POINTER, [...meals().slice(0, 4), 'Dinner']],
    ['a meal without a type', POINTER, meals({ Dinner: { meal_type: null } })],
    ['diet Vegan', { ...POINTER, dietType: 'Vegan' }, meals()],
    ['diet in lower case', { ...POINTER, dietType: 'vegetarian' }, meals()],
    ['no diet', { calories: 1750 }, meals()],
    ['no calories', { dietType: 'Vegetarian' }, meals()],
    ['calories 0', { ...POINTER, calories: 0 }, meals()],
    ['calories negative', { ...POINTER, calories: -1750 }, meals()],
    ['calories fractional', { ...POINTER, calories: 1750.5 }, meals()],
    ['calories as text', { ...POINTER, calories: '1750' }, meals()],
    ['calories too large', { ...POINTER, calories: 3000000000 }, meals()],
    ['pointer protein as text', { ...POINTER, protein: '120' }, meals()],
    ['pointer not an object', [1750, 'Vegetarian'], meals()],
    ['pointer null', null, meals()],
    ['meals null', POINTER, null],
    ['meal calories negative', POINTER, meals({ Lunch: { calories: -1 } })],
    ['meal calories fractional', POINTER, meals({ Lunch: { calories: 265.5 } })],
    ['meal calories as text', POINTER, meals({ Lunch: { calories: '265' } })],
    ['meal protein as text', POINTER, meals({ Lunch: { protein: '18' } })],
    ['meal protein negative', POINTER, meals({ Lunch: { protein: -0.1 } })],
    ['meal fats true', POINTER, meals({ Lunch: { fats: true } })],
    ['description a number', POINTER, meals({ Lunch: { description: 5 } })],
  ];
  for (const [name, pointer, list] of bad) {
    assert.equal(await as(id.C1, () => attempt(() => save(id.A, pointer, list))), '22023', name);
  }
  assert.equal(await countOf(id.A), 40);
  assert.equal(await pointerOf(id.A), OLD_POINTER_A);
});

await test('save_meal_plan is all-or-nothing', async () => {
  // The 5th row's calories don't fit the integer column: the INSERT ... SELECT fails on that row's cast, after the
  // pointer update and the delete. The old rows and pointer still being there proves both rolled back.
  const code = await as(id.C1, () => attempt(() => save(id.A, POINTER, meals({ Dinner: { calories: 3000000000 } }))));
  assert.equal(code, '22003');
  assert.equal(await countOf(id.A), 40, 'the old rows are still there');
  assert.equal(Number((await q(`select count(*) as n from public.meal_plans where user_id = $1 and calories_target = 1750`, [id.A])).rows[0].n), 0);
  assert.equal(await pointerOf(id.A), OLD_POINTER_A, 'the pointer is unchanged');
});

await test('a macro of 10000 or more is refused, and the old plan and pointer stay', async () => {
  // meal_plans macros are numeric(5,1): 9999.95 would round to 10000.0, which does not fit.
  for (const field of ['protein', 'carbs', 'fats']) {
    for (const value of [9999.95, 10000, 1e30]) {
      assert.equal(await as(id.C1, () => attempt(() => save(id.A, POINTER, meals({ Dinner: { [field]: value } })))), '22023', `${field} ${value}`);
    }
  }
  assert.equal(await countOf(id.A), 40);
  assert.equal(await pointerOf(id.A), OLD_POINTER_A);
  await as(id.C1, () => save(id.A, POINTER, meals({ Dinner: { protein: 9999.94, carbs: 0 } })));
  const dinner = (await rowsOf(id.A)).find((row) => row.meal_type === 'Dinner');
  assert.deepEqual([dinner.protein, dinner.carbs], [9999.9, 0], 'the largest value that fits, and zero, are saved');
});

await test('a legacy meal with null numbers saves nulls', async () => {
  const lunch = { meal_type: 'Lunch', description: 'Dal, rice and salad', calories: null, protein: null, carbs: null, fats: null, items: null };
  const snack = { meal_type: 'Evening Snack', description: 'Fruit' }; // no numbers and no items at all
  const list = meals().map((meal) => (meal.meal_type === 'Lunch' ? lunch : meal.meal_type === 'Evening Snack' ? snack : meal));
  await as(id.C1, () => save(id.A, POINTER, list));
  const rows = await rowsOf(id.A);
  assert.deepEqual(rows.filter((row) => row.no_items).map((row) => [row.meal_type, row.description, row.calories, row.protein, row.carbs, row.fats]),
    [['Lunch', 'Dal, rice and salad', null, null, null, null], ['Evening Snack', 'Fruit', null, null, null, null]]);
  assert.equal(rows.filter((row) => !row.no_items).length, 3);
});

await test('items must be an array or null', async () => {
  for (const items of [{}, 'Paneer 100 g', 5, true]) {
    assert.equal(await as(id.C1, () => attempt(() => save(id.A, POINTER, meals({ Lunch: { items } })))), '22023', JSON.stringify(items));
  }
  await as(id.C1, () => save(id.A, POINTER, meals({ Lunch: { items: [] } })));
  const lunch = (await rowsOf(id.A)).find((row) => row.meal_type === 'Lunch');
  assert.deepEqual([lunch.items, lunch.no_items], [[], false]);
});

await test('coach can add own custom food but not verify it, and cannot edit shared foods', async () => {
  const addFood = (fields) => q(`insert into public.food_items (name, calories, protein, carbs, fats, coach_id, verified) values ($1, 100, 5, 10, 4, $2, $3) returning id`,
    [fields.name ?? 'Laddoo', fields.coach_id, fields.verified ?? false]);
  await as(id.C1, async () => {
    const mine = (await addFood({ coach_id: id.C1 })).rows[0].id;
    assert.equal(await attempt(() => addFood({ coach_id: id.C1, verified: true })), '42501', 'cannot add a verified food');
    assert.equal(await attempt(() => addFood({ coach_id: null })), '42501', 'cannot add a shared food');
    assert.equal(await attempt(() => addFood({ coach_id: id.C2 })), '42501', "cannot add another coach's food");
    assert.equal((await q(`update public.food_items set calories = 1 where id = $1`, [food.paneer])).rowCount, 0, 'cannot edit a shared food');
    assert.equal((await q(`delete from public.food_items where id = $1`, [food.paneer])).rowCount, 0, 'cannot delete a shared food');
    assert.equal(await attempt(() => q(`update public.food_items set verified = true where id = $1`, [mine])), '42501', 'cannot verify own food');
    assert.equal(await attempt(() => q(`update public.food_items set coach_id = null where id = $1`, [mine])), '42501', 'cannot share own food');
    assert.equal((await q(`update public.food_items set name = 'Besan laddoo', hidden = true, diet_tag = 'veg', aliases = '{laddu}', portions = '[{"label":"piece","base_amount":40}]' where id = $1`, [mine])).rowCount, 1);
    assert.equal(Number((await q(`select count(*) as n from public.food_items`)).rows[0].n), 3, 'reads shared foods and own');
    assert.equal((await q(`delete from public.food_items where id = $1`, [mine])).rowCount, 1, 'deletes own food');
  });
  assert.equal(Number((await q(`select calories from public.food_items where id = $1`, [food.paneer])).rows[0].calories), 265);
});

await test("other coaches and clients never see or change a coach's custom food; clients cannot add foods", async () => {
  const mine = (await as(id.C1, () => q(`insert into public.food_items (name, calories, protein, carbs, fats, coach_id) values ('Laddoo', 100, 5, 10, 4, $1) returning id`, [id.C1]))).rows[0].id;
  for (const user of [id.C2, id.A]) {
    await as(user, async () => {
      assert.deepEqual((await q(`select name from public.food_items order by name`)).rows.map((row) => row.name), ['Paneer', 'Rice, cooked']);
      assert.equal((await q(`update public.food_items set name = 'x' where id = $1`, [mine])).rowCount, 0);
      assert.equal((await q(`delete from public.food_items where id = $1`, [mine])).rowCount, 0);
    });
  }
  assert.equal(await as(id.A, () => attempt(() => q(`insert into public.food_items (name, calories, protein, carbs, fats, coach_id) values ('Mine', 1, 1, 1, 1, $1)`, [id.A]))), '42501');
  assert.equal((await q(`select name from public.food_items where id = $1`, [mine])).rows[0].name, 'Laddoo');
});

await test('admins read and write every food', async () => {
  const mine = (await as(id.C1, () => q(`insert into public.food_items (name, calories, protein, carbs, fats, coach_id) values ('Laddoo', 100, 5, 10, 4, $1) returning id`, [id.C1]))).rows[0].id;
  await as(id.ADM, async () => {
    assert.equal(Number((await q(`select count(*) as n from public.food_items`)).rows[0].n), 3);
    await q(`insert into public.food_items (name, calories, protein, carbs, fats, verified, diet_tag, source) values ('Moong dal, cooked', 105, 7, 19, 0.4, true, 'vegan', 'IFCT 2017')`);
    assert.equal((await q(`update public.food_items set verified = true, diet_tag = 'veg', category = 'Dairy' where id = $1`, [food.paneer])).rowCount, 1);
    assert.equal((await q(`update public.food_items set verified = true where id = $1`, [mine])).rowCount, 1);
    assert.equal((await q(`delete from public.food_items where id = $1`, [food.rice])).rowCount, 1);
  });
  assert.deepEqual((await q(`select name, verified from public.food_items order by name`)).rows.map((row) => [row.name, row.verified]),
    [['Laddoo', true], ['Moong dal, cooked', true], ['Paneer', true]]);
});

await test('new food columns have safe defaults on existing rows, and diet_tag is checked', async () => {
  const row = (await q(`select verified, diet_tag, aliases, category, portions, coach_id, source, hidden from public.food_items where id = $1`, [food.rice])).rows[0];
  assert.deepEqual(row, { verified: false, diet_tag: null, aliases: [], category: null, portions: [], coach_id: null, source: null, hidden: false });
  assert.equal(await attempt(() => q(`update public.food_items set diet_tag = 'meat' where id = $1`, [food.rice])), '23514');
  for (const tag of ['veg', 'egg', 'non_veg', 'vegan']) await q(`update public.food_items set diet_tag = $2 where id = $1`, [food.rice, tag]);
});

await test("clients cannot read weekly reviews; coaches can mark their client's check-ins reviewed up to a time", async () => {
  assert.equal((await as(id.C1, () => q(`select public.mark_weekly_reviewed($1, '2026-12-10T00:00:00Z') as n`, [id.A]))).rows[0].n, 2);
  const reviews = (await q(`select weekly_check_in_id, client_id, reviewed_by, reviewed_at = now() as fresh from public.weekly_check_in_reviews order by weekly_check_in_id`)).rows;
  assert.deepEqual(reviews, [week.A1, week.A2].sort().map((weekId) => ({ weekly_check_in_id: weekId, client_id: id.A, reviewed_by: id.C1, fresh: true })));
  const visible = (user) => as(user, async () => Number((await q(`select count(*) as n from public.weekly_check_in_reviews`)).rows[0].n));
  assert.equal(await visible(id.A), 0, 'the client cannot read reviews');
  assert.equal(await visible(id.C2), 0, 'another coach cannot read them');
  assert.equal(await visible(id.C1), 2);
  assert.equal(await visible(id.ADM), 2);
  const review = (weekId, client, by) => (by
    ? q(`insert into public.weekly_check_in_reviews (weekly_check_in_id, client_id, reviewed_by) values ($1, $2, $3)`, [weekId, client, by])
    : q(`insert into public.weekly_check_in_reviews (weekly_check_in_id, client_id) values ($1, $2)`, [weekId, client]));
  assert.equal(await as(id.C1, () => attempt(() => review(week.A3, id.A, id.C2))), '42501', 'a review cannot name someone else as the reviewer');
  assert.equal(await as(id.ADM, () => attempt(() => review(week.A3, id.A, id.C1))), '42501', 'not even by an admin');
  assert.equal(await as(id.C1, () => attempt(() => review(week.A3, id.A, id.C1))), null, 'naming yourself is fine');
  await q(`delete from public.weekly_check_in_reviews where weekly_check_in_id = $1`, [week.A3]);
  assert.equal(await as(id.A, () => attempt(() => review(week.A3, id.A))), '42501', 'the client cannot mark their own');
  assert.equal(await as(id.C2, () => attempt(() => review(week.A3, id.A))), '42501', "another coach cannot mark C1's client");
  assert.equal(await as(id.C1, () => attempt(() => review(week.A3, id.A2))), '42501', 'the check-in must belong to client_id');
  assert.equal(await as(id.ADM, () => attempt(() => review(week.B1, id.A))), '42501', 'also for an admin');
  assert.equal(await as(id.A, () => attempt(() => q(`select public.mark_weekly_reviewed($1, now())`, [id.A]))), '42501');
  assert.equal(await as(id.C2, () => attempt(() => q(`select public.mark_weekly_reviewed($1, now())`, [id.A]))), '42501');
  assert.equal(await as('anon', () => attempt(() => q(`select public.mark_weekly_reviewed($1, now())`, [id.A]))), '42501');
  assert.equal(await as(id.C1, () => attempt(() => q(`update public.weekly_check_in_reviews set reviewed_at = now()`))), '42501', 'reviews are never edited');
  assert.equal((await as(id.C2, () => q(`delete from public.weekly_check_in_reviews`))).rowCount, 0);
  assert.equal((await as(id.C1, () => q(`delete from public.weekly_check_in_reviews where weekly_check_in_id = $1`, [week.A1]))).rowCount, 1, 'the coach can un-review');
  assert.equal((await as(id.ADM, () => q(`select public.mark_weekly_reviewed($1, '2026-12-31T00:00:00Z') as n`, [id.B]))).rows[0].n, 1, 'an admin can mark too');
});

await test('mark_weekly_reviewed returns 0 when everything is already reviewed', async () => {
  const mark = (user, client) => as(user, async () => (await q(`select public.mark_weekly_reviewed($1, '2026-12-31T00:00:00Z') as n`, [client])).rows[0].n);
  assert.equal(await mark(id.C1, id.A), 3);
  assert.equal(await mark(id.C1, id.A), 0);
  assert.equal(await mark(id.ADM, id.A), 0);
  assert.equal(await mark(id.C1, id.A2), 0, 'a client with no check-ins');
  assert.equal(Number((await q(`select count(*) as n from public.weekly_check_in_reviews`)).rows[0].n), 3);
});

await test('deleting a check-in or a client removes its reviews', async () => {
  await as(id.C1, () => q(`select public.mark_weekly_reviewed($1, '2026-12-31T00:00:00Z')`, [id.A]));
  await q(`delete from public.weekly_check_ins where id = $1`, [week.A1]);
  assert.equal(Number((await q(`select count(*) as n from public.weekly_check_in_reviews`)).rows[0].n), 2);
  await q(`delete from public.users where id = $1`, [id.A]);
  assert.equal(Number((await q(`select count(*) as n from public.weekly_check_in_reviews`)).rows[0].n), 0);
});

await test('meal type spelling is fixed', async () => {
  assert.equal(Number((await q(`select count(*) as n from public.meal_plans where meal_type = 'Mid-Morning Snack'`)).rows[0].n), 0);
  assert.equal(Number((await q(`select count(*) as n from public.meal_plans where meal_type = 'Mid Morning Snack'`)).rows[0].n), 9);
  assert.equal((await q(`select meal_type from public.meal_plans where id = $1`, [hyphenRowB])).rows[0].meal_type, 'Mid Morning Snack');
});

// Two saves for one client at the same moment (committed data).
await step('two saves for one client at the same moment leave exactly one plan', async () => {
  const one = new pg.Client({ connectionString: url });
  const two = new pg.Client({ connectionString: url });
  await one.connect(); await two.connect();
  const begin = async (client) => {
    await client.query('begin');
    await client.query('set local role authenticated');
    await client.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: id.C1, role: 'authenticated' })]);
  };
  try {
    await begin(one);
    await save(id.A2, { calories: 1600, dietType: 'Vegetarian' }, meals(), one);
    await begin(two);
    const pending = save(id.A2, { calories: 1900, dietType: 'Non-Vegetarian' }, meals(), two);
    await new Promise((resolve) => setTimeout(resolve, 300));
    await one.query('commit');
    await pending;
    await two.query('commit');
    const rows = await rowsOf(id.A2);
    assert.deepEqual(rows.map((row) => [row.meal_type, row.calories_target, row.diet_type]), MEAL_TYPES.map((type) => [type, 1900, 'Non-Vegetarian']));
    assert.deepEqual(JSON.parse(await pointerOf(id.A2)), { calories: 1900, dietType: 'Non-Vegetarian', protein: null, carbs: null, fats: null });
  } finally {
    await one.query('rollback').catch(() => {}); await two.query('rollback').catch(() => {});
    await one.end(); await two.end();
  }
});

const ORDER = `array_position(array['Breakfast', 'Mid Morning Snack', 'Lunch', 'Evening Snack', 'Dinner']::text[], meal_type::text)`;
const stashOf = async () => ({
  foods: (await q(`select name, coach_id from rollback_18.custom_foods order by name`)).rows,
  foodReviews: (await q(`select * from rollback_18.food_reviews order by id`)).rows,
  items: (await q(`select user_id, count(*)::int as n from rollback_18.meal_items group by user_id order by user_id`)).rows,
  reviews: (await q(`select client_id, reviewed_by, count(*)::int as n from rollback_18.weekly_reviews group by 1, 2`)).rows,
});
// The restore steps written in the rollback file's header, run exactly as written (so the instructions are tested).
const restoreSql = () => {
  const lines = read(ROLLBACK).split('\n');
  const start = lines.findIndex((line) => line.includes('RESTORE (after applying migration 18 again'));
  const end = lines.findIndex((line, index) => index > start && line.includes('(end of restore)'));
  assert.ok(start >= 0 && end > start, 'the rollback header has the restore steps');
  return lines.slice(start + 1, end).map((line) => line.replace(/^--/, '')).join('\n');
};
let stashed;
const allFoods = async () => (await q(`select * from public.food_items order by id`)).rows;
let foodsWritten;

await step('rollback file restores the previous state, and keeps what was written since in rollback_18', async () => {
  // Data written after the migration: a saved plan, a coach's custom food and reviews (committed). A2 also has the
  // plan saved by the concurrent-save step.
  await q('begin');
  await as(id.C1, async () => {
    await save(id.A);
    await q(`insert into public.food_items (name, calories, protein, carbs, fats, coach_id) values ('Laddoo', 100, 5, 10, 4, $1)`, [id.C1]);
    await q(`select public.mark_weekly_reviewed($1, now())`, [id.A]);
  });
  // The shared food list gets reviewed: every field on one food, one field on another, nothing on a third.
  await q(`update public.food_items set verified = true, diet_tag = 'veg', aliases = array['cottage cheese', 'a, "b"'], category = 'Dairy',
    portions = '[{"label": "cube", "base_amount": 25}]', source = 'IFCT 2017' where id = $1`, [food.paneer]);
  await q(`update public.food_items set hidden = true where id = $1`, [food.rice]);
  await q(`insert into public.food_items (name, calories, protein, carbs, fats) values ('Oats', 389, 16.9, 66.3, 6.9)`);
  await q('commit');
  foodsWritten = await allFoods();
  await q(read(ROLLBACK));
  assert.deepEqual(await schemaState(), before);
  await matchesRunbook('rolled-back');
  assert.equal((await runBlock('rolled-back-copy')).rows.length, 4);
  const rows = (await q(`select meal_type, day_of_week, description, calories, calories_target, diet_type from public.meal_plans
    where user_id = $1 order by ${ORDER}`, [id.A])).rows;
  assert.deepEqual(rows.map((row) => [row.meal_type, row.day_of_week, row.description, row.calories, row.calories_target, row.diet_type]),
    meals().map((meal) => [meal.meal_type, 'Daily', meal.description, meal.calories, 1750, 'Vegetarian']), 'saved plans keep their text and totals');
  assert.deepEqual(JSON.parse(await pointerOf(id.A)), POINTER);
  assert.deepEqual((await q(`select name from public.food_items order by name`)).rows.map((row) => row.name), ['Oats', 'Paneer', 'Rice, cooked'],
    "coaches' custom foods leave the food list; shared foods stay");
  stashed = await stashOf();
  const { foodReviews, ...rest } = stashed;
  assert.deepEqual(foodReviews.map((row) => row.id), [food.paneer, food.rice].sort(), 'only shared foods with review work');
  assert.deepEqual(rest, {
    foods: [{ name: 'Laddoo', coach_id: id.C1 }],
    items: [{ user_id: id.A, n: 5 }, { user_id: id.A2, n: 5 }].sort((a, b) => (a.user_id < b.user_id ? -1 : 1)),
    reviews: [{ client_id: id.A, reviewed_by: id.C1, n: 3 }],
  });
  assert.deepEqual((await q(`select items from rollback_18.meal_items where user_id = $1 order by ${ORDER}`, [id.A])).rows.map((row) => row.items),
    meals().map((meal) => meal.items));
  const access = (await q(`select has_schema_privilege('anon', 'rollback_18', 'usage') as anon_usage,
    has_schema_privilege('authenticated', 'rollback_18', 'usage') as auth_usage,
    has_table_privilege('authenticated', 'rollback_18.custom_foods', 'select') as auth_select`)).rows[0];
  assert.deepEqual(access, { anon_usage: false, auth_usage: false, auth_select: false }, 'the stash is not reachable through the API');
});

await step('the rollback leaves the meal-type fix in place', async () => {
  assert.equal((await q(`select meal_type from public.meal_plans where id = $1`, [hyphenRowB])).rows[0].meal_type, 'Mid Morning Snack');
  assert.equal(await hyphenCount(), 0);
});

await step('the rollback runs again without error, the migration applies again, and the restore steps bring the data back', async () => {
  await q(read(ROLLBACK));
  assert.deepEqual(await schemaState(), before);
  assert.deepEqual(await stashOf(), stashed, 'a second run leaves the stash as it was');
  await q(read(MIGRATION));
  await q('begin');
  try {
    await q(`update public.food_items set diet_tag = 'vegan' where id = $1`, [food.paneer]);
    await q(restoreSql());
    assert.deepEqual((await q(`select diet_tag, verified from public.food_items where id = $1`, [food.paneer])).rows, [{ diet_tag: 'vegan', verified: false }],
      'a food reviewed again before the restore keeps the newer review');
  } finally { await q('rollback'); }
  await q(restoreSql());
  assert.deepEqual(await allFoods(), foodsWritten, 'every food, shared or custom, is back exactly as it was');
  assert.deepEqual((await q(`select name, coach_id, verified from public.food_items where coach_id is not null`)).rows,
    [{ name: 'Laddoo', coach_id: id.C1, verified: false }]);
  assert.deepEqual((await rowsOf(id.A)).map((row) => row.items), meals().map((meal) => meal.items));
  assert.equal((await rowsOf(id.A2)).filter((row) => !row.no_items).length, 5);
  assert.deepEqual((await q(`select client_id, reviewed_by, count(*)::int as n from public.weekly_check_in_reviews group by 1, 2`)).rows,
    [{ client_id: id.A, reviewed_by: id.C1, n: 3 }]);
  await q('begin');
  try {
    assert.equal((await as(id.C1, () => save(id.A))).rows.length, 5, 'save_meal_plan works again');
  } finally { await q('rollback'); }
  // Another rollback after the restore: the stash keeps one copy of each row (the latest), not two. It also still works
  // when a later migration has added a food_items column.
  await q('alter table public.food_items add column from_a_later_migration text');
  await q(read(ROLLBACK));
  await q('alter table public.food_items drop column from_a_later_migration');
  assert.deepEqual(await stashOf(), stashed);
  assert.deepEqual(await schemaState(), before);
});

await db.end();
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);

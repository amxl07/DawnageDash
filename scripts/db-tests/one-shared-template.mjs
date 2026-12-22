// Migration 19 (one shared meal template for each calorie target and diet type), on a throwaway local Postgres only:
//   sh scripts/db-tests/with-local-pg.sh scripts/db-tests/one-shared-template.mjs
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const root = path.resolve(import.meta.dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const url = process.env.LOCAL_DATABASE_URL;
if (!url || !/@(localhost|127\.0\.0\.1)[:/]/.test(url)) {
  console.error('LOCAL_DATABASE_URL must point at a throwaway local database (use with-local-pg.sh).');
  process.exit(2);
}
const migration = read('sqlmigrationfiles/2026-12-22_19_one_shared_meal_template.sql');
const rollback = read('sqlmigrationfiles/rollback/2026-12-22_19_one_shared_meal_template.rollback.sql');
/** The name the dashboard tells this refusal by. */
const INDEX = /ONE_SHARED = '([^']+)'/.exec(read('client/src/lib/meal-template-save.ts'))[1];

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
/** The error of a statement that must fail. */
const errorOf = async (work) => { try { await work(); } catch (error) { return error; } throw new Error('this should have failed'); };

await q(read('scripts/db-tests/local-supabase-stub.sql'));
const [riya, dev] = [randomUUID(), randomUUID()];
await q(`insert into public.users (id, role, can_edit_global_templates) values ($1, 'coach', true), ($2, 'coach', true)`, [riya, dev]);
const add = (name, kcal, diet, owner = null, id = randomUUID(), conn = db) =>
  conn.query(`insert into public.meal_templates (id, name, calories_target, diet_type, content, coach_id) values ($1, $2, $3, $4, '{}', $5)`, [id, name, kcal, diet, owner]).then(() => id);
const rows = async () => (await q('select * from public.meal_templates order by id')).rows;
const indexes = async () => (await q(`select indexdef from pg_indexes where schemaname = 'public' and indexname = $1`, [INDEX])).rows.map((r) => r.indexdef);
/** Work of a signed-in coach, with their permissions. */
const as = async (user, work) => {
  await q('begin');
  try {
    await q('set local role authenticated');
    await q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: user, role: 'authenticated' })]);
    await work();
    await q('commit');
  } catch (error) { await q('rollback'); throw error; }
};

const veg = await add('Veg 1600', 1600, 'Vegetarian');
const second = await add('Veg 1600 again', 1600, 'Vegetarian');
await add('Egg 1600', 1600, 'Eggetarian');
await add('Veg 1800', 1800, 'Vegetarian');
for (const owner of [riya, riya, dev]) await add('A coach’s own', 1600, 'Vegetarian', owner);

await step('with two shared templates for a pair it stops, names them, and changes nothing', async () => {
  const before = await rows();
  const error = await errorOf(() => q(migration));
  assert.equal(error.message, 'Nothing was changed: some calorie targets have more than one shared template. 1600 kcal Vegetarian: "Veg 1600" and "Veg 1600 again"');
  assert.match(error.hint, /Delete or change one/);
  assert.deepEqual([await rows(), await indexes()], [before, []]);
});

await step('without doubles it applies, twice as well, and changes no rows; coaches’ own templates may repeat a pair', async () => {
  await q('delete from public.meal_templates where id = $1', [second]);
  const before = await rows();
  await q('begin'); await q(migration); await q('rollback');
  assert.deepEqual(await indexes(), [], 'a dry run leaves nothing');
  await q(migration);
  await q(migration);
  assert.equal((await indexes()).length, 1);
  assert.match((await indexes())[0], /UNIQUE INDEX .* \(calories_target, diet_type\) WHERE \(coach_id IS NULL\)/);
  assert.deepEqual(await rows(), before);
  await as(riya, () => add('One more of my own', 1600, 'Vegetarian', riya));
});

await step('a second shared one is refused under the index’s name: a new one, a moved one, and a copy that is shared', async () => {
  const before = await rows();
  for (const work of [
    () => add('Second', 1600, 'Vegetarian'),
    () => q('update public.meal_templates set calories_target = 1800 where id = $1', [veg]),
  ]) {
    const error = await errorOf(() => as(riya, work));
    assert.deepEqual([error.code, error.message], ['23505', `duplicate key value violates unique constraint "${INDEX}"`]);
  }
  assert.deepEqual(await rows(), before);
  await as(riya, () => q('update public.meal_templates set calories_target = 1650 where id = $1', [veg]));   // a free pair
  await as(riya, () => q('update public.meal_templates set calories_target = 1600 where id = $1', [veg]));
});

await step('the same id again is the primary key’s refusal, which the dashboard reads differently', async () => {
  for (const owner of [null, riya]) {
    const id = randomUUID();
    await as(riya, () => add('Once', 2000, 'Vegan', owner, id));
    const error = await errorOf(() => as(riya, () => add('Once', 2000, 'Vegan', owner, id)));
    assert.deepEqual([error.code, error.message], ['23505', 'duplicate key value violates unique constraint "meal_templates_pkey"']);
  }
});

await step('two coaches at the same moment: one is saved, the other refused', async () => {
  const other = new pg.Client({ connectionString: url });
  await other.connect();
  await other.query('begin');
  await add('First', 2200, 'Vegan', null, randomUUID(), other);
  const late = errorOf(() => add('Late', 2200, 'Vegan'));     // waits for the other to finish
  await new Promise((done) => setTimeout(done, 100));
  await other.query('commit');
  await other.end();
  assert.equal((await late).code, '23505');
  assert.deepEqual((await rows()).filter((r) => r.calories_target === 2200).map((r) => r.name), ['First']);
});

await step('the rollback removes the rule and no rows, and can run again', async () => {
  const before = await rows();
  await q(rollback);
  await q(rollback);
  assert.deepEqual([await rows(), await indexes()], [before, []]);
  await add('Second', 1600, 'Vegetarian');
});

await db.end();
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);

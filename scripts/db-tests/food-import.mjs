// The food import from end to end, on a throwaway local Postgres only:
//   sh scripts/db-tests/with-local-pg.sh scripts/db-tests/food-import.mjs
// Loads the Supabase stub and migration 18, adds old foods, plans and templates, runs the owner's two export queries, then
// scripts/food-import/make-sql.ts on a small list, and applies the files twice. Ends with the rollback of the runbook.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';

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
    console.log(`not ok - ${name}\n  ${String(error.stack).split('\n').slice(0, 12).join('\n  ')}`);
  }
}

// ---------------------------------------------------------------- data: made up
await q(read('scripts/db-tests/local-supabase-stub.sql'));
await q(read('sqlmigrationfiles/2026-12-21_18_meal_items_and_reviews.sql'));
const id = Object.fromEntries(['rice', 'flakes', 'paneer', 'star', 'hidden', 'custom', 'coach', 'asha', 'ravi'].map((k) => [k, randomUUID()]));
await q(`insert into public.users (id, role) values ($1, 'coach'), ($2, 'client'), ($3, 'client')`, [id.coach, id.asha, id.ravi]);
for (const [key, name, hidden, owner] of [['rice', 'Rice (cooked)', false, null], ['flakes', 'Rice Flakes', false, null], ['paneer', 'Low Fat Paneer', false, null], ['star', '5 star', false, null],
  ['hidden', 'Rice cooked', true, null], ['custom', 'Rice cooked', false, id.coach]]) {
  await q(`insert into public.food_items (id, name, serving_size, serving_unit, calories, protein, carbs, fats, hidden, coach_id) values ($1, $2, 100, 'g', 130, 2.7, 28, 0.3, $3, $4)`, [id[key], name, hidden, owner]);
}
const meal = (user, type, description, items = null) => q(`insert into public.meal_plans (user_id, day_of_week, meal_type, description, items) values ($1, 'Daily', $2, $3, $4)`, [user, type, description, items && JSON.stringify(items)]);
await meal(id.asha, 'Breakfast', 'Low Fat Paneer (100 g), 5 star (1 bar)');
await meal(id.asha, 'Lunch', 'LOW FAT PANEER (50 g)');
await meal(id.ravi, 'Lunch', 'something else', [{ food_id: id.rice, food_name: 'Rice (cooked)' }]);
await q(`insert into public.meal_templates (name, calories_target, diet_type, content) values ('Veg 1200', 1200, 'Vegetarian', '{"lunch": {"name": "Low Fat Paneer (100 g), Rice Flakes (40 g)"}}')`);

const NAMES = ["Shepherd's pie", 'Milk, reduced fat, fluid, 2% milkfat', 'Beef, trimmed to 1/8" fat, raw', 'Back\\slash; and $1'];
const HEAD = ['source', 'name', 'aliases', 'category', 'diet_tag', 'calories', 'protein', 'carbs', 'fats', 'portions', 'flags', 'verified', 'core'];
const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
const csv = (rows) => rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'food-import-'));
const save = (name, text) => fs.writeFileSync(path.join(dir, name), text);
const foods = [
  ...NAMES.map((name, i) => [`usda-fdc:${i + 1}`, name, `it's "${i}"; other`, 'Mixed', i === 2 ? 'non_veg' : '', 100 + i, 1.5, 2, 9.9, `piece, "big"=12.5; cup/cups=240`, '', true, false]),
  ['usda-fdc:9', 'Rice, white, cooked', '', '', '', 130, 2.7, 28, 0.3, '', '', true, false],
  ['indb:ASC1', 'Avial', 'vegetables in coconut', 'Indian dishes', '', 125, 2.5, 8.5, 8.9, 'bowl/bowls=335', '', true, true],
  ['dawnage-recipe:appam', 'Appam', '', 'Indian dishes', '', 202, 3.4, 39.2, 3.1, '', 'draft_recipe', false, true],
];
save('candidates.csv', csv([HEAD, ...foods]));
save('import-009.sql', 'left over from a bigger run');
const sheet = (...more) => save('old-foods-mapping.csv', csv([['old_id', 'old_name', 'old_kcal', 'used_in', 'new_source', 'new_name', 'new_kcal', 'kcal_diff_pct', 'action'],
  [id.rice, 'Rice (cooked)', 130, 1, 'usda-fdc:9', 'Rice, white, cooked', 130, 0, 'hide'], [id.hidden, 'Rice cooked', 130, 0, 'usda-fdc:9', 'Rice, white, cooked', 130, 0, 'hide'],
  [id.star, '5 star', 449, 1, '', '', '', '', 'keep'], ...more]));

// ---------------------------------------------------------------- the owner's two exports
const [, exportFoods, exportUsage] = /^([\s\S]*?;)\s*\n([\s\S]*)$/.exec(read('docs/review/food-import-exports.sql'));
await step('the exports hold the old shared foods and how many plans and templates use each', async () => {
  const old = (await q(exportFoods)).rows;
  assert.deepEqual(old.map((r) => r.name), ['5 star', 'Low Fat Paneer', 'Rice (cooked)', 'Rice cooked', 'Rice Flakes'], 'no custom food');
  const used = Object.fromEntries((await q(exportUsage)).rows.map((r) => [r.food_id, Number(r.used_in)]));
  assert.deepEqual(used, { [id.paneer]: 2, [id.star]: 1, [id.rice]: 1, [id.flakes]: 1 }, 'a plan of five meals counts once');
  save('old-foods.csv', csv([Object.keys(old[0]), ...old.map((r) => Object.values(r))]));
});

// ---------------------------------------------------------------- the import
const make = () => spawnSync('npx', ['tsx', 'scripts/food-import/make-sql.ts', dir, '--batch', '4'], { cwd: root, encoding: 'utf8' });
await step("a coach's own food in the sheet is refused, and nothing is written", async () => {
  sheet([id.custom, 'A coach\'s rice', 130, 0, 'usda-fdc:9', 'Rice, white, cooked', 130, 0, 'hide']);
  const refused = make();
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /A coach's rice/);
  assert.equal(fs.existsSync(path.join(dir, 'hide-old.sql')), false);
});
sheet();
const made = make();
if (made.status !== 0) { console.log(`not ok - make-sql.ts\n${made.stderr}`); process.exit(1); }
const files = fs.readdirSync(dir).filter((f) => /^import-\d+\.sql$/.test(f)).sort();
const sql = (name) => fs.readFileSync(path.join(dir, name), 'utf8');
const apply = async () => { for (const f of [...files, 'hide-old.sql']) await q(sql(f)); };
const everything = async () => (await q('select * from public.food_items order by id')).rows;
const before = await everything();

await step('the check tells that nothing is imported yet', async () => {
  assert.deepEqual(files, ['import-001.sql', 'import-002.sql'], 'no file of an earlier run stays');
  assert.deepEqual((await q(sql('check.sql'))).rows.filter((r) => r.result === 'DIFFERENT').map((r) => r.what), ['New foods', 'Old foods hidden']);
});

await step('the import adds every food, word for word', async () => {
  await apply();
  const rows = (await q(`select * from public.food_items where source is not null order by source`)).rows;
  assert.equal(rows.length, foods.length);
  for (const [i, name] of NAMES.entries()) {
    const r = rows.find((x) => x.source === `usda-fdc:${i + 1}`);
    assert.deepEqual([r.name, r.aliases, r.portions, r.diet_tag], [name, [`it's "${i}"`, 'other'], [{ label: 'piece, "big"', base_amount: 12.5 }, { label: 'cup', plural: 'cups', base_amount: 240 }], i === 2 ? 'non_veg' : null]);
    assert.deepEqual([Number(r.serving_size), r.serving_unit, r.calories, Number(r.fats), r.verified, r.hidden, r.coach_id], [100, 'g', 100 + i, 9.9, true, false, null]);
  }
  assert.equal(rows.find((r) => r.source === 'dawnage-recipe:appam').verified, false);
  assert.equal(rows.find((r) => r.source === 'usda-fdc:9').category, null);
});

await step('old foods are hidden, not deleted, and nothing else changes', async () => {
  const now = new Map((await everything()).map((r) => [r.id, r]));
  for (const row of before) assert.deepEqual(now.get(row.id), { ...row, hidden: row.id === id.rice ? true : row.hidden }, row.name);
  await q(sql('hide-old.sql').replaceAll(id.rice, id.custom));
  assert.deepEqual((await everything()).find((r) => r.id === id.custom), now.get(id.custom), "a coach's own food stays, even when the file names it");
});

await step('the check finds what was expected', async () => {
  const rows = (await q(sql('check.sql'))).rows;
  assert.deepEqual(rows.filter((r) => r.result).map((r) => [r.what, Number(r.found), r.result]), [['New foods', 7, 'ok'], ['Foods imported twice', 0, 'ok'], ['Old foods hidden', 2, 'ok']]);
});

await step('import twice adds nothing', async () => {
  const once = await everything();
  await apply();
  assert.deepEqual(await everything(), once);
  assert.equal((await q('select source from public.food_items where source is not null group by source having count(*) > 1')).rows.length, 0);
});

await step('the import still finds its place after a food was hidden or renamed by an admin', async () => {
  await q(`update public.food_items set hidden = true, name = 'Our avial' where source = 'indb:ASC1'`);
  const once = await everything();
  await apply();
  assert.deepEqual(await everything(), once);
});

await step('the runbook puts everything back', async () => {
  const boxes = Object.fromEntries([...read('docs/review/food-import-runbook.md').matchAll(/<!-- run: ([\w-]+) -->\s*```sql\n([\s\S]*?)```/g)].map((m) => [m[1], m[2]]));
  assert.equal(Number((await q(boxes['new-foods-in-plans'])).rows[0].in_use), 0);
  await meal(id.ravi, 'Dinner', 'x', [{ food_id: (await q(`select id from public.food_items where source = 'indb:ASC1'`)).rows[0].id }]);
  assert.equal(Number((await q(boxes['new-foods-in-plans'])).rows[0].in_use), 1, 'sees a plan that uses a new food');
  await q(boxes['delete-new-foods']);
  await q(sql('unhide-old.sql'));
  assert.deepEqual(await everything(), before);
});

// ---------------------------------------------------------------- the small import for the meal templates, and the full one after it
await step('the full import skips the template foods', async () => {
  const list = path.join(dir, 'template-foods.csv');
  save('template-foods.csv', csv([['template_text', 'name', 'source', 'unit', 'unit_grams', 'diet_tag', 'note', 'kcal', 'protein', 'carbs', 'fat'],
    ['Rice', 'White rice (cooked)', 'usda-fdc:9', 'g', 1, 'veg', 'x', '', '', '', ''], ['Milk', 'Low fat milk', 'usda-fdc:2', 'ml', 1.03, 'veg', 'x', '', '', '', ''],
    ['Low Fat Paneer', 'Low fat paneer', 'label:acme-low-fat-paneer', 'g', 1, 'veg', 'x', 170, 21, 4.5, 8]]));
  const small = spawnSync('npx', ['tsx', 'scripts/food-import/template-foods.ts', dir, list], { cwd: root, encoding: 'utf8' });
  assert.equal(small.status, 0, small.stderr);
  const part = (name) => sql(path.join('template-foods', name));
  const results = async (text) => (await q(text)).rows.filter((r) => r.result).map((r) => [r.what, Number(r.found), r.result]);
  for (let run = 0; run < 2; run += 1) {
    await q(part('import.sql'));
    await q(part('hide-old.sql'));
    assert.deepEqual(await results(part('check.sql')), [['New foods', 2, 'ok'], ['Foods imported twice', 0, 'ok'], ['Old foods hidden', 3, 'ok'], ['Foods from a product label', 1, 'ok']]);
  }
  const ours = async () => (await q(`select * from public.food_items where source in ('usda-fdc:9', 'usda-fdc:2') or source like 'label:%' order by source`)).rows;
  const short = await ours();
  assert.deepEqual(short.map((r) => [r.name, r.serving_unit]), [['Low fat paneer', 'g'], ['Low fat milk', 'ml'], ['White rice (cooked)', 'g']]);

  await apply();
  assert.deepEqual(await ours(), short, 'they keep their short names and their values');
  assert.equal((await q('select 1 from public.food_items where source is not null')).rows.length, foods.length + 1);
  assert.deepEqual((await results(sql('check.sql'))).slice(0, 2), [['New foods', 7, 'ok'], ['Foods imported twice', 0, 'ok']], 'the food from a label is not counted as one too many');
  await q(part('unhide-old.sql'));
  assert.equal((await everything()).find((r) => r.id === id.paneer).hidden, false);
});

await db.end();
fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);

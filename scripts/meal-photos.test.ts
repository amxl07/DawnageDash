import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LOGGED_MEALS } from '../shared/meal-log';
import { isMealPhotoPath, MEAL_PHOTO_BUCKET, MEAL_PHOTO_DAYS, mealPhotoPath } from '../shared/meal-photos';

const ME = '11111111-1111-4111-8111-111111111111';
const THEM = '22222222-2222-4222-8222-222222222222';

test('a photo’s place: the client, the day, the meal and the time', () => {
  assert.equal(mealPhotoPath(ME, '2026-12-28', 'Lunch', 'webp', 1766912345678), `${ME}/2026-12-28/lunch_1766912345678.webp`);
  assert.equal(mealPhotoPath(ME, '2026-12-28', 'Mid Morning Snack', 'jpg', 1), `${ME}/2026-12-28/mid_morning_snack_1.jpg`);
  for (const meal of LOGGED_MEALS) for (const type of ['jpg', 'webp'] as const) {
    const path = mealPhotoPath(ME, '2026-12-28', meal, type);
    assert.equal(isMealPhotoPath(path, ME), true, path);
    // The rule for uploads in migration 24, and its longest name.
    assert.match(path, /^[0-9a-f-]{36}\/[0-9]{4}-[0-9]{2}-[0-9]{2}\/[a-z_]+_[0-9]+\.(jpg|webp)$/);
    assert.ok(path.length <= 200);
  }
  assert.notEqual(mealPhotoPath(ME, '2026-12-28', 'Lunch', 'webp', 1), mealPhotoPath(ME, '2026-12-28', 'Lunch', 'webp', 2));
});

test('anything else isn’t one', () => {
  const day = `${ME}/2026-12-28`;
  const strange = [
    `${THEM}/2026-12-28/lunch_1.webp`, `${day}/../../${THEM}/2026-12-28/lunch_1.webp`, `${ME}/../${THEM}/lunch_1.webp`, `${ME}/lunch_1.webp`, `${day}/more/lunch_1.webp`,
    `${ME}/2026-02-30/lunch_1.webp`, `${ME}/2026-13-01/lunch_1.webp`, `${ME}/today/lunch_1.webp`, `${ME}/26-12-28/lunch_1.webp`,
    `${day}/lunch_1.png`, `${day}/lunch_1.webp.exe`, `${day}/lunch_1`, `${day}/lunch_1.WEBP`, `${day}/lunch.webp`, `${day}/lunch_.webp`, `${day}/brunch_1.webp`, `${day}/lunch_1.webp\n`,
    `/${day}/lunch_1.webp`, `https://elsewhere.invalid/${day}/lunch_1.webp`, '', ME,
  ];
  for (const path of strange) assert.equal(isMealPhotoPath(path, ME), false, JSON.stringify(path));
  assert.equal(isMealPhotoPath(`${day}/lunch_1.webp`, ''), false);
  for (const value of [null, undefined, 5, {}]) assert.equal(isMealPhotoPath(value as unknown as string, ME), false);
});

test('a place that can’t be is refused, before anything is uploaded', () => {
  assert.throws(() => mealPhotoPath(ME, '2026-02-30', 'Lunch', 'webp', 1));
  assert.throws(() => mealPhotoPath('../someone', '2026-12-28', 'Lunch', 'webp', 1));
  assert.throws(() => mealPhotoPath(ME, '2026-12-28', 'Lunch', 'png' as 'jpg', 1));
});

test('the bucket and the days are those of migration 24', async () => {
  const { readFileSync } = await import('node:fs');
  const migration = readFileSync(new URL('../sqlmigrationfiles/2026-12-28_24_meal_logs.sql', import.meta.url), 'utf8');
  assert.ok(migration.includes(`values ('${MEAL_PHOTO_BUCKET}', '${MEAL_PHOTO_BUCKET}', false`));
  assert.ok(migration.includes(`::date - ${MEAL_PHOTO_DAYS})`));
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PAGE, readAll } from '../client/src/lib/read-all';

/** A table of `count` rows that answers as the API does, a page at a time. Records the ranges asked for. */
const table = (count: number, failFrom = Infinity) => {
  const asked: [number, number][] = [];
  const page = async (from: number, to: number) => {
    asked.push([from, to]);
    if (from >= failFrom) return { data: null, error: { message: 'connection lost' } };
    return { data: Array.from({ length: count }, (_, n) => ({ n })).slice(from, to + 1), error: null };
  };
  return { asked, page };
};

test('a short table is one read', async () => {
  const { asked, page } = table(3);
  assert.deepEqual((await readAll(page)).map((r) => r.n), [0, 1, 2]);
  assert.deepEqual(asked, [[0, PAGE - 1]]);
});

test('a long table is read in pages of 1000, every row once', async () => {
  const { asked, page } = table(2345);
  const rows = await readAll(page);
  assert.equal(PAGE, 1000);
  assert.deepEqual(rows.map((r) => r.n), Array.from({ length: 2345 }, (_, n) => n));
  assert.deepEqual(asked, [[0, 999], [1000, 1999], [2000, 2999]]);
});

test('an exact multiple of 1000 ends with an empty page', async () => {
  const { asked, page } = table(2000);
  assert.equal((await readAll(page)).length, 2000);
  assert.deepEqual(asked, [[0, 999], [1000, 1999], [2000, 2999]]);
});

test('an error on the second page fails the whole read', async () => {
  const { page } = table(2500, 1000);
  await assert.rejects(readAll(page), /connection lost/);
});

// Which coach a month is counted for, when the client changes coach around midnight on the 1st.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '..');

/** The page's own calculation, without a database client. */
async function calculation(): Promise<typeof import('../client/src/lib/admin-business-utils').calculateMonthlyCoachPayouts> {
  const { outputFiles } = await build({
    stdin: { contents: "export { calculateMonthlyCoachPayouts } from './client/src/lib/admin-business-utils';", resolveDir: root, loader: 'ts' },
    bundle: true, write: false, platform: 'node', format: 'cjs', packages: 'external', alias: { '@': path.join(root, 'client/src') },
    plugins: [{
      name: 'no-database',
      setup: (b) => {
        b.onResolve({ filter: /^@\/lib\/supabase$/ }, () => ({ path: 'supabase', namespace: 'none' }));
        b.onLoad({ filter: /.*/, namespace: 'none' }, () => ({ contents: 'export const supabase = {};' }));
      },
    }],
  });
  const module = { exports: {} as any };
  new Function('require', 'module', 'exports', outputFiles[0].text)(require, module, module.exports);
  return module.exports.calculateMonthlyCoachPayouts;
}

const coaches = [{ id: 'old', full_name: 'Old Coach' }, { id: 'new', full_name: 'New Coach' }];
const clients = [{ id: 'c', coach_id: 'new', package_duration: 6 }];
const payments = [{ client_id: 'c', total_amount: '60000' }];
const commissions = coaches.map((c) => ({ coach_id: c.id, commission_percentage: '10' }));
const event = (event_type: string, coach_id: string, created_at: string | null) => ({ client_id: 'c', coach_id, event_type, created_at });
const CHANGE = '2026-11-30T20:30:00+00:00';   // 02:00 on 1 December in India
const first = event('assigned', 'old', '2026-10-05T06:00:00+00:00');
const history = [first, event('unassigned', 'old', CHANGE), event('assigned', 'new', CHANGE)];

/** Who has the client in that month: the coach ids with a share of the deal. */
async function counted(zone: string, month: number, events = history) {
  const calculate = await calculation();
  const before = process.env.TZ;
  process.env.TZ = zone;
  try {
    return calculate(coaches, clients, payments, commissions, [...events], month, 2026).results.filter((r) => r.totalClients).map((r) => r.coachId);
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
}

test('a change of coach counts from the month it happened in where the admin is', async () => {
  assert.deepEqual(await counted('Asia/Kolkata', 11), ['old']);
  assert.deepEqual(await counted('Asia/Kolkata', 12), ['new']);
  // In London it happened in November, so November is already the new coach's.
  assert.deepEqual(await counted('UTC', 11), ['new']);
  assert.deepEqual(await counted('UTC', 12), ['new']);
});

test('two events at one time are taken in the order they are in', async () => {
  const other = [first, event('assigned', 'new', CHANGE), event('unassigned', 'old', CHANGE)];
  assert.deepEqual(await counted('Asia/Kolkata', 12, other), []);
});

test('an event without a date counts as today, not as before everything', async () => {
  // Today is after November 2026, so that month is still the old coach's.
  assert.deepEqual(await counted('Asia/Kolkata', 11, [first, event('assigned', 'new', null)]), ['old']);
});

import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { calculateAttentionScore, saysNo } from '../client/src/lib/coach-utils';
import { buildRosterEntry } from '../client/src/lib/coach-roster';
import { rosterInputs } from './fixtures/roster';

/** Saturday 19 December 2026. */
const NOW = new Date(2026, 11, 19, 10, 15);

test('scores don’t depend on the computer’s clock', () => {
  const inputs = rosterInputs(NOW);
  const given = inputs.map((i) => calculateAttentionScore(i.checkIns, i.weekly, i.measurements, i.photos, NOW).level);
  mock.timers.enable({ apis: ['Date'], now: NOW });
  try {
    assert.deepEqual(inputs.map((i) => calculateAttentionScore(i.checkIns, i.weekly, i.measurements, i.photos).level), given);
  } finally {
    mock.timers.reset();
  }
});

test('a denial is not a reason', () => {
  for (const no of ['Nil.', 'No pain', '  NONE ', 'n/a', '']) assert.equal(saysNo(no), true, JSON.stringify(no));
  for (const yes of ['No pain but knee is stiff', 'Left knee, sharp on squats']) assert.equal(saysNo(yes), false, yes);

  const words = ['no', 'none', 'nil', 'nill', 'nothing', 'nope', 'nah', 'na', 'n/a', '0', 'zero', 'no pain', 'no issue', 'no issues', 'no problem', 'no problems',
    'not really', 'all good', 'nahi', 'nahin', 'nhi', 'koi nahi'];
  for (const word of words) for (const written of [word, `  ${word.toUpperCase().replace(' ', '   ')}!! `, `“${word}.”`]) assert.equal(saysNo(written), true, JSON.stringify(written));
  for (const real of ['No, but my back hurts', 'Not really sleeping well', '0 energy', '2', 'Yes', 'नहीं', 'हाँ', 'ഇല്ല', 'കാൽമുട്ട് വേദന']) assert.equal(saysNo(real), false, real);
  // The rows are text; one odd value must not take a page down.
  assert.deepEqual([null, undefined, 0, 2, true, {}].map((odd) => saysNo(odd)), [true, true, true, false, false, false]);

  const [client] = rosterInputs(NOW);
  const weekly = (joint_pain: unknown) => [{ ...client.weekly[0], joint_pain: joint_pain as string, missed_sessions: 'Nil', recovery_issues: 'All good' }];
  const score = (joint_pain: unknown) => calculateAttentionScore(client.checkIns, weekly(joint_pain), client.measurements, client.photos, NOW);
  assert.equal(score('Left knee').score - score('No pain').score, 20);
  assert.deepEqual(score('No pain').reasons.filter((r) => /Joint|Missed|Recovery/.test(r)), []);
  const entry = buildRosterEntry({ ...client, weekly: weekly('No pain') });
  assert.deepEqual(entry.reasons.filter((r) => /^(Joint pain|Missed sessions|Recovery)/.test(r)), []);
  assert.ok(buildRosterEntry({ ...client, weekly: weekly(2) }).reasons.includes('Joint pain: 2'));
});

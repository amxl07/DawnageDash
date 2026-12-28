import assert from 'node:assert/strict';
import test from 'node:test';
import type { CoachProfile } from '../shared/coach-profile';
import { contentOf, nearLimit, problemsOf, sameText, textOf, type ProfileText } from '../client/src/lib/coach-profile-draft';

const ids = () => { let n = 0; return () => `line-${(n += 1)}`; };
const FULL: CoachProfile = {
  coach_id: 'riya', title: 'Coach', photo: 'riya/photo.jpg', photo_small: 'riya/small.jpg', face_x: 0.5, face_y: 0.4, coaching_since: 2020, clients_coached: 140, reply_hours: 24,
  specialties: ['Strength'], about: 'One.\n\nTwo.', approach: ['Step by step'], achievements: [{ year: 2023, text: 'First' }, { year: null, text: 'Second' }], languages: ['Hindi'],
  availability: 'Mornings', whatsapp: '+919800000000', with_dawnage_since: '2025-03-01', revision: 3,
};
const typed = (change: Partial<ProfileText> = {}): ProfileText => ({ ...textOf(null, ids()), ...change });
const line = (text: string, id = text) => ({ id, text });

test('a stored profile comes through the form as it was', () => {
  const { coach_id, photo, photo_small, face_x, face_y, revision, ...content } = FULL;
  assert.deepEqual(contentOf(textOf(FULL, ids())), content);
});
test('no profile is an empty form with one line in each list, and saves as nothing', () => {
  const text = textOf(null, ids());
  assert.deepEqual([text.specialties, text.approach, text.languages, text.achievements].map((lines) => lines.length), [1, 1, 1, 1]);
  assert.deepEqual(contentOf(text), {
    title: null, coaching_since: null, clients_coached: null, reply_hours: null, specialties: [], about: null, approach: [], achievements: [], languages: [],
    availability: null, whatsapp: null, with_dawnage_since: null,
  });
  assert.deepEqual(problemsOf(text, 2026), []);
});
test('numbers as people write them', () => {
  for (const [clients, stored] of [['140+', 140], [' 1,240 ', 1240], ['1 240', 1240], ['7', 7], ['', null]] as const) {
    assert.deepEqual(problemsOf(typed({ clients }), 2026), [], clients);
    assert.equal(contentOf(typed({ clients })).clients_coached, stored, clients);
  }
  for (const clients of ['0', '100000', '12.5', '-3', 'many', '+']) assert.equal(problemsOf(typed({ clients }), 2026)[0]?.field, 'clients', clients);
  for (const coachingSince of ['1949', '2027', '20', '2020.5', 'x']) assert.equal(problemsOf(typed({ coachingSince }), 2026)[0]?.field, 'coachingSince', coachingSince);
  assert.deepEqual(problemsOf(typed({ coachingSince: '1950' }), 2026), []);
});
test('a month needs a year and a year a month', () => {
  assert.equal(problemsOf(typed({ sinceMonth: '3' }), 2026)[0].field, 'sinceYear');
  assert.equal(problemsOf(typed({ sinceYear: '2025' }), 2026)[0].field, 'sinceMonth');
  assert.equal(contentOf(typed({ sinceMonth: '3', sinceYear: '2025' })).with_dawnage_since, '2025-03-01');
  assert.equal(contentOf(typed({ sinceMonth: '12', sinceYear: '2025' })).with_dawnage_since, '2025-12-01');
});
test('a year without words isn’t dropped in silence, and words without a year are fine', () => {
  const at = (year: string, text: string) => problemsOf(typed({ achievements: [{ id: 'a', year, text }] }), 2026).map((problem) => problem.field);
  assert.deepEqual(at('2023', ' '), ['a']);
  assert.deepEqual(at('', 'First'), []);
  assert.deepEqual(at('', ''), []);
  assert.deepEqual(at('23', 'First'), ['a-year']);
  assert.deepEqual(at('2027', 'First'), ['a-year']);
});
test('only what is too long is said while typing; spaces at the ends don’t count, and an emoji is one', () => {
  const problems = problemsOf(typed({ title: ` ${'💪'.repeat(61)} `, clients: 'x' }), 2026);
  assert.deepEqual(problems.map(({ field, live, message }) => [field, live, message]), [['title', true, '1 character too many'], ['clients', false, 'Give a whole number from 1 to 99,999']]);
  assert.deepEqual(problemsOf(typed({ title: ` ${'💪'.repeat(60)} ` }), 2026), []);
  assert.equal(problemsOf(typed({ specialties: [line('ok'), line('s'.repeat(33), 'long')] }), 2026)[0].message, '3 characters too many');
});
test('how much is left is said only near the end', () => {
  assert.equal(nearLimit('x'.repeat(49), 60), null);
  assert.equal(nearLimit('x'.repeat(54), 60), '6 characters left');
  assert.equal(nearLimit('x'.repeat(59), 60), '1 character left');
  assert.equal(nearLimit('x'.repeat(60), 60), '0 characters left');
  assert.equal(nearLimit('x'.repeat(61), 60), null);   // then it is a problem
  assert.equal(nearLimit('x'.repeat(899), 1000), null);
  assert.equal(nearLimit('x'.repeat(900), 1000), '100 characters left');
});
test('blank lines, spaces and the same line twice are no change', () => {
  const was = textOf(FULL, ids());
  assert.equal(sameText(was, { ...was, title: ' Coach  ', specialties: [line(' Strength'), line(''), line('strength')], clients: '140+' }), true);
  assert.equal(sameText(was, { ...was, title: 'Coach.' }), false);
  assert.equal(sameText(was, { ...was, clients: '14o' }), false);   // something typed that can't be stored is a change too
  assert.equal(sameText(was, { ...was, achievements: [...was.achievements, { id: 'n', year: '2024', text: '' }] }), false);
  assert.equal(sameText(was, { ...was, specialties: [] }), false);
});

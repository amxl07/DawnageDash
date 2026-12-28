import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COACH_MEDIA_BUCKET, coachMediaPath, isCoachMediaPath } from '../shared/coach-media';

const coach = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const id = 'aaaaaaaa-0000-4000-8000-00000000000a';

test('a path is what the database accepts: the coach’s folder, the kind and a new id', () => {
  assert.equal(COACH_MEDIA_BUCKET, 'coach_media');
  assert.equal(coachMediaPath(coach, 'photo', id), `${coach}/photo-${id}.jpg`);
  assert.equal(coachMediaPath(coach, 'small', id), `${coach}/small-${id}.jpg`);
  assert.equal(coachMediaPath(coach, 'certificate', id), `${coach}/certificate-${id}.jpg`);
});

test('isCoachMediaPath: only what is in this coach’s folder and named like that', () => {
  for (const kind of ['photo', 'small', 'certificate'] as const) assert.equal(isCoachMediaPath(coachMediaPath(coach, kind, id), coach), true, kind);
  const wrong = {
    'another coach': coachMediaPath(other, 'photo', id), 'a way out of the folder': `${coach}/../${other}/photo-${id}.jpg`, 'a wrong ending': `${coach}/photo-${id}.png`, 'no ending': `${coach}/photo-${id}`,
    'a wrong kind': `${coach}/passport-${id}.jpg`, 'no id': `${coach}/photo-1.jpg`, 'something after it': `${coach}/photo-${id}.jpg\n`, 'something before it': `/${coach}/photo-${id}.jpg`, 'an address': `https://example.invalid/${coach}/photo-${id}.jpg`, empty: '',
  };
  for (const [what, path] of Object.entries(wrong)) assert.equal(isCoachMediaPath(path, coach), false, what);
  assert.equal(isCoachMediaPath(coachMediaPath(coach, 'photo', id), '.*'), false, 'the coach’s id is no pattern');
});

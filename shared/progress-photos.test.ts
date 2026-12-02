import assert from 'node:assert/strict';
import test from 'node:test';
import { canonicalPhotoReference, photoReferencesForSave, replacedPhotoPaths, signPhoto, photoUrlForSession, thumbnailPath } from './progress-photos.ts';

const owner = '11111111-1111-4111-8111-111111111111';
const project = 'https://fixture.supabase.co';
const path = `${owner}/2026-09-19/side_(left)_123.jpg`;
const legacy = `${project}/storage/v1/object/public/progress_photos/${path}`;

test('accepts existing mobile/web paths and converts only same-project legacy public URLs', () => {
  assert.equal(canonicalPhotoReference(path, project, owner), path);
  assert.equal(canonicalPhotoReference(legacy, project, owner), path);
  assert.equal(canonicalPhotoReference(legacy.replace('(left)', '%28left%29'), project, owner), path);
});

test('accepts the .jpeg/.png/.JPG photos already stored by older uploads', () => {
  for (const name of ['front_view_123.jpeg', 'side_(left)_123.png', 'back_123.JPG']) {
    const stored = `${owner}/2026-02-15/${name}`;
    assert.equal(canonicalPhotoReference(`${project}/storage/v1/object/public/progress_photos/${stored}`, project, owner), stored);
  }
  assert.throws(() => canonicalPhotoReference(path.replace('.jpg', '.gif'), project, owner));
});

test('rejects foreign, signed, mismatched-owner, malformed and normalized-away traversal references', () => {
  for (const value of [legacy.replace('fixture.', 'other.'), legacy.replace('/public/', '/sign/'),
    legacy + '?token=secret', legacy + '#fragment', `//fixture.supabase.co/${path}`,
    legacy.replace('/2026-09-19/', '/x/../2026-09-19/'),
    legacy.replace('/2026-09-19/', '/%2e%2e/2026-09-19/'),
    path.replace('/2026', '/%252e%252e/2026'), path.replace('/2026', '\\2026'),
    path.replace('/2026-09-19/', '/2026-02-30/'), path.replace('/2026-09-19/', '/0000-01-01/'),
    path.replace(owner, '22222222-2222-4222-8222-222222222222'),
    'file:///private/photo.jpg', path + '/extra.jpg', '', ' ']) {
    assert.throws(() => canonicalPhotoReference(value, project, owner), undefined, value);
  }
});

test('save preserves canonical references and refuses signed display URLs', () => {
  const fields = { front_url: legacy, back_url: null, side_left_url: path, side_right_url: null };
  assert.deepEqual(photoReferencesForSave(fields, project, owner), { ...fields, front_url: path });
  assert.throws(() => photoReferencesForSave({ ...fields, front_url: legacy.replace('/public/', '/sign/') }, project, owner));
});

test('signs using the authorized storage boundary, short expiry and no public fallback', async () => {
  const calls: unknown[] = [];
  const signer = { createSignedUrl: async (...args: [string, number]) => {
    calls.push(args); return { data: { signedUrl: `${project}/storage/v1/object/sign/progress_photos/${path}?token=fake` }, error: null };
  } };
  const result = await signPhoto(signer, legacy, project, owner, 'viewer-a', () => 1000);
  assert.deepEqual(calls, [[path, 300]]);
  assert.equal(result.expiresAt, 301000);
  assert.equal(photoUrlForSession(result, 'viewer-a', 300999), result.url);
  assert.equal(photoUrlForSession(result, 'viewer-a', 301000), null);
  assert.equal(photoUrlForSession(result, 'viewer-b', 1001), null);
  assert.equal(photoUrlForSession(result, null, 1001), null);
  await assert.rejects(() => signPhoto({ createSignedUrl: async () => ({ data: null, error: { message: legacy } }) }, legacy, project, owner, 'viewer-a'),
    (error: Error) => error.message === 'Photo access unavailable. Try again.');
  await assert.rejects(() => signPhoto({ createSignedUrl: async () => ({ data: { signedUrl: legacy }, error: null }) }, path, project, owner, 'viewer-a'));
});

test('replacedPhotoPaths returns only replaced or cleared own objects', () => {
  const newer = `${owner}/2026-09-19/front_999.jpg`;
  const previous = { front_url: legacy, back_url: `${owner}/2026-09-19/back_1.jpg`, side_left_url: 'https://evil.example/x.jpg', side_right_url: null };
  const saved = { front_url: newer, back_url: `${owner}/2026-09-19/back_1.jpg`, side_left_url: null, side_right_url: null };
  assert.deepEqual(replacedPhotoPaths(previous, saved, project, owner), [path]);
  assert.deepEqual(replacedPhotoPaths({ front_url: path }, { ...saved, front_url: null }, project, `${'2'.repeat(8)}-2222-4222-8222-222222222222`), []);
  assert.deepEqual(replacedPhotoPaths(null, saved, project, owner), []);
});

test('thumbnailPath names the app thumbnail stored next to an original', () => {
  assert.equal(thumbnailPath(`${owner}/2026-09-19/front_1.jpg`), `${owner}/2026-09-19/front_1.thumb.webp`);
  assert.equal(thumbnailPath(`${owner}/2026-09-19/side_left_1.JPEG`), `${owner}/2026-09-19/side_left_1.thumb.webp`);
  assert.equal(thumbnailPath(`${owner}/2026-09-19/back_1.png`), `${owner}/2026-09-19/back_1.thumb.webp`);
});

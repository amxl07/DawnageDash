import { drop, dropAll, find, keep } from './mealPhotoFiles.web';
import { photoPath } from './photoFixture';

const revoked = jest.fn();
beforeEach(async () => {
  await dropAll();
  revoked.mockClear();
  URL.revokeObjectURL = revoked;
});

it('keeps a photo while the page is open, and lets go of it when it was sent', async () => {
  await expect(find(photoPath())).resolves.toBeNull();
  await expect(keep('blob:small', photoPath())).resolves.toBe('blob:small');
  await expect(find(photoPath())).resolves.toBe('blob:small');
  await drop(photoPath());
  await expect(find(photoPath())).resolves.toBeNull();
  expect(revoked.mock.calls).toEqual([['blob:small']]);
  await drop(photoPath());
  expect(revoked).toHaveBeenCalledTimes(1);
});

it('dropping all leaves nothing', async () => {
  await keep('blob:a', photoPath());
  await keep('blob:b', photoPath('lunch_1.webp'));
  await dropAll();
  await expect(find(photoPath())).resolves.toBeNull();
  await expect(find(photoPath('lunch_1.webp'))).resolves.toBeNull();
  expect(revoked).toHaveBeenCalledTimes(2);
});

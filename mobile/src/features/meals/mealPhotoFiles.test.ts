import { Directory, File, Paths } from 'expo-file-system';

import { clearPhotoTempFiles } from '@/lib/photoTempFiles';
import { mealId } from './mealFixture';
import { drop, dropAll, find, keep } from './mealPhotoFiles';
import { photoPath, photoPhone } from './photoFixture';

const phone = photoPhone({ Directory, File, Paths } as typeof import('expo-file-system'));
const made = (name = 'small.webp') => phone.temporary('ImageManipulator', name);
beforeEach(() => phone.empty());

it('keeps a photo in the documents, out of the caches, and finds it by its path', async () => {
  const uri = await keep(made(), photoPath());
  expect(uri.startsWith(Paths.document.uri)).toBe(true);
  await expect(find(photoPath())).resolves.toBe(uri);
  expect(phone.temporaries()).toEqual([]);
});

it('closing the progress photos empties the caches, and leaves the photo of a meal', async () => {
  const uri = await keep(made(), photoPath());
  made('progress.jpg');
  await clearPhotoTempFiles();
  expect(phone.temporaries()).toEqual([]);
  await expect(find(photoPath())).resolves.toBe(uri);
});

it('keeps the photos of two meals and of two accounts apart', async () => {
  const theirs = photoPath('breakfast_1.webp', mealId(1));
  await keep(made('a.webp'), photoPath());
  await keep(made('b.webp'), photoPath('lunch_1.webp'));
  await keep(made('c.webp'), theirs);
  await drop(photoPath());
  await expect(find(photoPath())).resolves.toBeNull();
  await expect(find(photoPath('lunch_1.webp'))).resolves.not.toBeNull();
  await expect(find(theirs)).resolves.not.toBeNull();
});

it('dropping one that isn’t there is no error, and dropping all leaves nothing', async () => {
  await expect(dropAll()).resolves.toBeUndefined();
  await expect(drop(photoPath())).resolves.toBeUndefined();
  await keep(made('a.webp'), photoPath());
  await keep(made('b.webp'), photoPath('lunch_1.webp', mealId(1)));
  await dropAll();
  expect(phone.kept()).toEqual([]);
});

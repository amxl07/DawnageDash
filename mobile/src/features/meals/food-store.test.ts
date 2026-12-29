import { File, Paths } from 'expo-file-system';

import { deletePack } from '@/lib/gym-pack';
import { clearPhotoTempFiles } from '@/lib/photoTempFiles';
import { foodStore } from './food-store';

jest.mock('@/lib/app-version', () => ({ clientInfo: 'x' }));
jest.mock('@react-native-community/netinfo', () => ({}));

const files = () => Paths.cache.list().map(({ name }) => name);
beforeEach(() => { for (const entry of Paths.cache.list()) entry.delete(); });
afterEach(() => jest.restoreAllMocks());

it('keeps the list in one file of the cache folder, and gives it back', async () => {
  await expect(foodStore.read()).resolves.toBeNull();
  await foodStore.write('first');
  await foodStore.write('Jalapeño, crème fraîche');
  await expect(foodStore.read()).resolves.toBe('Jalapeño, crème fraîche');
  expect(files()).toHaveLength(1);
});

it('signing out leaves it: it isn’t part of the pack, nor of the photos', async () => {
  await foodStore.write('the list');
  deletePack();
  await clearPhotoTempFiles();
  await expect(foodStore.read()).resolves.toBe('the list');
});

it('without room for a new one the old one stays whole, and no part of the new one is left', async () => {
  await foodStore.write('the old list');
  const write = File.prototype.write;
  jest.spyOn(File.prototype, 'write').mockImplementation(function (this: File) { write.call(this, 'the n'); throw new Error('No space left on device'); });
  await expect(foodStore.write('the new list')).rejects.toThrow('No space left');
  await expect(foodStore.read()).resolves.toBe('the old list');
  expect(files()).toHaveLength(1);
});

it('throws it away, also when there is none', async () => {
  await expect(foodStore.remove()).resolves.toBeUndefined();
  await foodStore.write('broken');
  await foodStore.remove();
  await expect(foodStore.read()).resolves.toBeNull();
  expect(files()).toEqual([]);
});

import { Directory, File, Paths } from 'expo-file-system';

import { mealId } from '@/features/meals/mealFixture';
import { keep } from '@/features/meals/mealPhotoFiles';
import { photoPath, photoPhone } from '@/features/meals/photoFixture';

const mockInvoke = jest.fn();
const mockClear = jest.fn(async () => {});
const mockCancelAll = jest.fn(async () => {});

jest.mock('@/lib/supabase', () => ({ supabase: { functions: { invoke: (...args: unknown[]) => mockInvoke(...args) } } }));
jest.mock('@react-native-async-storage/async-storage', () => ({ clear: () => mockClear() }));
jest.mock('@/lib/reminders', () => ({ cancelAll: () => mockCancelAll() }));

import { deleteAccount } from './deleteAccount';

beforeEach(() => jest.clearAllMocks());

test('deletes on the server, then wipes this device and signs out', async () => {
  mockInvoke.mockResolvedValue({ data: { deleted: true }, error: null });
  const signOut = jest.fn(async () => {});
  await deleteAccount(signOut);
  expect(mockInvoke).toHaveBeenCalledWith('delete-account', { method: 'POST' });
  expect(mockCancelAll).toHaveBeenCalled();
  expect(mockClear).toHaveBeenCalled();
  expect(signOut).toHaveBeenCalled();
});

test('leaves no photo of a meal behind, also not one that was still waiting; a refusal leaves them alone', async () => {
  const phone = photoPhone({ Directory, File, Paths } as typeof import('expo-file-system'));
  await keep(phone.temporary('ImageManipulator', 'a.webp'), photoPath());
  await keep(phone.temporary('ImageManipulator', 'b.webp'), photoPath('lunch_1.webp', mealId(1)));
  mockInvoke.mockResolvedValue({ data: null, error: new Error('Failed to send a request') });
  await expect(deleteAccount(jest.fn())).rejects.toThrow();
  expect(phone.kept()).toHaveLength(2);
  mockInvoke.mockResolvedValue({ data: { deleted: true }, error: null });
  await deleteAccount(jest.fn(async () => { expect(phone.kept()).toEqual([]); }));
  expect(phone.kept()).toEqual([]);
});

test('a server refusal keeps the account signed in and shows the server reason', async () => {
  mockInvoke.mockResolvedValue({ data: null, error: { context: { json: async () => ({ error: 'Sign in again to delete your account.' }) } } });
  const signOut = jest.fn(async () => {});
  await expect(deleteAccount(signOut)).rejects.toThrow('Sign in again to delete your account.');
  expect(mockClear).not.toHaveBeenCalled();
  expect(signOut).not.toHaveBeenCalled();
});

test('a network failure gives a retryable message', async () => {
  mockInvoke.mockResolvedValue({ data: null, error: new Error('Failed to send a request') });
  await expect(deleteAccount(jest.fn())).rejects.toThrow(/connection/);
});

import { Alert, Linking } from 'react-native';

import { mayAddPhoto } from './photoPermission';

const mockAsk = jest.fn<Promise<{ granted: boolean; canAskAgain: boolean }>, [string]>();
jest.mock('expo-image-picker', () => ({ requestCameraPermissionsAsync: () => mockAsk('camera'), requestMediaLibraryPermissionsAsync: () => mockAsk('library') }));
let alert: jest.SpyInstance;

beforeEach(() => { mockAsk.mockReset(); alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined); });
afterEach(() => { jest.clearAllMocks(); jest.restoreAllMocks(); });

test.each(['camera', 'library'] as const)('allowed (%s): nothing is said', async (source) => {
  mockAsk.mockResolvedValue({ granted: true, canAskAgain: true });
  await expect(mayAddPhoto(source, 'your progress photo')).resolves.toBe(true);
  expect(mockAsk.mock.calls).toEqual([[source]]);
  expect(alert).not.toHaveBeenCalled();
});

test.each([
  ['camera', true, 'your progress photo', 'Camera access needed', 'Allow access to add your progress photo.'],
  ['library', true, 'your progress photo', 'Photo access needed', 'Allow access to add your progress photo.'],
  ['camera', false, 'your progress photo', 'Camera access needed', 'Enable access in Settings to add your progress photo.'],
  ['library', false, 'a photo of your meal', 'Photo access needed', 'Enable access in Settings to add a photo of your meal.'],
] as const)('not allowed (%s, can ask again: %s): it says so, and leads to Settings', async (source, canAskAgain, what, title, words) => {
  const settings = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
  mockAsk.mockResolvedValue({ granted: false, canAskAgain });
  await expect(mayAddPhoto(source, what)).resolves.toBe(false);
  expect(alert.mock.calls).toEqual([[title, words, [{ text: 'Cancel', style: 'cancel' }, { text: 'Open Settings', onPress: expect.any(Function) }]]]);
  (alert.mock.calls[0][2] as { onPress?: () => void }[])[1].onPress!();
  expect(settings).toHaveBeenCalledTimes(1);
});

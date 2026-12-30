import { act, renderHook } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';
import { Alert } from 'react-native';

import { usePhotoSetEditor, type PhotoSetEditorInput } from './usePhotoSetEditor';

const mockUploadPhoto = jest.fn();
const mockMutateAsync = jest.fn();
jest.mock('expo-haptics', () => ({ selectionAsync: jest.fn(), notificationAsync: jest.fn(), NotificationFeedbackType: { Success: 'success', Error: 'error' } }));
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u' } }) }));
jest.mock('@/hooks/useProgressPhotos', () => ({ usePhotoMutation: () => ({ mutateAsync: mockMutateAsync, isPending: false }) }));
jest.mock('@/lib/photos', () => ({
  ANGLES: [{ key: 'front', label: 'Front', column: 'front_url' }, { key: 'back', label: 'Back', column: 'back_url' }, { key: 'side_left', label: 'Left', column: 'side_left_url' }, { key: 'side_right', label: 'Right', column: 'side_right_url' }],
  MAX_SOURCE_BYTES: 10 * 1024 * 1024,
  uploadPhoto: (...args: unknown[]) => mockUploadPhoto(...args),
}));
jest.mock('@/lib/photoTempFiles', () => ({ clearPhotoTempFiles: async () => undefined }));

test('with onSaved, a successful save reports instead of closing, and keeps the saved reference', async () => {
  jest.mocked(ImagePicker.launchCameraAsync).mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///pick.jpg', width: 900, height: 1200, fileSize: 1000 }] } as never);
  mockUploadPhoto.mockResolvedValue({ objectPath: 'u/2026-12-02/front_1.jpg', bytes: 10, thumbnail: true });
  mockMutateAsync.mockResolvedValue(undefined);
  const input: PhotoSetEditorInput = { visible: true, onClose: jest.fn(), date: '2026-12-02', existing: null, onSaved: jest.fn() };
  const view = await renderHook(() => usePhotoSetEditor(input));
  await act(async () => { await view.result.current.pick('front', 'camera'); });
  expect(view.result.current.slots.front.pendingUri).toBe('file:///pick.jpg');
  await act(async () => { await view.result.current.save(); });
  expect(mockMutateAsync).toHaveBeenCalledWith({ date: '2026-12-02', front_url: 'u/2026-12-02/front_1.jpg', back_url: null, side_left_url: null, side_right_url: null });
  expect(input.onSaved).toHaveBeenCalled();
  expect(input.onClose).not.toHaveBeenCalled();
  expect(view.result.current.slots.front.url).toBe('u/2026-12-02/front_1.jpg');
});

test.each([
  ['camera', true, 'Camera access needed', 'Allow access to add your progress photo.'],
  ['library', false, 'Photo access needed', 'Enable access in Settings to add your progress photo.'],
] as const)('without permission (%s) nothing is picked, and it leads to Settings', async (mode, canAskAgain, title, words) => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const [ask, launch] = mode === 'camera' ? [ImagePicker.requestCameraPermissionsAsync, ImagePicker.launchCameraAsync] : [ImagePicker.requestMediaLibraryPermissionsAsync, ImagePicker.launchImageLibraryAsync];
  jest.mocked(ask).mockResolvedValueOnce({ granted: false, canAskAgain } as never);
  jest.mocked(launch).mockClear();
  const view = await renderHook(() => usePhotoSetEditor({ visible: true, onClose: jest.fn(), date: '2026-12-02', existing: null }));
  await act(async () => { await view.result.current.pick('front', mode); });
  expect(alert.mock.calls).toEqual([[title, words, [{ text: 'Cancel', style: 'cancel' }, expect.objectContaining({ text: 'Open Settings' })]]]);
  expect(launch).not.toHaveBeenCalled();
  alert.mockRestore();
});

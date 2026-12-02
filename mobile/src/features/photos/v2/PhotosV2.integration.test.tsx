import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';

import type { PhotoRow } from '@/hooks/useProgressPhotos';
import { PhotosV2 } from './PhotosV2';

const OWNER = '11111111-1111-4111-8111-111111111111';
const PROJECT = 'https://fixture.supabase.co';
const mockSign = jest.fn();
const mockMutateAsync = jest.fn();
const mockUpload = jest.fn();
let mockRows: PhotoRow[];
jest.mock('expo-router', () => ({ useRouter: () => ({ back: jest.fn() }) }));
jest.mock('expo-router/react-navigation', () => ({ useScrollToTop: () => {} }));
jest.mock('expo-haptics', () => ({ selectionAsync: jest.fn(), notificationAsync: jest.fn(), NotificationFeedbackType: { Success: 'success', Error: 'error' } }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: jest.requireActual('react-native').View }));
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
  launchCameraAsync: jest.fn(), launchImageLibraryAsync: jest.fn(),
}));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: '11111111-1111-4111-8111-111111111111' } }) }));
jest.mock('@/hooks/useCoach', () => ({ useCoach: () => ({ data: { kind: 'assigned', coach: { full_name: 'Riya Shah' } } }) }));
jest.mock('@/hooks/useProgressPhotos', () => ({
  useProgressPhotos: () => ({ data: mockRows, isLoading: false, isError: false, refetch: jest.fn() }),
  usePhotoMutation: () => ({ mutateAsync: mockMutateAsync, isPending: false }),
}));
jest.mock('@/lib/env', () => ({ supabaseUrl: 'https://fixture.supabase.co' }));
jest.mock('@/lib/supabase', () => ({ supabase: { storage: { from: () => ({ createSignedUrls: (...args: unknown[]) => mockSign(...args) }) } } }));
jest.mock('@/lib/photos', () => ({ ...jest.requireActual('@/lib/photos'), uploadPhoto: (...args: unknown[]) => mockUpload(...args) }));
jest.mock('@/lib/photoTempFiles', () => ({ clearPhotoTempFiles: async () => undefined }));
jest.mock('@/lib/dates', () => {
  const actual = jest.requireActual('@/lib/dates');
  return { ...actual, localDateString: (date?: Date) => (date ? actual.localDateString(date) : '2026-12-02') };
});
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('@/lib/offline-state', () => ({ useAppOffline: () => false, useInlineOfflineNotice: () => false }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
jest.mock('@gorhom/bottom-sheet', () => {
  const React = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const Modal = React.forwardRef(function MockModal({ children }: any, ref: any) { React.useImperativeHandle(ref, () => ({ present: () => {}, dismiss: () => {} })); return React.createElement(View, null, children); });
  return { BottomSheetModal: Modal, BottomSheetBackdrop: View, BottomSheetScrollView: View, useBottomSheetTimingConfigs: (config: unknown) => config };
});

const path = (date: string, name: string) => `${OWNER}/${date}/${name}_1.jpg`;
const row = (date: string, fields: Partial<PhotoRow>): PhotoRow =>
  ({ id: date, user_id: OWNER, date, front_url: null, back_url: null, side_left_url: null, side_right_url: null, ...fields });
const signed = (paths: string[]) => ({ error: null, data: paths.map((p) => ({ path: p, error: null, signedUrl: `${PROJECT}/storage/v1/object/sign/progress_photos/${p}?token=t` })) });

async function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}><PhotosV2 /></QueryClientProvider>);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockSign.mockImplementation(async (paths: string[]) => signed(paths));
  mockRows = [
    row('2026-12-01', { front_url: path('2026-12-01', 'front'), side_left_url: path('2026-12-01', 'side_left') }),
    row('2026-11-17', { front_url: path('2026-11-17', 'front'), back_url: path('2026-11-17', 'back') }),
  ];
});

test('the grid signs thumbnails once; full-size photos are signed only when the viewer opens', async () => {
  await show();
  expect(screen.getByText('Private to you and Riya. Use the guides for consistent photos.')).toBeTruthy();
  expect(screen.getByText('1 December 2026')).toBeTruthy();
  await waitFor(() => expect(mockSign).toHaveBeenCalledTimes(1));
  const [paths, ttl] = mockSign.mock.calls[0];
  expect(ttl).toBe(3600);
  expect(paths.every((p: string) => p.endsWith('.thumb.webp'))).toBe(true);
  expect(paths).toHaveLength(4);

  await fireEvent.press(screen.getByTestId('photo-slot-front'));
  await waitFor(() => expect(mockSign).toHaveBeenCalledTimes(2));
  expect(mockSign.mock.calls[1][0]).toEqual([path('2026-11-17', 'front'), path('2026-12-01', 'front')]);
  expect(screen.getByText('2 of 2 · Swipe between dates')).toBeTruthy();

  await fireEvent.press(screen.getByRole('button', { name: 'Compare with baseline' }));
  const split = screen.getByRole('adjustable', { name: 'Comparison split' });
  expect(split.props.accessibilityValue.now).toBe(52);
  await fireEvent(split, 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
  expect(screen.getByRole('adjustable', { name: 'Comparison split' }).props.accessibilityValue.now).toBe(62);
  await fireEvent.press(screen.getByRole('button', { name: 'Previous date' }));
  expect(screen.queryByRole('button', { name: 'Show single photo' })).toBeNull(); // the baseline itself has nothing to compare
});

test('an empty slot: take a photo, use it, uploaded, done', async () => {
  jest.mocked(ImagePicker.launchCameraAsync).mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///back.jpg', width: 900, height: 1200, fileSize: 1000 }] } as never);
  mockUpload.mockResolvedValue({ objectPath: path('2026-12-01', 'back'), bytes: 10, thumbnail: true });
  mockMutateAsync.mockResolvedValue(undefined);
  await show();
  await fireEvent.press(screen.getByRole('button', { name: 'Back: add photo' }));
  await fireEvent.press(screen.getByTestId('photo-take'));
  expect(await screen.findByLabelText('Selected back photo')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('photo-use'));
  await waitFor(() => expect(mockMutateAsync).toHaveBeenCalledWith({
    date: '2026-12-01', front_url: path('2026-12-01', 'front'), side_left_url: path('2026-12-01', 'side_left'), back_url: path('2026-12-01', 'back'), side_right_url: null,
  }));
  expect(await screen.findByText('Uploaded')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('photo-done'));
  expect(screen.queryByText('Uploaded')).toBeNull();
});

test('history shows an older set in the grid, with a way back to this week', async () => {
  await show();
  await fireEvent.press(screen.getByTestId('photo-history'));
  await fireEvent.press(screen.getByRole('button', { name: 'Week 0, baseline, 17 Nov 2026, 2 of 4 photos' }));
  expect(screen.getByText('17 November 2026')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Back to this week' }));
  expect(screen.getByText('1 December 2026')).toBeTruthy();
});

test('a new week starts an empty set for today; a missing thumbnail falls back to the original', async () => {
  mockRows = [row('2026-11-17', { front_url: path('2026-11-17', 'front') })];
  mockSign.mockImplementation(async (paths: string[]) => paths[0].endsWith('.thumb.webp')
    ? { error: null, data: paths.map((p) => ({ path: p, error: 'Object not found', signedUrl: null })) }
    : signed(paths));
  await show();
  expect(screen.getByText('2 December 2026')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Front: add photo' })).toBeTruthy();
  await waitFor(() => expect(mockSign).toHaveBeenCalledTimes(2));
  expect(mockSign.mock.calls[1][0]).toEqual([path('2026-11-17', 'front')]);
});

test('Replace offers Remove photo, which asks first and saves the set without it', async () => {
  const { Alert } = jest.requireActual('react-native') as typeof import('react-native');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => buttons?.find((button) => button.text === 'Remove')?.onPress?.());
  mockMutateAsync.mockResolvedValue(undefined);
  await show();
  await fireEvent.press(screen.getByRole('button', { name: 'Replace Side left photo' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Remove photo' }));
  expect(alert).toHaveBeenCalledWith('Remove side left photo?', 'It will be removed from your progress record.', expect.any(Array));
  await waitFor(() => expect(mockMutateAsync).toHaveBeenCalledWith(expect.objectContaining({ date: '2026-12-01', front_url: path('2026-12-01', 'front'), side_left_url: null })));
  expect(await screen.findByText('Removed')).toBeTruthy();
  alert.mockRestore();
});

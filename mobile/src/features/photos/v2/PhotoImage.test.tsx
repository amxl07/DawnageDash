import { fireEvent, render, screen } from '@testing-library/react-native';

import { PhotoImage } from './PhotoImage';

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }) }));

test('a signed photo is cached in memory by its path; a failed one offers Retry', async () => {
  const onRetry = jest.fn();
  const photo = { url: 'https://x.supabase.co/sign/a.thumb.webp?token=1', cacheKey: 'u/2026-11-30/front_1.thumb.webp' };
  await render(<PhotoImage photo={photo} loading={false} onRetry={onRetry} label="Front, 30 Nov" />);
  const image = screen.getByLabelText('Front, 30 Nov');
  expect(image.props.source).toEqual([expect.objectContaining({ uri: photo.url, cacheKey: photo.cacheKey })]);
  expect(image.props.cachePolicy).toBe('memory');
  await fireEvent(image, 'error', { nativeEvent: { error: 'expired' } });
  await fireEvent.press(screen.getByRole('button', { name: 'Front, 30 Nov unavailable. Retry' }));
  expect(onRetry).toHaveBeenCalled();
});

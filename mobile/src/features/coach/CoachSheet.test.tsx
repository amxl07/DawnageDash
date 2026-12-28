import { act, render, screen } from '@testing-library/react-native';
import { createRef } from 'react';
import type { View } from 'react-native';

import type { PhotoUrl } from '@/features/photos/signPhotos';
import { COACH_ID, FULL_VIEW, media } from './coachFixture';
import { CoachSheet } from './CoachSheet';

const mockMedia = jest.fn((_coach: string | undefined, _paths: (string | null)[]): Record<string, PhotoUrl | null> => ({}));
const mockView = jest.fn();
const mockSheet = jest.fn();
jest.mock('./useCoachMedia', () => ({ useCoachMedia: (coach: string | undefined, paths: (string | null)[]) => mockMedia(coach, paths) }));
jest.mock('./CoachProfileView', () => ({ CoachProfileView: (props: unknown) => { mockView(props); return null; } }));
jest.mock('@/hooks/useCoach', () => ({ useCoach: () => ({ data: { kind: 'assigned', coach: { id: '00000000-0000-4000-8000-000000000002' } } }) }));
jest.mock('@/design', () => ({ DesignSheet: ({ children, ...props }: { children: unknown }) => { mockSheet(props); return children; } }));

const from = createRef<View>();
const sheet = (visible: boolean) => <CoachSheet view={FULL_VIEW} visible={visible} onClose={close} returnFocusRef={from} />;
const close = jest.fn();
beforeEach(() => jest.clearAllMocks());

test('a quiet sheet that says whose it is and returns to what opened it', async () => {
  await render(sheet(true));
  expect(mockSheet.mock.lastCall![0]).toMatchObject({ visible: true, title: 'Your coach', smallTitle: true, ground: 'canvas', returnFocusRef: from, onClose: close });
});

test('the photo is asked for once the sheet opens, and not before', async () => {
  const { rerender } = await render(sheet(false));
  expect(mockMedia.mock.lastCall).toEqual([COACH_ID, []]);
  await rerender(sheet(true));
  expect(mockMedia.mock.lastCall).toEqual([COACH_ID, [media('photo')]]);
  expect(mockView.mock.lastCall![0].photo).toBeUndefined();
  mockMedia.mockReturnValue({ [media('photo')]: { url: 'https://fixture.example/p', cacheKey: media('photo') } });
  await rerender(sheet(true));
  expect(mockView.mock.lastCall![0].photo).toEqual({ url: 'https://fixture.example/p', cacheKey: media('photo') });
  // It stays while the sheet closes, and is there at once the next time.
  await rerender(sheet(false));
  expect(mockMedia.mock.lastCall).toEqual([COACH_ID, [media('photo')]]);
});

test('the parts arrive the first time only', async () => {
  const { rerender } = await render(sheet(true));
  expect(mockView.mock.lastCall![0].arrive).toBe(true);
  await rerender(sheet(false));
  await act(async () => undefined);
  await rerender(sheet(true));
  expect(mockView.mock.lastCall![0].arrive).toBe(false);
  expect(screen.toJSON()).toBeNull();
});

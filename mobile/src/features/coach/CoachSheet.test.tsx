import { act, render, screen } from '@testing-library/react-native';
import { createRef } from 'react';
import type { View } from 'react-native';

import type { PhotoUrl } from '@/features/photos/signPhotos';
import { CERTIFICATES, certificateRow, COACH_ID, FULL_PROFILE, FULL_VIEW, media, viewOf } from './coachFixture';
import { CoachSheet } from './CoachSheet';

const mockMedia = jest.fn((_coach: string | undefined, _paths: (string | null)[]): Record<string, PhotoUrl | null> => ({}));
const mockView = jest.fn();
const mockSheet = jest.fn();
jest.mock('./useCoachMedia', () => ({ useCoachMedia: (coach: string | undefined, paths: (string | null)[]) => mockMedia(coach, paths) }));
jest.mock('./CoachProfileView', () => ({ CoachProfileView: (props: unknown) => { mockView(props); return null; } }));
const mockCertificate = jest.fn();
jest.mock('./CertificateSheet', () => ({ CertificateSheet: (props: unknown) => { mockCertificate(props); return null; } }));
jest.mock('@/hooks/useCoach', () => ({ useCoach: () => ({ data: { kind: 'assigned', coach: { id: '00000000-0000-4000-8000-000000000002' } } }) }));
jest.mock('@/design', () => ({ DesignSheet: ({ children, ...props }: { children: unknown }) => { mockSheet(props); return children; } }));

const from = createRef<View>();
const sheet = (visible: boolean, view = FULL_VIEW) => <CoachSheet view={view} visible={visible} onClose={close} returnFocusRef={from} />;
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

describe('one certificate', () => {
  const line = createRef<View>();
  const last = () => mockCertificate.mock.lastCall![0];
  const shown = viewOf(FULL_PROFILE, [certificateRow(1, { name: 'Yoga', credential_id: 'Y-1' })]);
  const part = shown.parts.find((one) => one.kind === 'certificates')!;
  const choose = () => act(async () => mockView.mock.lastCall![0].onCertificate(part.items[0], line));

  test('opens over the profile and closes to it, keeping its words while it goes', async () => {
    await render(sheet(true, shown));
    expect(last()).toMatchObject({ visible: false, certificate: null, coachId: COACH_ID });
    await choose();
    expect(last()).toMatchObject({ visible: true, certificate: { name: 'Yoga' } });
    expect(last().returnFocusRef.current).toBe(line.current);
    expect(mockSheet.mock.lastCall![0].visible).toBe(true);
    await act(async () => last().onClose());
    expect(last()).toMatchObject({ visible: false, certificate: { name: 'Yoga' } });
    expect(mockSheet.mock.lastCall![0].visible).toBe(true);
    expect(close).not.toHaveBeenCalled();
  });

  test('goes with the profile, and doesn’t come back with it', async () => {
    const { rerender } = await render(sheet(true, shown));
    await choose();
    await rerender(sheet(false, shown));
    expect(last().visible).toBe(false);
    await rerender(sheet(true, shown));
    expect(last().visible).toBe(false);
  });

  test('says what the profile says now, and goes when it is no longer in it', async () => {
    const { rerender } = await render(sheet(true, shown));
    await choose();
    await rerender(sheet(true, viewOf(FULL_PROFILE, [certificateRow(1, { name: 'Yoga, level 2', credential_id: 'Y-1' })])));
    expect(last()).toMatchObject({ visible: true, certificate: { name: 'Yoga, level 2' } });
    await rerender(sheet(true, viewOf(FULL_PROFILE, [CERTIFICATES[1]])));
    expect(last().visible).toBe(false);
  });
});

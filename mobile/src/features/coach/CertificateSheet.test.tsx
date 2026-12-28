import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import { createRef } from 'react';
import { StyleSheet, type View } from 'react-native';

import type { PhotoUrl } from '@/features/photos/signPhotos';
import type { ShownCertificate } from '../../../../shared/coach-profile';
import { CertificateSheet } from './CertificateSheet';
import { COACH_ID, media } from './coachFixture';

const mockMedia = jest.fn((_coach: string | undefined, _paths: (string | null)[]): Record<string, PhotoUrl | null> => ({}));
const mockSheet = jest.fn();
jest.mock('expo-image', () => ({ Image: 'ExpoImage' }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('react-native-safe-area-context', () => ({ ...jest.requireActual('react-native-safe-area-context'), useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('./useCoachMedia', () => ({ useCoachMedia: (coach: string | undefined, paths: (string | null)[]) => mockMedia(coach, paths) }));
jest.mock('@/design', () => ({ ...jest.requireActual('@/design'), DesignSheet: ({ children, ...props }: { children: unknown }) => { mockSheet(props); return children; } }));

const PICTURE = media('certificate');
const URL = { url: 'https://fixture.example/certificate?token=1', cacheKey: PICTURE };
const certificate = (over: Partial<ShownCertificate>): ShownCertificate => ({ id: 'c-1', name: 'Certified Personal Trainer', detail: null, checked: null, credentialId: null, picture: null, opens: true, ...over });
const from = createRef<View>();
const close = jest.fn();
const sheet = (one: ShownCertificate | null, visible = true) => <CertificateSheet certificate={one} coachId={COACH_ID} visible={visible} onClose={close} returnFocusRef={from} />;
const byType = (type: string) => screen.container.queryAll((node) => node.type === type);
const words = () => byType('Text').map((node) => node.children.filter((child) => typeof child === 'string').join('')).filter(Boolean);
const loaded = (width = 800, height = 600) => act(async () => byType('ExpoImage')[0].props.onLoad({ source: { width, height } }));

beforeEach(() => { jest.clearAllMocks(); mockMedia.mockReturnValue({}); });

test('it stands over the profile, and leads back to its line there', async () => {
  await render(sheet(certificate({})));
  expect(mockSheet.mock.lastCall![0]).toMatchObject({ visible: true, title: 'Certificate', smallTitle: true, ground: 'canvas', over: true, returnFocusRef: from, onClose: close });
});

test.each<[string, Partial<ShownCertificate>, string[]]>([
  ['everything', { detail: 'Example Council on Exercise · 2019', credentialId: 'EX-1048-221', checked: '12 Nov 2026', picture: PICTURE },
    ['Certified Personal Trainer', 'Example Council on Exercise · 2019', 'Credential ID', 'EX-1048-221', 'Checked by Dawnage on 12 Nov 2026']],
  ['an ID alone', { credentialId: 'EX-1048-221' }, ['Certified Personal Trainer', 'Credential ID', 'EX-1048-221']],
  ['an ID and a year', { detail: '2019', credentialId: 'EX-1048-221' }, ['Certified Personal Trainer', '2019', 'Credential ID', 'EX-1048-221']],
  ['a picture alone', { picture: PICTURE }, ['Certified Personal Trainer']],
  ['a picture and the issuer, checked', { picture: PICTURE, detail: 'Example Council on Exercise', checked: '1 Dec 2026' },
    ['Certified Personal Trainer', 'Example Council on Exercise', 'Checked by Dawnage on 1 Dec 2026']],
])('only what is there: %s', async (_name, over, expected) => {
  mockMedia.mockReturnValue({ [PICTURE]: URL });
  await render(sheet(certificate(over)));
  expect(words()).toEqual(expected);
  expect(byType('ExpoImage')).toHaveLength(over.picture ? 1 : 0);
  expect(screen.queryAllByTestId('certificate-picture')).toHaveLength(over.picture ? 1 : 0);
  expect(screen.queryAllByRole('button', { name: 'Copy ID' })).toHaveLength(over.credentialId ? 1 : 0);
  expect(screen.getAllByRole('header').map((node) => node.props.children)).toEqual(['Certified Personal Trainer']);
});

describe('the picture', () => {
  const one = certificate({ picture: PICTURE, credentialId: 'EX-1' });
  test('is asked for with its coach, has a quiet place while it loads, and stands whole', async () => {
    await render(sheet(one));
    expect(mockMedia).toHaveBeenLastCalledWith(COACH_ID, [PICTURE]);
    expect(screen.getByTestId('certificate-picture')).toBeOnTheScreen();
    expect(byType('ExpoImage')).toHaveLength(0);
    mockMedia.mockReturnValue({ [PICTURE]: URL });
    await screen.rerender(sheet(one));
    expect(byType('ExpoImage')[0].props).toMatchObject({ source: { uri: URL.url, cacheKey: PICTURE }, cachePolicy: 'memory', contentFit: 'contain' });
    // Nothing to open until it is there.
    expect(screen.queryByRole('button', { name: 'Open the picture large' })).toBeNull();
  });
  test.each([['it can’t be had', null], ['it can’t be loaded', URL]])('is left out when %s', async (_why, photo) => {
    mockMedia.mockReturnValue({ [PICTURE]: photo });
    await render(sheet(one));
    if (photo) await act(async () => byType('ExpoImage')[0].props.onError());
    expect(screen.queryByTestId('certificate-picture')).toBeNull();
    expect(words()).toEqual(['Certified Personal Trainer', 'Credential ID', 'EX-1']);
  });
  test('opens large: whole at first, and larger to read the small print', async () => {
    mockMedia.mockReturnValue({ [PICTURE]: URL });
    await render(sheet(one));
    await loaded();
    await fireEvent.press(screen.getByRole('button', { name: 'Open the picture large' }));
    const viewer = screen.getByTestId('picture-viewer');
    await fireEvent(screen.getByTestId('picture-stage'), 'layout', { nativeEvent: { layout: { width: 400, height: 700, x: 0, y: 0 } } });
    const size = () => { const { width, height } = StyleSheet.flatten(screen.getByTestId('picture-large').props.style); return [width, height]; };
    expect(viewer).toBeOnTheScreen();
    expect(size()).toEqual([400, 300]);
    await fireEvent.press(screen.getByRole('button', { name: 'Larger' }));
    expect(size()).toEqual([1000, 750]);
    await fireEvent.press(screen.getByRole('button', { name: 'Whole picture' }));
    expect(size()).toEqual([400, 300]);
    await fireEvent.press(screen.getByRole('button', { name: 'Close picture' }));
    expect(screen.queryByTestId('picture-viewer')).toBeNull();
  });
});

describe('the ID', () => {
  test('is copied, and it says so', async () => {
    await render(sheet(certificate({ credentialId: 'EX-1048-221' })));
    await fireEvent.press(screen.getByRole('button', { name: 'Copy ID' }));
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith('EX-1048-221');
    expect(await screen.findByText('Copied')).toBeOnTheScreen();
  });
  test('of another certificate wasn’t copied', async () => {
    await render(sheet(certificate({ credentialId: 'EX-1' })));
    await fireEvent.press(screen.getByRole('button', { name: 'Copy ID' }));
    await screen.findByText('Copied');
    await screen.rerender(sheet(certificate({ id: 'c-2', credentialId: 'EX-2' })));
    expect(screen.queryByText('Copied')).toBeNull();
  });
  test('says how when it can’t be copied', async () => {
    jest.mocked(Clipboard.setStringAsync).mockRejectedValueOnce(new Error('not allowed'));
    await render(sheet(certificate({ credentialId: 'EX-1' })));
    await fireEvent.press(screen.getByRole('button', { name: 'Copy ID' }));
    expect(await screen.findByText('Press and hold it to copy')).toBeOnTheScreen();
  });
});

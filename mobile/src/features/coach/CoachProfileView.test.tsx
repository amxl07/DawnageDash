import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import { Linking, StyleSheet } from 'react-native';

import { designPalettes } from '@/theme/colors';
import { designPhoto } from '@/theme/tokens';
import { CERTIFICATES, certificateRow, COACH_NAME, FULL_PROFILE, FULL_VIEW, media, MIXES, profileRow, viewOf } from './coachFixture';
import { CoachProfileView } from './CoachProfileView';

let mockDark = false;
let mockReduced = true;
let mockScale = 1;
jest.mock('expo-image', () => ({ Image: 'ExpoImage' }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
// Reanimated takes its animations out of the style before it reaches the screen: here they are read as they were given.
jest.mock('react-native-reanimated', () => { const actual = jest.requireActual('react-native-reanimated'); return { ...actual, __esModule: true, default: { ...actual.default, View: 'Arriving' } }; });
jest.mock('expo-linear-gradient', () => ({ LinearGradient: 'Fade' }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: mockDark }), useMotion: () => ({ reduced: mockReduced, enabled: !mockReduced }) }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ width: 390, height: 844, scale: 3, fontScale: mockScale }) }));

const PHOTO = { url: 'https://fixture.example/photo?token=1', cacheKey: media('photo') };
const openCertificate = jest.fn();
type Props = Parameters<typeof CoachProfileView>[0];
const page = (view: Props['view'], over: Partial<Props> = {}) => <CoachProfileView view={view} photo={undefined} arrive={false} onCertificate={openCertificate} {...over} />;
const show = (view: Props['view'], over: Partial<Props> = {}) => render(page(view, over));
const byType = (type: string) => screen.container.queryAll((node) => node.type === type);
const flat = (node: { props: Record<string, any> }) => { const style = typeof node.props.style === 'function' ? node.props.style({ pressed: false }) : node.props.style; return (StyleSheet.flatten(style) ?? {}) as Record<string, any>; };
const headings = () => screen.queryAllByRole('header').map((node) => node.props.children as string);
const words = () => byType('Text').map((node) => node.children.filter((child) => typeof child === 'string').join('')).join('\n');

beforeEach(() => { jest.clearAllMocks(); mockDark = false; mockReduced = true; mockScale = 1; });
afterEach(() => jest.restoreAllMocks());

describe('what is there, in every mix', () => {
  test.each(MIXES.filter(({ mix }) => mix !== 'only a name'))('$mix', async ({ profile, certificates, headings: expected, says }) => {
    await show(viewOf(profile, certificates));
    expect(headings()).toEqual(expected);
    for (const one of says) expect(words()).toContain(one);
    expect(words()).not.toMatch(/[–—]|\badd(ed)?\b|\byet\b|missing|nothing|undefined|null/i);
  });
});

describe('the photo', () => {
  const view = viewOf(profileRow({ title: 'Strength coach', photo: media('photo'), photo_small: media('small'), face_x: 0.25, face_y: 0.1 }));
  const name = () => screen.getByRole('header', { name: COACH_NAME });

  test('while it loads, name and title stand on the quiet surface', async () => {
    await show(view, { photo: undefined });
    expect(byType('ExpoImage')).toHaveLength(0);
    expect(flat(name()).color).toBe(designPalettes.light.ink);
    expect(screen.getByText('Strength coach')).toBeOnTheScreen();
    await screen.rerender(page(view, { photo: PHOTO }));
    expect(flat(name()).color).toBe(designPalettes.light.ink);
    expect(byType('Fade')).toHaveLength(0);
  });

  test('once it is there, they are white on a dark fade, and it is cut at the face', async () => {
    await show(view, { photo: PHOTO });
    const [image] = byType('ExpoImage');
    expect(image.props).toMatchObject({ source: { uri: PHOTO.url, cacheKey: PHOTO.cacheKey }, cachePolicy: 'memory', contentFit: 'cover', contentPosition: { left: '25%', top: '10%' } });
    await act(async () => image.props.onLoad());
    expect(flat(name()).color).toBe(designPhoto.onPhoto);
    expect(flat(screen.getByText('Strength coach')).color).toBe(designPhoto.onPhoto);
    const [fade] = byType('Fade');
    // Dark behind all of the words, however many lines they take.
    await fireEvent(fade, 'layout', { nativeEvent: { layout: { height: 480, width: 350, x: 0, y: 0 } } });
    expect(byType('Fade')[0].props.colors).toEqual(['transparent', designPhoto.fade, designPhoto.fadeEnd]);
    expect(byType('Fade')[0].props.locations).toEqual([0, 0.2, 1]);
  });

  test.each([['it can’t be had, or there is no connection', null], ['it can’t be loaded', PHOTO]])('when %s: the top without one', async (_why, photo) => {
    await show(view, { photo });
    if (photo) await act(async () => byType('ExpoImage')[0].props.onError());
    expect(byType('ExpoImage')).toHaveLength(0);
    expect(byType('Fade')).toHaveLength(0);
    expect(flat(name()).color).toBe(designPalettes.light.ink);
    expect(flat(screen.getByText('Strength coach')).color).toBe(designPalettes.light.muted);
    expect(screen.queryByTestId('coach-photo')).toBeNull();
  });
});

describe('the facts', () => {
  const tiles = () => screen.queryAllByTestId('coach-fact');
  test.each([
    [1, profileRow({ clients_coached: 1 })],
    [2, profileRow({ clients_coached: 12, reply_hours: 1 })],
    [3, FULL_PROFILE],
  ])('%s of them', async (count, profile) => {
    await show(viewOf(profile));
    if (count === 1) {
      expect(tiles()).toHaveLength(0);
      expect(screen.getByText('1 client coached')).toBeOnTheScreen();
      return;
    }
    expect(tiles()).toHaveLength(count);
    // Read as a sentence, not as "140+, clients".
    expect(tiles().map((tile) => tile.props.accessibilityLabel)).toEqual(count === 2 ? ['12+ clients coached', 'Replies in about 1 hour'] : ['6 years of coaching', '140+ clients coached', 'Replies in about 4 hours']);
  });

  test('with large text they get the room for it, and stand under each other where there is none', async () => {
    mockScale = 2;
    await show(viewOf(FULL_PROFILE));
    // Three of these don't fit beside each other on a phone. The text itself grows to 1.6 at most.
    expect(flat(tiles()[0]).flexBasis).toBeCloseTo(84 * 1.6);
    expect(flat(tiles()[0].parent!).flexWrap).toBe('wrap');
  });
});

describe('the achievements', () => {
  const rows = () => screen.queryAllByTestId('coach-achievement').map((row) => row.queryAll((node) => node.type === 'Text').map((node) => node.children.join('')));
  test.each<[string, { year: number | null; text: string }[], string[][]]>([
    ['with years, the latest first', [{ year: 2020, text: 'First' }, { year: 2024, text: 'Second' }], [['2024', 'Second'], ['2020', 'First']]],
    ['without', [{ year: null, text: 'Ran a club' }], [['Ran a club']]],
    ['with some', [{ year: null, text: 'Ran a club' }, { year: 2024, text: 'Second' }], [['2024', 'Second'], ['Ran a club']]],
  ])('%s', async (_name, achievements, expected) => {
    await show(viewOf(profileRow({ achievements })));
    expect(rows()).toEqual(expected);
  });
});

describe('about', () => {
  const text = 'A long text.';
  const about = () => screen.getByText(text);
  const measured = (height: number) => fireEvent(about(), 'layout', { nativeEvent: { layout: { height, width: 350, x: 0, y: 0 } } });
  test('"Read more" is there only for more than five lines', async () => {
    await show(viewOf(profileRow({ about: text })));
    expect(flat(about().parent!).maxHeight).toBe(120);
    await measured(120);
    expect(screen.queryByRole('button')).toBeNull();
    await measured(144);
    await fireEvent.press(screen.getByRole('button', { name: 'Read more' }));
    expect(flat(about().parent!).maxHeight).toBeUndefined();
    expect(screen.getByRole('button', { name: 'Read less' }).props.accessibilityState).toMatchObject({ expanded: true });
    await fireEvent.press(screen.getByRole('button', { name: 'Read less' }));
    expect(flat(about().parent!).maxHeight).toBe(120);
  });
  test('five lines of the text size of the client', async () => {
    mockScale = 1.5;
    await show(viewOf(profileRow({ about: text })));
    expect(flat(about().parent!).maxHeight).toBe(180);
    await measured(180);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('the certificates', () => {
  test('only one with a picture or an ID opens, and a checked one says so', async () => {
    await show(viewOf(null, [CERTIFICATES[0], CERTIFICATES[1], certificateRow(9, { name: 'Yoga', credential_id: 'Y-1' })]));
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((button) => button.props.accessibilityLabel)).toEqual(['Certified Personal Trainer, Example Council on Exercise · 2019, checked by Dawnage', 'Yoga']);
    expect(screen.getByLabelText('Sports nutrition, level 1, Example Nutrition School · 2021, checked by Dawnage')).toBeOnTheScreen();
    await fireEvent.press(buttons[1]);
    expect(openCertificate).toHaveBeenCalledWith(expect.objectContaining({ name: 'Yoga', credentialId: 'Y-1' }), expect.objectContaining({ current: expect.anything() }));
  });
  test('the seal over all stands only when every one is checked', async () => {
    await show(viewOf(null, CERTIFICATES));
    expect(screen.getByText('Credentials checked by Dawnage')).toBeOnTheScreen();
    await screen.rerender(page(viewOf(null, [CERTIFICATES[0], certificateRow(9)])));
    expect(screen.queryByText('Credentials checked by Dawnage')).toBeNull();
  });
});

describe('WhatsApp', () => {
  const press = () => fireEvent.press(screen.getByRole('link', { name: 'Message on WhatsApp' }));
  test('opens their chat', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    await show(FULL_VIEW);
    await press();
    expect(openURL).toHaveBeenCalledWith('https://wa.me/919800000000');
    expect(words()).not.toContain('+919800000000');
  });
  test('when it can’t be opened, the number is there to copy', async () => {
    jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no app'));
    await show(FULL_VIEW);
    await press();
    expect(await screen.findByText('+919800000000')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Copy number' }));
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith('+919800000000');
    expect(await screen.findByText('Copied')).toBeOnTheScreen();
  });
});

describe('the parts arrive', () => {
  const arriving = () => byType('Arriving').filter((node) => Boolean(flat(node).animationName)).map((node) => flat(node).animationDelay as number);
  test('one after the other when they are asked to, the photo without waiting', async () => {
    mockReduced = false;
    await show(FULL_VIEW, { arrive: true });
    const delays = arriving();
    expect(delays.length).toBeGreaterThan(5);
    expect([...delays].sort((a, b) => a - b)).toEqual(delays);
    expect(new Set(delays).size).toBe(delays.length);
    await screen.rerender(page(FULL_VIEW, { arrive: false }));
    expect(arriving()).toEqual([]);
  });
  test('at once with Reduce Motion', async () => {
    await show(FULL_VIEW, { arrive: true });
    expect(arriving()).toEqual([]);
  });
});

test.each([false, true])('dark: %s, everything has the colours of the theme', async (dark) => {
  mockDark = dark;
  const { ink, muted, brandInk } = dark ? designPalettes.dark : designPalettes.light;
  await show(FULL_VIEW, { photo: null });
  const colors = new Set(byType('Text').map((node) => flat(node).color));
  expect([...colors].filter((color) => ![ink, muted, brandInk].includes(color))).toEqual([]);
});

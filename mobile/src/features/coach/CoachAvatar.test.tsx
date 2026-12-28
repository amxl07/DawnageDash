import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { NutritionView } from '@/features/nutrition/v2/NutritionView';
import { FromCoach } from '@/features/running/v2/parts';
import { homeFixture } from '@/features/home/v2/homeFixture';
import { HomeView } from '@/features/home/v2/HomeView';
import { ExerciseSheet } from '@/features/training/v2/ExerciseSheet';
import { PlanView } from '@/features/training/v2/PlanView';
import { TrainingDayView } from '@/features/training/v2/TrainingDayView';
import type { ReactElement } from 'react';
import { CoachAvatar } from './CoachAvatar';
import { CoachLine } from './CoachLine';
import { COACH_NAME, FULL_VIEW, media, viewOf } from './coachFixture';
import { CoachContext, type ShownCoach } from './coachContext';

jest.mock('expo-image', () => ({ Image: 'ExpoImage' }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('@/lib/offline-state', () => ({ useAppOffline: () => false }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@gorhom/bottom-sheet', () => {
  const React = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const Modal = React.forwardRef(({ children, handleComponent: Handle }: Record<string, any>, ref: any) => {
    React.useImperativeHandle(ref, () => ({ present: jest.fn(), dismiss: jest.fn() }));
    return React.createElement(View, null, Handle ? React.createElement(Handle, {}) : null, children);
  });
  Modal.displayName = 'MockModal';
  return { BottomSheetModal: Modal, BottomSheetBackdrop: View, BottomSheetScrollView: View, useBottomSheetTimingConfigs: (config: unknown) => config };
});

const SMALL = { url: 'https://fixture.example/small?token=1', cacheKey: media('small') };
const opened = jest.fn();
const known = (over: Partial<ShownCoach> = {}): ShownCoach => ({ view: FULL_VIEW, small: SMALL, open: opened, ...over });
const nameOnly = (name = COACH_NAME): ShownCoach => ({ view: viewOf(null, [], name), small: null, open: null });
const nobody: ShownCoach = { view: null, small: null, open: null };
const show = (what: ReactElement, coach: ShownCoach) => render(<CoachContext value={coach}>{what}</CoachContext>);
const image = () => screen.container.queryAll((node) => node.type === 'ExpoImage')[0];
const seen = () => (StyleSheet.flatten(image().props.style as never) as { opacity?: number }).opacity;
const openButton = () => screen.queryAllByRole('button', { name: /^Open Riya Menon’s profile$/ });
const box = (node: { props: Record<string, any> }) => { const style = typeof node.props.style === 'function' ? node.props.style({ pressed: false }) : node.props.style; return StyleSheet.flatten(style) as { minHeight?: number; height?: number; width?: number }; };

beforeEach(() => opened.mockClear());

test('the letter is there until the photo is, and the photo then stands over it', async () => {
  await show(<CoachAvatar size="small" />, known());
  expect(screen.getByText('R', { includeHiddenElements: true })).toBeTruthy();
  expect(image().props.source).toEqual({ uri: SMALL.url, cacheKey: SMALL.cacheKey });
  expect(image().props.cachePolicy).toBe('memory');
  expect(seen()).toBe(0);
  await act(async () => image().props.onLoad());
  expect(seen()).toBe(1);
});

test('a photo that can’t be loaded leaves the letter', async () => {
  await show(<CoachAvatar size="large" />, known());
  await act(async () => image().props.onError());
  expect(image()).toBeUndefined();
  expect(screen.getByText('R', { includeHiddenElements: true })).toBeTruthy();
});

test('a renewed address of the same photo doesn’t bring the letter back', async () => {
  const { rerender } = await show(<CoachAvatar size="small" />, known());
  await act(async () => image().props.onLoad());
  await rerender(<CoachContext value={known({ small: { ...SMALL, url: 'https://fixture.example/small?token=2' } })}><CoachAvatar size="small" /></CoachContext>);
  expect(image().props.source.uri).toContain('token=2');
  expect(seen()).toBe(1);
  // Another photo is another matter.
  await rerender(<CoachContext value={known({ small: { url: 'https://fixture.example/other', cacheKey: media('small', 2) } })}><CoachAvatar size="small" /></CoachContext>);
  expect(seen()).toBe(0);
});

test('it is a button of 44 px only where it opens something', async () => {
  const { rerender } = await show(<CoachAvatar size="small" opens />, known());
  const [button] = openButton();
  expect([box(button).width, box(button).height]).toEqual([44, 44]);
  await fireEvent.press(button);
  expect(opened).toHaveBeenCalledTimes(1);
  await rerender(<CoachContext value={known()}><CoachAvatar size="small" /></CoachContext>);
  expect(screen.queryByRole('button')).toBeNull();
  await rerender(<CoachContext value={nameOnly()}><CoachAvatar size="small" opens /></CoachContext>);
  expect(screen.queryByRole('button')).toBeNull();
});

test('the line on Home: not there without a coach', async () => {
  await show(<CoachLine />, nobody);
  expect(screen.toJSON()).toBeNull();
});

test('the line on Home: a name without a profile is text, and no button', async () => {
  await show(<CoachLine />, nameOnly());
  expect(screen.getByText(/^Your coach\s+Riya Menon$/)).toBeTruthy();
  expect(screen.queryByRole('button')).toBeNull();
  expect(screen.queryByTestId('coach-line-arrow', { includeHiddenElements: true })).toBeNull();
});

test('the line on Home: with a profile it is one button, at least 44 px high, that says what is on it', async () => {
  await show(<CoachLine />, known());
  const buttons = screen.getAllByRole('button');
  expect(buttons).toHaveLength(1);
  expect(buttons[0].props.accessibilityLabel).toBe('Your coach Riya Menon. Open their profile');
  expect(box(buttons[0]).minHeight).toBeGreaterThanOrEqual(44);
  expect(screen.getByTestId('coach-line-arrow', { includeHiddenElements: true })).toBeTruthy();
  await fireEvent.press(buttons[0]);
  expect(opened).toHaveBeenCalledTimes(1);
});

test('the line stands under the day, on Home only once the coach is known', async () => {
  await show(<HomeView {...homeFixture} coach={null} />, known());
  const texts = screen.getAllByText(/./).map((node) => node.props.children).filter((text): text is string => typeof text === 'string');
  expect(texts.indexOf('Day 12')).toBeLessThan(texts.indexOf(COACH_NAME));
  expect(texts.indexOf(COACH_NAME)).toBeLessThan(texts.indexOf("You're 3 of 4 sessions into this week"));
  await show(<HomeView {...homeFixture} coach={null} />, nobody);
  expect(screen.queryByText(/Your coach/)).toBeNull();
});

const day = { title: 'Day 1', notes: 'Brace.', exercises: [], state: 'next' as const };
const places: [string, ReactElement][] = [
  ['the plan update on Home', <HomeView key="1" {...homeFixture} />],
  ['the notes of the meal plan', <NutritionView key="2" kicker="FRIDAY’S PLAN" state={{ kind: 'empty' }} refreshError={null} supplements={{ kind: 'none' }} coachNote="Keep meals simple." />],
  ['the notes of the plan', <PlanView key="3" state={{ kind: 'ready' }} refreshErrors={[]} changedNote={null} templateNote={false} resume={null} days={[]} notes={{ training: 'Controlled reps.', cardio: null, steps: null }} />],
  ['the note of a day', <TrainingDayView key="4" day={day} coachName={COACH_NAME} onBack={jest.fn()} onShowExercise={jest.fn()} />],
  ['a note on a run', <FromCoach key="5" kicker="Coach note" body="Easy." />],
];
test.each(places)('beside %s: the photo, which opens the profile', async (_place, what) => {
  await show(what, known());
  expect(image().props.source.uri).toBe(SMALL.url);
  const [button] = openButton();
  await fireEvent.press(button);
  expect(opened).toHaveBeenCalledTimes(1);
});

test.each(places)('beside %s: the letter as before, without a profile', async (_place, what) => {
  await show(what, nameOnly());
  expect(screen.getAllByText('R', { includeHiddenElements: true }).length).toBeGreaterThan(0);
  expect(openButton()).toHaveLength(0);
});

test('inside a sheet: the photo beside the notes, and no sheet over the sheet', async () => {
  await show(<ExerciseSheet exercise={{ name: 'Back squat', sets: 4, reps: '8', warmupSets: 1, notes: 'Brace.', substitutions: [] }} coachName={COACH_NAME} onClose={jest.fn()} />, known());
  expect(image().props.source.uri).toBe(SMALL.url);
  expect(openButton()).toHaveLength(0);
});

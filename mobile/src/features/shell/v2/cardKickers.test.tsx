import { StyleSheet } from 'react-native';
import { act, create, type ReactTestInstance } from 'react-test-renderer';

import { designPalettes } from '@/theme/colors';
import { GALLERY_SCREENS } from './galleryFixtures';

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
jest.mock('@gorhom/bottom-sheet', () => {
  const { View } = jest.requireActual('react-native');
  const React = jest.requireActual('react');
  const Modal = React.forwardRef(({ children }: { children: unknown }, ref: unknown) => { React.useImperativeHandle(ref, () => ({ present: () => undefined, dismiss: () => undefined })); return React.createElement(View, null, children); });
  Modal.displayName = 'MockModal';
  return { BottomSheetModal: Modal, BottomSheetBackdrop: View, BottomSheetScrollView: View, useBottomSheetTimingConfigs: (config: unknown) => config };
});

const { brandInk, muted } = designPalettes.light;

/** The colour of the host Text whose whole content is `label` on the named gallery screen. */
function labelColor(screen: string, label: string | RegExp): unknown {
  const entry = GALLERY_SCREENS.find((item) => item.name === screen);
  if (!entry) throw new Error(`No gallery screen ${screen}`);
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<>{entry.render()}</>); });
  const text = (node: ReactTestInstance) => ([] as unknown[]).concat(node.props.children).join('');
  const match = tree.root.findAll((node) => String(node.type) === 'Text' && (typeof label === 'string' ? text(node) === label : label.test(text(node))));
  if (!match.length) throw new Error(`"${String(label)}" not found on ${screen}`);
  return (StyleSheet.flatten(match[0].props.style) as { color?: unknown }).color;
}

// Prototype: in-card and flow kickers use --brand-ink (.eyebrow, .resume-card small, .sheet-note small, …).
// The sheet header's kicker is covered in src/design/Sheet.test.tsx (this mock doesn't render the handle).
it.each([
  ['home', 'Next session'],
  ['checkin-hub-start', 'Friday, 14 June'],
  ['checkin-resume', 'Daily check-in'],
  ['training-day-detail', 'RIYA’S NOTE'],
  ['training-exercise-sheet', 'RIYA’S NOTES'],
  ['training-workout-summary', /^COMPLETED · /],
  ['logger-review', 'Before you finish'],
  ['logger-summary', 'Session complete'],
  ['logger-saved-offline', 'Day 3 — Lower'],
  ['weekly-step', 'Weekly feedback'],
  ['weekly-sent', 'Weekly feedback'],
  ['weekly-sent', '30 Nov–6 Dec 2026'],
  ['assessment-section', 'Coaching assessment'],
  ['auth-verify', 'What happens next'],
] as const)('%s: card label "%s" is coral', (screen, label) => {
  expect(labelColor(screen, label)).toBe(brandInk);
});

// Prototype: page-heading kickers, group labels and chart labels stay --muted.
it.each([
  ['assessment', 'Your progress'],
  ['training-history', 'This week'],
  ['measurements', 'Morning weight'],
] as const)('%s: label "%s" stays grey', (screen, label) => {
  expect(labelColor(screen, label)).toBe(muted);
});

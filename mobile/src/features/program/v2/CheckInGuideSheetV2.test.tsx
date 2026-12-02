import { fireEvent, render, screen } from '@testing-library/react-native';

import { CheckInGuideSheetV2 } from './CheckInGuideSheetV2';

jest.mock('expo-router/react-navigation', () => ({ useScrollToTop: () => {} }));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('@/lib/offline-state', () => ({ useAppOffline: () => false, useInlineOfflineNotice: () => false }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
jest.mock('@gorhom/bottom-sheet', () => {
  const React = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const Modal = React.forwardRef(function MockModal({ children }: any, ref: any) {
    const [open, setOpen] = React.useState(false);
    React.useImperativeHandle(ref, () => ({ present: () => setOpen(true), dismiss: () => setOpen(false) }));
    return open ? React.createElement(View, null, children) : null;
  });
  return { BottomSheetModal: Modal, BottomSheetBackdrop: View, BottomSheetScrollView: View, useBottomSheetTimingConfigs: (config: unknown) => config };
});

test('the practice choice stays in the sheet, and Got it closes it', async () => {
  const onClose = jest.fn();
  await render(<CheckInGuideSheetV2 visible onClose={onClose} />);
  expect(screen.getByText('Practice — nothing is saved')).toBeTruthy();
  const steady = screen.getByRole('radio', { name: /^Steady/ });
  await fireEvent.press(steady);
  expect(screen.getByRole('radio', { name: /^Steady/ }).props.accessibilityState).toMatchObject({ selected: true });
  await fireEvent.press(screen.getByTestId('guide-done'));
  expect(onClose).toHaveBeenCalled();
});

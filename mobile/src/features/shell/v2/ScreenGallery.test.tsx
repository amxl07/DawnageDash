import { act, create } from 'react-test-renderer';

import { GALLERY_SCREENS } from './galleryFixtures';
import { ScreenGallery } from './ScreenGallery';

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

it('every gallery screen renders', () => {
  expect(GALLERY_SCREENS.length).toBeGreaterThan(0);
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<ScreenGallery />); });
  for (const screen of GALLERY_SCREENS) {
    const chip = tree.root.findAll((node) => node.props.accessibilityLabel === screen.name && typeof node.props.onPress === 'function')[0];
    expect([screen.name, Boolean(chip)]).toEqual([screen.name, true]);
    act(() => chip.props.onPress());
    expect([screen.name, tree.root.findAll((node) => node.props.testID === `gallery-${screen.name}`).length > 0]).toEqual([screen.name, true]);
  }
});

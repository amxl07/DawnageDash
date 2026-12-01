import { act, create } from 'react-test-renderer';

import { DesignGallery } from './DesignGallery';
import { ICON_NAMES, Icon, PillButton } from './index';

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined },
}));
const mockSetPreference = jest.fn();
jest.mock('@/theme', () => ({
  ...jest.requireActual('@/theme'),
  useTheme: () => ({ isDark: false }),
  useThemePreference: () => ({ preference: 'light', setPreference: mockSetPreference }),
  useMotion: () => ({ reduced: false, enabled: true }),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));

it('DesignGallery renders all icons and switches theme for side-by-side checks', () => {
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<DesignGallery />); });
  const names = tree.root.findAllByType(Icon).map((icon) => icon.props.name);
  for (const name of ICON_NAMES) expect(names).toContain(name);
  const toggle = tree.root.findAllByType(PillButton).find((b) => b.props.label === 'Switch to dark');
  act(() => toggle!.props.onPress());
  expect(mockSetPreference).toHaveBeenCalledWith('dark');
});

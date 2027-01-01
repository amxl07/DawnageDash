import { Alert, Pressable, Text as NativeText, View } from 'react-native';

import { act, create } from 'react-test-renderer';

import MoreScreen from '../../../../app/(app)/(tabs)/more';

const MockNativeText = NativeText;
const MockPressable = Pressable;
const MockView = View;
const mockPush = jest.fn();

let mockDesign = 'v1';
jest.mock('@/design/variant', () => ({ useDesign: () => mockDesign }));
jest.mock('@/features/you/v2/YouScreenV2', () => ({ YouScreenV2: () => { const { Text } = jest.requireActual('react-native'); return <Text testID="you-v2">v2</Text>; } }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('expo-image', () => ({ Image: 'ExpoImage' }));
jest.mock('@/components/icons/lucide', () => ({
  Camera: () => null,
  FileText: () => null,
  LogOut: () => null,
  MessageSquareText: () => null,
  Ruler: () => null,
  Settings: () => null,
  Trash2: () => null,
  User: () => null,
  UserRound: () => null,
}));
jest.mock('@/components/ui', () => ({
  Card: ({ children, ...props }: React.ComponentProps<typeof MockView>) => (
    <MockView {...props}>{children}</MockView>
  ),
  ListRow: ({ title, onPress }: { title: string; onPress: () => void }) => (
    <MockPressable
      testID={`row-${title}`}
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
    >
      <MockNativeText>{title}</MockNativeText>
    </MockPressable>
  ),
  Screen: ({ children, ...props }: React.ComponentProps<typeof MockView>) => (
    <MockView {...props}>{children}</MockView>
  ),
  Text: ({ children, ...props }: React.ComponentProps<typeof MockNativeText>) => (
    <MockNativeText {...props}>{children}</MockNativeText>
  ),
}));
jest.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ signOut: jest.fn() }),
}));
jest.mock('@/features/account/deleteAccount', () => ({ deleteAccount: jest.fn() }));
jest.mock('@/lib/env', () => ({ privacyPolicyUrl: 'https://example.invalid/privacy' }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }));
jest.mock('@/hooks/useCoach', () => ({
  useCoach: () => ({ data: { kind: 'unassigned' } }),
  coachInitials: () => '—',
}));
jest.mock('@/theme', () => ({
  HIT_SLOP_MIN: 44,
  iconSize: { md: 20, lg: 24 },
  radius: { pill: 999 },
  spacing: { sm: 8, base: 16, lg: 24 },
  useTheme: () => ({
    colors: {
      borderStrong: '#bbb',
      elevated: '#eee',
      mutedForeground: '#666',
      primary: '#00f',
    },
  }),
}));

function renderScreen() {
  let renderer!: ReturnType<typeof create>;
  act(() => {
    renderer = create(<MoreScreen />);
  });
  return renderer;
}

describe('MoreScreen', () => {
  beforeEach(() => {
    mockPush.mockClear();
  });

  it('orders coaching, progress, and account around user goals', () => {
    const renderer = renderScreen();
    const visibleOrder = renderer.root
      .findAll(
        (node: { type?: unknown; props: { testID?: string } }) =>
          node.type === MockNativeText,
      )
      .map((node: { props: { children?: React.ReactNode } }) => node.props.children);

    expect(visibleOrder).toEqual([
      'You',
      'Coach status',
      'No coach assigned yet',
      'Coaching',
      'Weekly check-in',
      'Progress',
      'Measurements',
      'Progress photos',
      'Account',
      'Profile',
      'Settings',
      'Privacy policy',
      'Sign out',
      'Delete account',
    ]);
    expect(
      renderer.root.findByProps({ accessibilityLabel: 'Coach status: No coach assigned yet' }),
    ).toBeTruthy();
  });

  it('keeps the root screen as the only safe-area owner', () => {
    const renderer = renderScreen();
    const screen = renderer.root.find(
      (node: { props: { archetype?: string } }) => node.props.archetype === 'root',
    );

    expect(screen.props.includeTopSafeArea).not.toBe(false);
  });

  it('routes every goal row to its supported destination', () => {
    const renderer = renderScreen();
    const routes = [
      ['Weekly check-in', '/(app)/weekly-feedback'],
      ['Measurements', '/(app)/measurements'],
      ['Progress photos', '/(app)/media'],
      ['Profile', '/(app)/profile'],
      ['Settings', '/(app)/settings'],
    ] as const;

    routes.forEach(([label]) => {
      act(() => renderer.root.findByProps({ testID: `row-${label}` }).props.onPress());
    });

    expect(mockPush.mock.calls).toEqual(routes.map(([, destination]) => [destination]));
  });

  it('names everything that goes with the account, with runs, meals and meal photos', () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const renderer = renderScreen();
    act(() => renderer.root.findAll((node) => node.props.accessibilityLabel === 'Delete account' && typeof node.props.onPress === 'function')[0].props.onPress());
    expect(alert.mock.calls.at(-1)?.[1]).toContain('This permanently deletes your profile, check-ins, measurements, workouts, runs, meals, progress photos and meal photos.');
    alert.mockRestore();
  });
});

it('renders the v2 screen when the you design is v2', () => {
  mockDesign = 'v2';
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<MoreScreen />); });
  expect(tree.root.findAll((node) => node.props.testID === 'you-v2').length).toBeGreaterThan(0);
  mockDesign = 'v1';
});

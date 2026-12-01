import { act, create } from 'react-test-renderer';
import TabsLayout from '../../../../app/(app)/(tabs)/_layout';

jest.mock('expo-router/unstable-native-tabs', () => {
  const { View, Text } = jest.requireActual('react-native');
  const NativeTabs = ({ children, ...props }: any) => <View testID="native-tabs" {...props}>{children}</View>;
  NativeTabs.Trigger = Object.assign(({ children, name, ...props }: any) => <View testID={`route-${name}`} routeName={name} {...props}>{children}</View>, { Label: Text, Icon: () => null });
  return { NativeTabs };
});
jest.mock('@/components/navigation/useCheckInTabStatus', () => ({ useCheckInTabStatus: () => ({ needsCheckIn: false, label: 'Check in for today' }) }));
jest.mock('@/hooks/useReducedTransparency', () => ({ useReducedTransparency: () => true }));
let mockShell = 'v1';
jest.mock('@/design/variant', () => ({ useDesign: () => mockShell }));
jest.mock('@/features/shell/v2/DesignTabs', () => {
  const { View } = jest.requireActual('react-native');
  return { DesignTabs: () => <View testID="design-tabs" /> };
});
beforeEach(() => { mockShell = 'v1'; });
jest.mock('@/theme', () => ({ useTheme: () => ({ colors: { primary: 'coral', mutedForeground: 'muted', card: 'solid' } }) }));

it('offers exactly five native destinations, with no hidden redirect or active editor', () => {
  let renderer!: ReturnType<typeof create>;
  act(() => { renderer = create(<TabsLayout />); });
  const routes = renderer.root.findAll((node) => typeof node.type === 'string' && node.props.routeName);
  expect(routes.map((node) => node.props.routeName)).toEqual(['index', 'check-in', 'plans', 'nutrition', 'more']);
  expect(routes.map((node) => node.props.accessibilityLabel)).toEqual(['Home, your dashboard', 'Check in for today', 'Training plan and workout history', 'Nutrition plan and coach notes', 'You, profile and settings']);
  expect(renderer.root.findByProps({ testID: 'native-tabs' }).props.backgroundColor).toBe('solid');
});

it('renders the v2 floating-tab shell when the shell design is v2', () => {
  mockShell = 'v2';
  let renderer!: ReturnType<typeof create>;
  act(() => { renderer = create(<TabsLayout />); });
  expect(renderer.root.findAll((node) => node.props.testID === 'design-tabs').length).toBeGreaterThan(0);
  expect(renderer.root.findAll((node) => node.props.testID === 'native-tabs')).toHaveLength(0);
});

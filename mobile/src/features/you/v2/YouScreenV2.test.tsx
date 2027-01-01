import { Alert } from 'react-native';
import { act, create } from 'react-test-renderer';

import { YouScreenV2 } from './YouScreenV2';

const mockSignOut = jest.fn(async () => undefined);
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined } }));
jest.mock('@/theme', () => ({ ...jest.requireActual('@/theme'), useTheme: () => ({ isDark: false }), useMotion: () => ({ reduced: true, enabled: false }) }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('expo-router/react-navigation', () => ({ useScrollToTop: () => undefined }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn() }));
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { version: '1.0.0' } } }));
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ signOut: mockSignOut }) }));
jest.mock('@/hooks/usePlans', () => ({ useUserProfile: () => ({ data: { full_name: 'Asha Rao', package_start_date: '2026-11-20' } }) }));
jest.mock('@/hooks/useCoach', () => ({ useCoach: () => ({ data: { kind: 'assigned', coach: { full_name: 'Riya' } } }) }));
jest.mock('@/features/account/exportMyData', () => ({ useExportMyData: () => ({ exporting: false, exportData: jest.fn() }) }));
jest.mock('@/features/account/deleteAccount', () => ({ deleteAccount: jest.fn() }));
jest.mock('@/lib/env', () => ({ privacyPolicyUrl: 'https://example.com/privacy' }));

const press = (tree: ReturnType<typeof create>, label: string) => act(() => tree.root.findAll((node) => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function')[0].props.onPress());

it('v2 sign out asks first', () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<YouScreenV2 />); });
  press(tree, 'Sign out');
  expect(alert).toHaveBeenCalledWith('Sign out?', 'Your unsent drafts stay on this phone for this account.', expect.any(Array));
  expect(mockSignOut).not.toHaveBeenCalled();
});

it('v2 delete confirmation mentions export', () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<YouScreenV2 />); });
  press(tree, 'Delete account');
  expect(alert.mock.calls.at(-1)?.[0]).toBe('Delete your account?');
  expect(alert.mock.calls.at(-1)?.[1]).toContain('Export my data first if you want a copy.');
});

it('v2 delete confirmation names everything that goes, with runs, meals and meal photos', () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<YouScreenV2 />); });
  press(tree, 'Delete account');
  expect(alert.mock.calls.at(-1)?.[1]).toContain('This permanently deletes your profile, check-ins, measurements, workouts, runs, meals, progress photos and meal photos.');
});

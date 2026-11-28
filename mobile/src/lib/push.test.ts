import { registerPushToken, unregisterPushToken } from './push';

const mockRpc = jest.fn(async (_name: string, _args: Record<string, unknown>) => ({ error: null }));
let mockPermission = true;
jest.mock('./supabase', () => ({ supabase: { rpc: (name: string, args: Record<string, unknown>) => mockRpc(name, args) } }));
jest.mock('./reminders', () => ({ hasPermission: async () => mockPermission }));
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { extra: { eas: { projectId: 'project-1' } } } } }));
jest.mock('expo-notifications', () => ({ getExpoPushTokenAsync: jest.fn(async () => ({ data: 'ExponentPushToken[abc]' })) }));

beforeEach(() => { mockRpc.mockClear(); mockPermission = true; });

it('never registers (or prompts) without notification permission', async () => {
  mockPermission = false;
  await registerPushToken();
  expect(mockRpc).not.toHaveBeenCalled();
});

it('registers the device token, then removes exactly that token on sign-out', async () => {
  await registerPushToken();
  expect(mockRpc).toHaveBeenCalledWith('register_push_token', expect.objectContaining({ p_token: 'ExponentPushToken[abc]' }));
  await unregisterPushToken();
  expect(mockRpc).toHaveBeenLastCalledWith('unregister_push_token', { p_token: 'ExponentPushToken[abc]' });
  mockRpc.mockClear();
  await unregisterPushToken(); // nothing registered any more
  expect(mockRpc).not.toHaveBeenCalled();
});

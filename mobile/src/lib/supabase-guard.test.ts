import { guardedFetch, setSignedInHint } from './supabase';

jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined } }));
jest.mock('./env', () => ({ isConfigured: true, supabaseUrl: 'https://abcdefghij.supabase.co', supabaseAnonKey: 'anon-key' }));
jest.mock('./app-version', () => ({ clientInfo: 'test' }));

const base = jest.fn(async () => new Response('[]'));
const call = (path: string, bearer: string) => guardedFetch(base, 'anon-key')(`https://abcdefghij.supabase.co${path}`, { headers: new Headers({ Authorization: `Bearer ${bearer}`, apikey: 'anon-key' }) });

beforeEach(() => { base.mockClear(); setSignedInHint(false); });

it('while signed in, a data request carrying only the anonymous key fails like a network error instead of reaching the server', async () => {
  setSignedInHint(true);
  await expect(call('/rest/v1/users?select=*', 'anon-key')).rejects.toThrow('Network request failed');
  await expect(call('/storage/v1/object/sign/progress_photos', 'anon-key')).rejects.toThrow('Network request failed');
  expect(base).not.toHaveBeenCalled();
});

it('lets signed-in requests, auth requests and signed-out requests through', async () => {
  setSignedInHint(true);
  await call('/rest/v1/users?select=*', 'user-jwt');
  await call('/auth/v1/token?grant_type=refresh_token', 'anon-key');
  setSignedInHint(false);
  await call('/rest/v1/app_release_policy?select=*', 'anon-key');
  expect(base).toHaveBeenCalledTimes(3);
});

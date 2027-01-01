import { createClient } from '@supabase/supabase-js';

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

// supabase-js itself sends these, because what it does with the public key differs for each kind of key: to a server
// function it sends the newer kind only as `apikey`, with no Authorization at all.
describe.each([['older', 'anon-key'], ['newer', 'sb_publishable_fictional-0123456789_abcdefgh']])('with the %s kind of public key', (_, key) => {
  const client = () => createClient('https://abcdefghij.supabase.co', key, {
    auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: guardedFetch(base, key) },
  });

  it('while signed in without a token, nothing reaches the server: no data, no photos, no account deletion', async () => {
    setSignedInHint(true);
    expect((await client().from('users').select('*').retry(false)).error?.message).toContain('Network request failed');
    expect((await client().storage.from('progress_photos').createSignedUrl('a/b.jpg', 60)).error).toBeTruthy();
    expect((await client().functions.invoke('delete-account', { method: 'POST' })).error).toBeTruthy();
    expect(base).not.toHaveBeenCalled();
  });

  it('signed out, a request goes out with the key as it is', async () => {
    await client().from('app_release_policy').select('*');
    expect(base).toHaveBeenCalledTimes(1);
    const [, init] = base.mock.calls[0] as unknown as [string, RequestInit];
    expect(new Headers(init.headers).get('apikey')).toBe(key);
  });
});

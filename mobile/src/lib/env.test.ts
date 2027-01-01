/** Made up, in the two forms the provider gives out: the older token with three parts, and the newer publishable key. */
const KEYS = { older: 'eyJmaWN0aW9uYWw.eyJmaWN0aW9uYWw.ZmljdGlvbmFs', newer: 'sb_publishable_fictional-0123456789_abcdefgh' };
const KEY_NAME = 'EXPO_PUBLIC_SUPABASE_ANON_KEY';
const original = { ...process.env };

function envWith(key: string | undefined): typeof import('./env') {
  process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://abcdefghij.supabase.co';
  // By a name in a constant: Babel makes `delete process.env.EXPO_PUBLIC_…` delete from a copy, and GitHub has a key set.
  if (key === undefined) delete process.env[KEY_NAME];
  else process.env[KEY_NAME] = key;
  let env!: typeof import('./env');
  jest.isolateModules(() => { env = jest.requireActual<typeof import('./env')>('./env'); });
  return env;
}

afterEach(() => { process.env = { ...original }; });

it.each(Object.entries(KEYS))('the configuration is complete with the %s kind of public key, which is passed on as it is', (_, key) => {
  expect(envWith(key)).toMatchObject({ isConfigured: true, missingEnvVars: [], supabaseAnonKey: key });
});

it.each([undefined, ''])('names the missing key when it is %p', (key) => {
  expect(envWith(key)).toMatchObject({ isConfigured: false, missingEnvVars: [KEY_NAME] });
});

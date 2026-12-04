import type { ConfigContext } from 'expo/config';
import appConfig from '../../app.config';

const original = { ...process.env };
const context: ConfigContext = { projectRoot: '/test', staticConfigPath: '/test/app.json', packageJsonPath: '/test/package.json', config: { name: 'Dawnage', slug: 'dawnage', ios: { supportsTablet: false }, extra: { existing: true } } };
afterEach(() => { process.env = { ...original }; });
beforeEach(() => {
  for (const key of ['EAS_BUILD', 'APP_VARIANT', 'SENTRY_ORG', 'SENTRY_PROJECT', 'SIDELOAD', 'SIDELOAD_BUILD_NUMBER', 'SIDELOAD_ALLOW_UNCONFIGURED']) delete process.env[key];
});

it('keeps the production identity and existing platform settings by default', () => {
  const config = appConfig(context);
  expect(config.ios).toMatchObject({ bundleIdentifier: 'com.dawnage.app', supportsTablet: false });
  expect(config.extra).toMatchObject({ existing: true, appVariant: 'production' });
});
it.each([['development', '.dev', 'dawnage-dev'], ['preview', '.preview', 'dawnage-preview']])('isolates %s installs and recovery links', (variant, suffix, scheme) => {
  process.env.APP_VARIANT = variant;
  const config = appConfig(context);
  expect(config.ios?.bundleIdentifier).toBe(`com.dawnage.app${suffix}`);
  expect(config.android?.package).toBe(`com.dawnage.app${suffix}`);
  expect(config.scheme).toBe(scheme);
});
it('rejects misspelled environments instead of silently using production', () => {
  process.env.APP_VARIANT = 'preveiw';
  expect(() => appConfig(context)).toThrow('APP_VARIANT');
});
it('rejects unconfigured or fictional production cloud builds without printing credentials', () => {
  process.env.EAS_BUILD = 'true';
  process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://preview.invalid';
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'fictional-key';
  expect(() => appConfig(context)).toThrow('Configure the production Supabase');
  process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://project.supabase.co';
  delete process.env.EXPO_PUBLIC_PRIVACY_URL;
  expect(() => appConfig(context)).toThrow('EXPO_PUBLIC_PRIVACY_URL');
  process.env.EXPO_PUBLIC_PRIVACY_URL = 'https://dashboard.example/privacy';
  expect(appConfig(context).name).toBe('Dawnage');
  delete process.env.EXPO_PUBLIC_PRIVACY_URL;
});
it('rejects a preview cloud build without its backend configuration', () => {
  process.env.APP_VARIANT = 'preview';
  process.env.EAS_BUILD = 'true';
  delete process.env.EXPO_PUBLIC_SUPABASE_URL;
  delete process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  expect(() => appConfig(context)).toThrow('Configure the preview Supabase');
});
it('requires a real HTTPS backend and public key for preview cloud builds', () => {
  process.env.APP_VARIANT = 'preview';
  process.env.EAS_BUILD = 'true';
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'fictional-public-key';
  for (const url of ['https://preview.invalid', 'http://localhost:54321', 'not-a-url']) {
    process.env.EXPO_PUBLIC_SUPABASE_URL = url;
    expect(() => appConfig(context)).toThrow('Configure the preview Supabase');
  }
  process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://project.supabase.co';
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = '   ';
  expect(() => appConfig(context)).toThrow('Configure the preview Supabase');
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'fictional-public-key';
  expect(appConfig(context).name).toBe('Dawnage Preview');
});
it('ships OTA updates keyed to the native fingerprint, only when the EAS project is known', () => {
  expect(appConfig(context)).toMatchObject({ runtimeVersion: { policy: 'fingerprint' } });
  expect(appConfig(context).updates).toBeUndefined();
  const linked = appConfig({ ...context, config: { ...context.config, extra: { eas: { projectId: 'p-1' } } } });
  expect(linked.updates?.url).toBe('https://u.expo.dev/p-1');
});
it('Android minimum is 10 so inset shadows render', () => {
  const plugins = appConfig(context).plugins ?? [];
  const buildProperties = plugins.find((p) => Array.isArray(p) && p[0] === 'expo-build-properties') as [string, { android?: { minSdkVersion?: number } }] | undefined;
  expect(buildProperties?.[1].android?.minSdkVersion).toBe(29);
});

it('uses the design canvas for the splash in v2 builds only', () => {
  const splash = ['expo-splash-screen', { backgroundColor: '#F2F2F7', image: 'light.png', dark: { backgroundColor: '#0B0B0C', image: 'dark.png' } }] as [string, unknown];
  const withSplash = { ...context, config: { ...context.config, plugins: [splash] } };
  const find = (config: ReturnType<typeof appConfig>) => config.plugins?.find((plugin) => Array.isArray(plugin) && plugin[0] === 'expo-splash-screen') as [string, any];
  delete process.env.EXPO_PUBLIC_DESIGN;
  expect(find(appConfig(withSplash))[1]).toMatchObject({ backgroundColor: '#F2F2F7', dark: { backgroundColor: '#0B0B0C' } });
  process.env.EXPO_PUBLIC_DESIGN = 'v2';
  expect(find(appConfig(withSplash))[1]).toMatchObject({ backgroundColor: '#e8e8e8', image: 'light.png', dark: { backgroundColor: '#151515', image: 'dark.png' } });
});

describe('sideload builds (SIDELOAD=1: CI .ipa for AltStore/SideStore, no paid Apple account)', () => {
  const linked = { ...context, config: { ...context.config, extra: { eas: { projectId: 'p-1' } } } };
  const sideload = (extra: Record<string, string> = {}) => {
    Object.assign(process.env, {
      APP_VARIANT: 'preview', SIDELOAD: '1', EXPO_PUBLIC_SUPABASE_URL: 'https://project.supabase.co', EXPO_PUBLIC_SUPABASE_ANON_KEY: 'fictional-public-key', ...extra,
    });
    return appConfig(linked);
  };
  const pluginNames = (config: ReturnType<typeof appConfig>) => (config.plugins ?? []).map((plugin) => (Array.isArray(plugin) ? plugin[0] : plugin));

  it('keeps the preview identity', () => {
    expect(sideload().ios?.bundleIdentifier).toBe('com.dawnage.app.preview');
  });
  it('rejects any variant but preview', () => {
    expect(() => sideload({ APP_VARIANT: 'production' })).toThrow('SIDELOAD');
  });
  it('turns OTA updates off: no EAS channel is set outside EAS Build', () => {
    expect(sideload().updates).toEqual({ enabled: false });
  });
  it('leaves out the widget extension: AltStore renames the app group it needs', () => {
    expect(pluginNames(sideload())).not.toContain('expo-widgets');
    delete process.env.SIDELOAD;
    expect(pluginNames(appConfig(linked))).toContain('expo-widgets');
  });
  it('takes the iOS build number from CI and rejects anything but a positive integer', () => {
    expect(sideload({ SIDELOAD_BUILD_NUMBER: '42' }).ios?.buildNumber).toBe('42');
    for (const value of ['0', '-1', '1.5', 'abc']) expect(() => sideload({ SIDELOAD_BUILD_NUMBER: value })).toThrow('SIDELOAD_BUILD_NUMBER');
  });
  it('requires the backend configuration like a cloud build, unless explicitly allowed for a pipeline check', () => {
    expect(() => sideload({ EXPO_PUBLIC_SUPABASE_URL: '' })).toThrow('Configure the preview Supabase');
    expect(sideload({ EXPO_PUBLIC_SUPABASE_URL: '', SIDELOAD_ALLOW_UNCONFIGURED: '1' }).name).toBe('Dawnage Preview');
  });
});

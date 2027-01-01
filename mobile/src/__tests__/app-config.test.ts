import { execFileSync } from 'node:child_process';
import path from 'node:path';
import type { ConfigContext } from 'expo/config';
import appConfig from '../../app.config';
import eas from '../../eas.json';
import { dependencies } from '../../package.json';

const original = { ...process.env };
const context: ConfigContext = { projectRoot: '/test', staticConfigPath: '/test/app.json', packageJsonPath: '/test/package.json', config: { name: 'Dawnage', slug: 'dawnage', ios: { supportsTablet: false }, extra: { existing: true } } };
afterEach(() => { process.env = { ...original }; });
beforeEach(() => {
  for (const key of ['EAS_BUILD', 'EAS_BUILD_PLATFORM', 'GOOGLE_SERVICES_JSON', 'APP_VARIANT', 'EXPO_PUBLIC_DESIGN', 'EXPO_PUBLIC_PRIVACY_URL', 'SENTRY_ORG', 'SENTRY_PROJECT', 'SIDELOAD', 'SIDELOAD_BUILD_NUMBER', 'SIDELOAD_ALLOW_UNCONFIGURED']) delete process.env[key];
});

type Profile = { extends?: string; env?: Record<string, string>; android?: { image?: string }; ios?: { image?: string } };
const profiles = eas.build as Record<string, Profile>;
const cloudBuild = (variant: string, design?: string) => {
  Object.assign(process.env, {
    EAS_BUILD: 'true', APP_VARIANT: variant, EXPO_PUBLIC_SUPABASE_URL: 'https://project.supabase.co',
    EXPO_PUBLIC_SUPABASE_ANON_KEY: 'fictional-public-key', EXPO_PUBLIC_PRIVACY_URL: 'https://dashboard.example/privacy',
  });
  if (design !== undefined) process.env.EXPO_PUBLIC_DESIGN = design;   // beforeEach has removed it
  return () => appConfig(context);
};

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
  process.env.EXPO_PUBLIC_DESIGN = 'v2';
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
  for (const key of ['fictional-public-key', 'sb_publishable_fictional-0123456789_abcdefgh']) {
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = key;
    expect(appConfig(context).name).toBe('Dawnage Preview');
  }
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

describe('the design of an installable build', () => {
  /** As EAS reads a profile: what it extends first, then its own values over that. */
  const environment = (name: string): Record<string, string> => ({
    ...(profiles[name].extends ? environment(profiles[name].extends) : {}), ...profiles[name].env,
  });
  const message = 'Set EXPO_PUBLIC_DESIGN=v2 for production builds: without it the app opens in the old design.';

  it.each(Object.keys(profiles).filter((name) => name !== 'development'))('the %s profile builds the current design', (name) => {
    expect(environment(name).EXPO_PUBLIC_DESIGN).toBe('v2');
  });
  it.each([undefined, '', 'v1', 'V2'])('a production cloud build with the design setting %p stops', (design) => {
    expect(cloudBuild('production', design)).toThrow(message);
  });
  it('a production cloud build with the current design goes on', () => {
    expect(cloudBuild('production', 'v2')().name).toBe('Dawnage');
  });
  it.each([undefined, 'v1', 'v2'])('a preview cloud build works with the design setting %p', (design) => {
    expect(cloudBuild('preview', design)().name).toBe('Dawnage Preview');
  });
  it.each([undefined, 'v1', 'v2'])('a sideload build works with the design setting %p', (design) => {
    cloudBuild('preview', design);
    delete process.env.EAS_BUILD;
    process.env.SIDELOAD = '1';
    expect(appConfig(context).name).toBe('Dawnage Preview');
  });
  it('a production config outside a cloud build, such as on a developer\'s computer, needs no design setting', () => {
    cloudBuild('production');
    delete process.env.EAS_BUILD;
    expect(appConfig(context).name).toBe('Dawnage');
  });
});

describe('alerts on Android (google-services.json, which EAS hands to a build as a file)', () => {
  const file = '/home/expo/workingdir/environment-secrets/google-services.json';
  const message = 'Set GOOGLE_SERVICES_JSON in the EAS production environment (a file variable with google-services.json) before building for Android: without it the app gets no alerts.';
  const build = (variant: string, platform: 'android' | 'ios', value?: string) => {
    const config = cloudBuild(variant, 'v2');
    process.env.EAS_BUILD_PLATFORM = platform;
    if (value !== undefined) process.env.GOOGLE_SERVICES_JSON = value;   // beforeEach has removed it
    return config;
  };

  it('a production cloud build for Android uses the file', () => {
    expect(build('production', 'android', file)().android).toMatchObject({ package: 'com.dawnage.app', googleServicesFile: file });
  });
  it.each([undefined, '', '  '])('a production cloud build for Android stops when the setting is %p', (value) => {
    expect(build('production', 'android', value)).toThrow(message);
  });
  it.each([['production', 'ios'], ['preview', 'android'], ['preview', 'ios'], ['development', 'android']] as const)('a %s cloud build for %s goes on without the file', (variant, platform) => {
    expect(build(variant, platform)().android).not.toHaveProperty('googleServicesFile');
  });
  it('a production config outside a cloud build goes on without the file, and uses it when it is set', () => {
    const config = build('production', 'android');
    delete process.env.EAS_BUILD;
    expect(config().android).not.toHaveProperty('googleServicesFile');
    process.env.GOOGLE_SERVICES_JSON = './google-services.json';
    expect(config().android?.googleServicesFile).toBe('./google-services.json');
  });
  // The repository is public. `git check-ignore` exits with 1, and so throws here, for a file that git would add.
  it.each(['google-services.json', 'mobile/google-services.json', 'mobile/google-services (1).json', 'mobile/.eas/.env/GOOGLE_SERVICES_JSON'])('git ignores %s', (name) => {
    const root = path.resolve(__dirname, '../../..');
    expect(execFileSync('git', ['check-ignore', name], { cwd: root, encoding: 'utf8' }).trim()).toBe(name);
  });
});

describe('the build image (Expo asks for one in each profile that is built from GitHub)', () => {
  const image = (name: string, platform: 'android' | 'ios'): string | undefined =>
    profiles[name][platform]?.image ?? (profiles[name].extends ? image(profiles[name].extends, platform) : undefined);
  const sdk = `sdk-${dependencies.expo.match(/\d+/)?.[0]}`;

  // Not "latest": for iPhone that image has moved on to an Xcode made for the next SDK.
  it.each(['preview', 'preview-simulator', 'production'])('the %s profile builds on the image of the installed Expo SDK', (name) => {
    expect([image(name, 'android'), image(name, 'ios')]).toEqual([sdk, sdk]);
  });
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

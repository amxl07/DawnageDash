import type { ConfigContext, ExpoConfig } from 'expo/config';

type Variant = 'development' | 'preview' | 'production';

export default function appConfig({ config }: ConfigContext): ExpoConfig {
  const candidate = process.env.APP_VARIANT ?? 'production';
  if (!['development', 'preview', 'production'].includes(candidate)) {
    throw new Error('APP_VARIANT must be development, preview or production.');
  }
  const variant = candidate as Variant;
  const suffix = variant === 'production' ? '' : variant === 'development' ? '.dev' : '.preview';
  // Sideload builds: a CI-built .ipa that AltStore/SideStore re-sign with a free Apple ID
  // (mobile/docs/ios-sideload.md). They keep the preview identity, separate from the store app.
  const sideload = process.env.SIDELOAD === '1';
  if (sideload && variant !== 'preview') throw new Error('SIDELOAD builds use APP_VARIANT=preview.');
  const sideloadBuild = process.env.SIDELOAD_BUILD_NUMBER;
  if (sideload && sideloadBuild !== undefined && !/^[1-9]\d*$/.test(sideloadBuild)) {
    throw new Error('SIDELOAD_BUILD_NUMBER must be a positive integer.');
  }
  // The path of Firebase's google-services.json. EAS keeps the file (a file variable) and sets its path while building;
  // it is never in this public repository.
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON?.trim();
  // Installable previews and production builds need a working backend configuration.
  // A sideload pipeline check may skip it explicitly; its .ipa is marked unconfigured and never released.
  const installable = process.env.EAS_BUILD === 'true' || (sideload && process.env.SIDELOAD_ALLOW_UNCONFIGURED !== '1');
  if (installable && variant !== 'development') {
    // This is Node build configuration, not Metro's virtual public-env module.
    const buildEnvironment = process.env;
    const url = buildEnvironment.EXPO_PUBLIC_SUPABASE_URL;
    const key = buildEnvironment.EXPO_PUBLIC_SUPABASE_ANON_KEY;
    let valid = false;
    try {
      const parsed = new URL(url ?? '');
      valid = parsed.protocol === 'https:' && !parsed.hostname.endsWith('.invalid') && parsed.hostname !== 'localhost';
    } catch { /* Build error below never prints configuration values. */ }
    if (!valid || !key?.trim()) throw new Error(`Configure the ${variant} Supabase URL and public anon key in EAS before building.`);
    // Both stores reject apps without an in-app privacy policy link.
    if (variant === 'production' && !/^https:\/\/\S+$/.test(buildEnvironment.EXPO_PUBLIC_PRIVACY_URL ?? '')) {
      throw new Error('Configure EXPO_PUBLIC_PRIVACY_URL (https) in the EAS production environment before building.');
    }
    // src/design/variant.ts falls back to the old design. eas.json sets this; the check is for a build started another way.
    if (variant === 'production' && buildEnvironment.EXPO_PUBLIC_DESIGN !== 'v2') {
      throw new Error('Set EXPO_PUBLIC_DESIGN=v2 for production builds: without it the app opens in the old design.');
    }
    // Android delivers alerts through Firebase, which needs this file in the app. Without it they fail silently.
    if (variant === 'production' && buildEnvironment.EAS_BUILD_PLATFORM === 'android' && !googleServicesFile) {
      throw new Error('Set GOOGLE_SERVICES_JSON in the EAS production environment (a file variable with google-services.json) before building for Android: without it the app gets no alerts.');
    }
  }

  // Phase 7 Ruling 6: v2 builds open on the design canvas, so there is no flash before the first screen.
  const nodeEnvironment = process.env; // read at config time, not inlined by Babel
  const designSplash = nodeEnvironment.EXPO_PUBLIC_DESIGN === 'v2';
  const plugins = (config.plugins ?? []).map((plugin) => designSplash && Array.isArray(plugin) && plugin[0] === 'expo-splash-screen'
    ? ['expo-splash-screen', { ...plugin[1], backgroundColor: '#e8e8e8', dark: { ...plugin[1]?.dark, backgroundColor: '#151515' } }] as [string, unknown]
    : plugin);
  plugins.push(
    ['@kingstinct/react-native-healthkit', {
      NSHealthShareUsageDescription: 'Dawnage reads your weight, steps, food intake and water for you to review. Chosen values enter your daily check-in and are shared with your coach when you submit.',
      NSHealthUpdateUsageDescription: false,
      background: false,
    }],
    'react-native-health-connect',
    // Inset (neumorphic) boxShadow renders from Android 10; below that the design's wells would be flat.
    ['expo-build-properties', { android: { minSdkVersion: 29 } }],
    './plugins/with-health-access',
  );
  // AltStore/SideStore rename the app group (group.….<TEAMID>), but expo-widgets reads the original
  // from Info.plist, so sideload builds leave the widget extension out (it would also use an App ID).
  if (!sideload) plugins.push(
    ['expo-widgets', {
      bundleIdentifier: `com.dawnage.app${suffix}.widgets`,
      groupIdentifier: `group.com.dawnage.app${suffix}`,
      enablePushNotifications: false,
      frequentUpdates: false,
      enableAndroid: false,
      widgets: [
        { name: 'DawnageCheckIn', displayName: 'Daily check-in', description: 'Open your Dawnage daily check-in.', ios: { supportedFamilies: ['systemSmall', 'accessoryCircular', 'accessoryRectangular', 'accessoryInline'] } },
        { name: 'DawnageTraining', displayName: 'Training', description: 'Open your Dawnage training plan and history.', ios: { supportedFamilies: ['systemSmall', 'accessoryCircular', 'accessoryRectangular', 'accessoryInline'] } },
      ],
    }],
  );
  if (process.env.SENTRY_ORG && process.env.SENTRY_PROJECT) {
    plugins.push(['@sentry/react-native/expo', { organization: process.env.SENTRY_ORG, project: process.env.SENTRY_PROJECT }]);
  }
  // The web app (mobile/vercel.json and the web smoke job set DAWNAGE_WEB=1): route code loads per screen
  // (SDK 57 opt-in), no /_sitemap page, a single-page export. Added only there, so native builds' config,
  // and with it their fingerprint (the OTA runtime version), stays exactly as before.
  const web = process.env.DAWNAGE_WEB === '1';
  if (web) {
    const router = plugins.findIndex((plugin) => plugin === 'expo-router' || (Array.isArray(plugin) && plugin[0] === 'expo-router'));
    plugins[router] = ['expo-router', { asyncRoutes: { web: 'production', default: false }, sitemap: false }];
  }
  // OTA updates: a build only takes updates made from the same native fingerprint (runtime version).
  const projectId = (config.extra?.eas as { projectId?: string } | undefined)?.projectId;
  return {
    ...config,
    runtimeVersion: { policy: 'fingerprint' },
    // Outside EAS Build no update channel is set, so sideload builds never check for OTA updates.
    ...(sideload ? { updates: { enabled: false } } : projectId ? { updates: { ...config.updates, url: `https://u.expo.dev/${projectId}` } } : {}),
    name: variant === 'production' ? 'Dawnage' : variant === 'development' ? 'Dawnage Dev' : 'Dawnage Preview',
    slug: config.slug ?? 'dawnage',
    scheme: variant === 'production' ? 'dawnage' : `dawnage-${variant === 'development' ? 'dev' : 'preview'}`,
    ios: { ...config.ios, bundleIdentifier: `com.dawnage.app${suffix}`, ...(sideload && sideloadBuild ? { buildNumber: sideloadBuild } : {}) },
    android: {
      ...config.android, package: `com.dawnage.app${suffix}`,
      ...(googleServicesFile ? { googleServicesFile } : {}),
      permissions: [...new Set([...(config.android?.permissions ?? []),
        'android.permission.health.READ_WEIGHT',
        'android.permission.health.READ_STEPS',
        'android.permission.health.READ_NUTRITION',
        'android.permission.health.READ_HYDRATION',
      ])],
    },
    extra: { ...config.extra, appVariant: variant },
    ...(web ? { web: { ...config.web, output: 'single' as const, name: 'Dawnage', shortName: 'Dawnage', lang: 'en', bundler: 'metro' as const } } : {}),
    plugins,
  };
}

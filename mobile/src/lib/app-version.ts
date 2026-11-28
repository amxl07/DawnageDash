import * as Application from 'expo-application';
import { Platform } from 'react-native';

/** Store build number (EAS autoIncrement keeps it rising per platform). 0 when unknown: dev, web, tests. */
export const appBuild = Number.parseInt(Application.nativeBuildVersion ?? '', 10) || 0;
export const appVersion = Application.nativeApplicationVersion ?? '0';
/** Sent as X-Client-Info on every Supabase request; edge logs record it, so old builds can be counted before retiring them. */
export const clientInfo = `dawnage-mobile/${appVersion}+${appBuild} ${Platform.OS}`;

export type ReleasePolicy = { min_build: number; store_url: string | null; message: string | null };

/** Builds below public.app_release_policy.min_build must update. Unknown builds (0) and an unreachable policy never block. */
export function updateRequired(policy: ReleasePolicy | null, build: number): policy is ReleasePolicy {
  return !!policy && build > 0 && build < policy.min_build;
}

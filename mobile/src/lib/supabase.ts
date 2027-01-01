import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, isAuthRetryableFetchError, type Session } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import { clientInfo } from './app-version';
// Imported for its side effect too: it reads the email link's type before createClient clears the URL.
import './auth-redirect';
import { isConfigured, supabaseAnonKey, supabaseUrl } from './env';

let signedIn = false;
/** Set by AuthContext: whether someone is signed in on this phone (even with a token still renewing). */
export function setSignedInHint(value: boolean): void {
  signedIn = value;
}

/**
 * While someone is signed in, a data request must carry their token. supabase-js falls back to the
 * anonymous key when the session can't renew yet (for a minute after an offline start); such a request
 * would come back empty or refused, so it fails here like a network error and is retried once signed in.
 * With a key of the newer kind (sb_publishable_…) a request to a server function then carries no token at all.
 */
export function guardedFetch(base: typeof fetch, anonKey: string): typeof fetch {
  return async (input, init) => {
    if (signedIn) {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const headers = new Headers(init?.headers ?? (typeof input === 'object' && 'headers' in input ? input.headers : undefined));
      const bearer = headers.get('Authorization');
      if (/\/(rest|storage|functions)\/v1\//.test(url) && (bearer === null || bearer === `Bearer ${anonKey}`)) {
        throw new TypeError('Network request failed');
      }
    }
    return base(input, init);
  };
}

export const supabase = createClient(
  // Placeholders keep createClient from throwing when env is missing; the UI
  // gates on isConfigured before any call is made.
  isConfigured ? supabaseUrl : 'http://localhost',
  isConfigured ? supabaseAnonKey : 'public-anon-key',
  {
    auth: {
      storage: AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      // Web: verify-email and reset-password links land here and supabase-js completes them from the URL
      // (see auth-redirect.ts). Native has no URL to parse; recovery links are handled by expo-linking.
      detectSessionInUrl: Platform.OS === 'web',
    },
    global: { headers: { 'X-Client-Info': clientInfo }, fetch: guardedFetch((...args) => fetch(...args), isConfigured ? supabaseAnonKey : 'public-anon-key') },
  },
);

/**
 * Port of the web app's clearCorruptAuthData(). A stale or malformed refresh
 * token wedges the client in a permanent error loop; dropping the persisted
 * session is the only recovery, and costs the user one sign-in.
 */
export async function clearCorruptAuthData(): Promise<void> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const authKeys = keys.filter((k) => k.startsWith('sb-') && k.includes('-auth-token'));
    if (authKeys.length) await AsyncStorage.multiRemove(authKeys);
  } catch {
    // Nothing more we can do; the next sign-in will overwrite regardless.
  }
}

export function isInvalidRefreshTokenError(error: unknown): boolean {
  const message = (error as { message?: string } | null)?.message?.toLowerCase() ?? '';
  return (
    message.includes('invalid refresh token') ||
    message.includes('refresh token not found') ||
    message.includes('already used')
  );
}

/** A session that could not renew because the network is unreachable, not because it was refused. */
export function isOfflineAuthError(error: unknown): boolean {
  return isAuthRetryableFetchError(error);
}

/**
 * The session Supabase keeps on the phone (its default storage key). An expired one can't renew without
 * signal, but its user is still signed in here: the gym-ready pack needs it for an offline cold start.
 * Auto-refresh renews it as soon as the connection returns, or signs out if the server refuses it.
 */
export async function readStoredSession(): Promise<Session | null> {
  if (!isConfigured) return null;
  try {
    const raw = await AsyncStorage.getItem(`sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`);
    const parsed = raw ? (JSON.parse(raw) as Partial<Session> | null) : null;
    return parsed?.access_token && parsed.refresh_token && parsed.user?.id ? (parsed as Session) : null;
  } catch {
    return null;
  }
}

/**
 * Supabase's RN guidance: auto-refresh should only run while the app is in the
 * foreground, otherwise it burns cycles and can race on resume.
 */
let appStateSubscription: { remove: () => void } | null = null;

export function startAuthAutoRefresh(): () => void {
  if (isConfigured) supabase.auth.startAutoRefresh();
  appStateSubscription?.remove();
  appStateSubscription = AppState.addEventListener('change', (state) => {
    if (!isConfigured) return;
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
  return () => {
    appStateSubscription?.remove();
    appStateSubscription = null;
    if (isConfigured) supabase.auth.stopAutoRefresh();
  };
}

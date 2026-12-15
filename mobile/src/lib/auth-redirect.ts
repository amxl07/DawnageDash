import { Platform } from 'react-native';

/**
 * Email links (verify email, reset password) open the web app with the outcome in the URL: tokens and a
 * `type` in the fragment, or `error`/`error_code`/`error_description` in the fragment or query. On web
 * supabase-js reads the tokens itself (detectSessionInUrl) and clears the fragment while it starts,
 * firing PASSWORD_RECOVERY before the app has subscribed. So the app reads the link's type here first,
 * at module load, before the client exists. Native apps never see these URLs this way: null there.
 */

export type AuthRedirect = { type: 'recovery' | 'signup' | 'other' | null; error: string | null };

const KNOWN_ERRORS: Record<string, string> = {
  otp_expired: 'That link has expired. Request a new one.',
  access_denied: 'That link is no longer valid. Request a new one.',
};

export function readAuthRedirect(href: string): AuthRedirect {
  let url: URL;
  try { url = new URL(href); } catch { return { type: null, error: null }; }
  const params = new URLSearchParams(url.hash.replace(/^#/, ''));
  url.searchParams.forEach((value, key) => { if (!params.has(key)) params.set(key, value); });
  const code = params.get('error_code') ?? params.get('error');
  // Supabase's own wording is shown only for codes it doesn't map; never more than a short sentence.
  const error = code ? KNOWN_ERRORS[code] ?? 'That link could not be used. Request a new one.' : null;
  const raw = params.get('type');
  const hasTokens = params.has('access_token') || params.has('code');
  const type = raw === 'recovery' ? 'recovery' : raw === 'signup' || raw === 'email' ? 'signup' : hasTokens ? 'other' : null;
  return { type, error };
}

/** The link this page was opened with (web), read once before supabase-js clears it. */
export const initialAuthRedirect: AuthRedirect | null =
  Platform.OS === 'web' && typeof window !== 'undefined' ? readAuthRedirect(window.location.href) : null;

/** Where email links should land: this web app on web; on native, undefined keeps today's behaviour. */
export function authRedirectUrl(path: '/' | '/reset-password'): string | undefined {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return undefined;
  return `${window.location.origin}${path}`;
}

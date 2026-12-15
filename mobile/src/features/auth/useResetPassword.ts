import * as Linking from 'expo-linking';
import { useEffect, useRef, useState } from 'react';
import { Platform, type TextInput } from 'react-native';

import { useAuth } from '@/contexts/AuthContext';
import { initialAuthRedirect } from '@/lib/auth-redirect';
import { supabase } from '@/lib/supabase';

/**
 * Reached via the `dawnage://reset-password` deep link in the recovery email.
 *
 * Supabase sends the recovery tokens in the URL fragment. On native there is no
 * browser to parse it, so we extract them ourselves and call setSession — after
 * which supabase fires PASSWORD_RECOVERY and AuthContext flips the pending flag.
 */
export function parseTokensFromUrl(url: string): { access: string; refresh: string } | null {
  const fragment = url.includes('#') ? url.split('#')[1] : url.split('?')[1];
  if (!fragment) return null;
  const params = new URLSearchParams(fragment);
  const access = params.get('access_token');
  const refresh = params.get('refresh_token');
  if (!access || !refresh) return null;
  return { access, refresh };
}

/** Choosing a new password from the recovery link, shared by the v1 and v2 screens (Phase 6). */
export function useResetPassword() {
  const { passwordRecoveryPending, setPasswordRecoveryPending, signOut } = useAuth();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [complete, setComplete] = useState(false);
  // Web: an expired or used email link arrives as an error in the URL (auth-redirect.ts).
  const [linkError, setLinkError] = useState<string | null>(initialAuthRedirect?.error ?? null);

  const passwordRef = useRef<TextInput>(null);
  const confirmRef = useRef<TextInput>(null);
  const submission = useRef(false);
  const initialUrl = Linking.useURL();

  useEffect(() => {
    // Web: supabase-js completed the link from the URL itself (detectSessionInUrl).
    if (Platform.OS === 'web' || !initialUrl) return;
    const tokens = parseTokensFromUrl(initialUrl);
    if (!tokens) return;
    supabase.auth
      .setSession({ access_token: tokens.access, refresh_token: tokens.refresh })
      .then(({ error }) => {
        if (error) setLinkError('That reset link has expired. Request a new one from the sign-in screen.');
        else setPasswordRecoveryPending(true);
      })
      .catch(() => setLinkError('That reset link could not be opened. Request a new one.'));
  }, [initialUrl, setPasswordRecoveryPending]);

  const handleReset = async () => {
    if (submission.current || !passwordRecoveryPending || linkError) return;
    const errs: Record<string, string> = {};
    if (password.length < 6) errs.password = 'Password must be at least 6 characters.';
    if (password !== confirmPassword) errs.confirmPassword = 'Passwords do not match.';
    setErrors(errs);
    if (Object.keys(errs).length) {
      if (errs.password) passwordRef.current?.focus();
      else confirmRef.current?.focus();
      return;
    }

    submission.current = true;
    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      // Web parity: sign out after a reset so the new password is used to log in.
      await signOut();
      setComplete(true);
    } catch {
      setErrors({ password: 'We couldn’t update your password. Try again, or request a new reset link.' });
    } finally {
      submission.current = false;
      setLoading(false);
    }
  };

  return {
    password, setPassword, confirmPassword, setConfirmPassword, errors, loading, complete, linkError, ready: passwordRecoveryPending && !linkError,
    passwordRef, confirmRef, reset: handleReset, signOut,
  };
}

import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, type TextInput } from 'react-native';

import {
  createVerificationRequestGate,
  friendlyAuthError,
  requestVerificationEmail,
  submitAccountEntry,
  validEmail,
  VERIFICATION_RESEND_COOLDOWN_MS,
  type AccountEntryErrors,
} from '@/features/auth/account-entry';
import { authRedirectUrl } from '@/lib/auth-redirect';
import { requestPasswordReset } from '@/lib/password-reset';
import { supabase } from '@/lib/supabase';

export type AccountEntryMode = 'signIn' | 'signUp' | 'forgot';
type Mode = AccountEntryMode;
export type AccountEntrySent =
  | { kind: 'verification'; email: string }
  | { kind: 'reset'; email: string }
  | null;
type Sent = AccountEntrySent;

/**
 * Sign-in, account creation, verification resend and password-reset requests, shared by the v1 and v2
 * login screens (Phase 6). One session-changing request is in flight at a time; a mode switch ignores
 * the late result of the request before it.
 */
export function useAccountEntry() {
  const [mode, setMode] = useState<Mode>('signIn');
  const [sent, setSent] = useState<Sent>(null);
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<AccountEntryErrors>({});
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [resendLoading, setResendLoading] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [resendRetryAt, setResendRetryAt] = useState(0);
  const [clockNow, setClockNow] = useState(Date.now());

  const passwordRef = useRef<TextInput>(null);
  const emailRef = useRef<TextInput>(null);
  const nameRef = useRef<TextInput>(null);
  const submission = useRef(false);
  const requestGeneration = useRef(0);
  const verificationGate = useRef(createVerificationRequestGate());

  useEffect(() => {
    const message = formError || resendMessage || Object.values(fieldErrors).filter(Boolean).join(' ');
    if (message) AccessibilityInfo.announceForAccessibility(message);
  }, [fieldErrors, formError, resendMessage]);

  useEffect(() => {
    if (sent?.kind !== 'verification' || resendRetryAt <= clockNow) return;
    const timer = setInterval(() => setClockNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [clockNow, resendRetryAt, sent?.kind]);

  const switchMode = (next: Mode) => {
    // Supabase can publish a session before its promise resolves. Keep one
    // session-changing request in flight across every account-entry mode.
    if (submission.current) return;
    requestGeneration.current += 1;
    setMode(next);
    setSent(null);
    setLoading(false);
    setResendLoading(false);
    setFormError(null);
    setFieldErrors({});
    setResendMessage(null);
    setPassword('');
  };

  const updateEmail = (value: string) => {
    setEmail(value);
    if (fieldErrors.email) setFieldErrors((current) => ({ ...current, email: undefined }));
  };

  const handleSignIn = async () => {
    if (submission.current) return;
    const errors: AccountEntryErrors = {};
    if (!validEmail(email)) errors.email = 'Enter a valid email address.';
    if (!password) errors.password = 'Enter your password.';
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      if (errors.email) emailRef.current?.focus();
      else passwordRef.current?.focus();
      return;
    }

    submission.current = true;
    const generation = ++requestGeneration.current;
    setLoading(true);
    setFormError(null);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (generation !== requestGeneration.current) return;
      if (error) throw error;
      // AuthLayout observes the session and performs the authenticated redirect.
    } catch (error) {
      if (generation === requestGeneration.current) setFormError(friendlyAuthError(error));
    } finally {
      if (generation === requestGeneration.current) {
        submission.current = false;
        setLoading(false);
      }
    }
  };

  const handleSignUp = async () => {
    if (submission.current) return;
    submission.current = true;
    const generation = ++requestGeneration.current;
    setLoading(true);
    setFormError(null);
    try {
      const result = await submitAccountEntry(supabase.auth, { fullName, email, password }, authRedirectUrl('/'));
      if (generation !== requestGeneration.current) return;
      if (result.kind === 'invalid') {
        setFieldErrors(result.errors);
        if (result.errors.fullName) nameRef.current?.focus();
        else if (result.errors.email) emailRef.current?.focus();
        else passwordRef.current?.focus();
        return;
      }
      if (result.kind === 'error') {
        setFormError(result.message);
        return;
      }
      if (result.kind === 'authenticated') {
        setPassword('');
        // Supabase emitted a session; AuthLayout owns the redirect.
        return;
      }

      setEmail(result.email);
      setPassword('');
      const now = Date.now();
      const retryAt = now + VERIFICATION_RESEND_COOLDOWN_MS;
      verificationGate.current = createVerificationRequestGate(retryAt);
      setClockNow(now);
      setResendRetryAt(retryAt);
      setResendMessage(null);
      setSent({ kind: 'verification', email: result.email });
    } finally {
      if (generation === requestGeneration.current) {
        submission.current = false;
        setLoading(false);
      }
    }
  };

  const handleForgot = async () => {
    if (submission.current) return;
    if (!validEmail(email)) {
      setFieldErrors({ email: 'Enter a valid email address.' });
      emailRef.current?.focus();
      return;
    }

    submission.current = true;
    const generation = ++requestGeneration.current;
    setLoading(true);
    setFormError(null);
    try {
      const normalizedEmail = email.trim();
      const { error } = await requestPasswordReset(supabase.auth, normalizedEmail);
      if (generation !== requestGeneration.current) return;
      if (error) throw error;
      setEmail(normalizedEmail);
      setSent({ kind: 'reset', email: normalizedEmail });
    } catch (error) {
      if (generation === requestGeneration.current) setFormError(friendlyAuthError(error));
    } finally {
      if (generation === requestGeneration.current) {
        submission.current = false;
        setLoading(false);
      }
    }
  };

  const handleResend = async () => {
    if (sent?.kind !== 'verification') return;
    const generation = requestGeneration.current;
    setResendLoading(true);
    setResendMessage(null);
    const result = await requestVerificationEmail(
      supabase.auth,
      sent.email,
      verificationGate.current,
      Date.now(),
      authRedirectUrl('/'),
    );
    if (generation !== requestGeneration.current) return;
    if (result.kind === 'locked') return;
    if (result.kind === 'error') setResendMessage(result.message);
    if (result.kind === 'sent') {
      setResendRetryAt(result.retryAt);
      setClockNow(Date.now());
      setResendMessage('A new verification email is on its way.');
    }
    if (result.kind === 'cooldown') setResendRetryAt(result.retryAt);
    if (generation === requestGeneration.current) setResendLoading(false);
  };

  const updateFullName = (value: string) => {
    setFullName(value);
    if (fieldErrors.fullName) setFieldErrors((current) => ({ ...current, fullName: undefined }));
  };
  const updatePassword = (value: string) => {
    setPassword(value);
    if (fieldErrors.password) setFieldErrors((current) => ({ ...current, password: undefined }));
  };
  const secondsRemaining = Math.max(0, Math.ceil((resendRetryAt - clockNow) / 1_000));

  return {
    mode, sent, loading, formError, fieldErrors, setFieldErrors, email, password, fullName, resendLoading, resendMessage, secondsRemaining,
    emailRef, passwordRef, nameRef,
    switchMode, updateEmail, updateFullName, updatePassword, setFullName, setPassword,
    signIn: handleSignIn, signUp: handleSignUp, forgot: handleForgot, resend: handleResend,
  };
}

import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View, type TextInput } from 'react-native';

import { DesignScreen, PillButton, Text } from '@/design';
import { InstallCard } from '@/features/install/InstallCard';
import { initialAuthRedirect } from '@/lib/auth-redirect';
import { useAccountEntry, type AccountEntryMode } from '../useAccountEntry';
import { useResetPassword } from '../useResetPassword';
import { AuthField, AuthFrame, AuthLink, AuthNotice, ResetSentPanel, VerifyPanel } from './AuthViews';

const SUBMIT = { signIn: ['Sign in', 'Signing in…'], signUp: ['Create my account', 'Creating your account…'], forgot: ['Send reset link', 'Sending…'] } as const;

/** Sign in, create, verify, forgot and reset-sent in the new design over `useAccountEntry` (Phase 6 Rulings 1–5). */
export function AuthV2() {
  const a = useAccountEntry();
  const params = useLocalSearchParams<{ updated?: string }>();
  const [shown, setShown] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [updated, setUpdated] = useState(params.updated === '1');
  const [linkError, setLinkError] = useState(initialAuthRedirect?.type !== 'recovery' ? initialAuthRedirect?.error ?? null : null);
  const confirmRef = useRef<TextInput>(null);
  const reveal = { shown, onToggle: () => setShown((value) => !value) };

  const switchMode = (next: AccountEntryMode) => { a.switchMode(next); setConfirm(''); setConfirmError(null); setShown(false); setUpdated(false); setLinkError(null); };
  const signUp = () => {
    // Checked here, before v1's submitAccountEntry, so a mismatch never creates an account.
    if (a.password !== confirm) { setConfirmError('Passwords do not match.'); confirmRef.current?.focus(); return; }
    setConfirmError(null);
    void a.signUp();
  };
  const submit = a.mode === 'signUp' ? signUp : a.mode === 'forgot' ? () => void a.forgot() : () => void a.signIn();

  if (a.sent?.kind === 'verification') {
    return (
      <DesignScreen testID="auth-v2">
        <AuthFrame copy="verify">
          <VerifyPanel email={a.sent.email} secondsRemaining={a.secondsRemaining} resendLoading={a.resendLoading} resendMessage={a.resendMessage} busy={a.loading}
            onResend={() => void a.resend()} onDifferentEmail={() => switchMode('signUp')} onBack={() => switchMode('signIn')} />
        </AuthFrame>
      </DesignScreen>
    );
  }
  if (a.sent?.kind === 'reset') {
    return <DesignScreen testID="auth-v2"><AuthFrame copy="forgotSent"><ResetSentPanel email={a.sent.email} onBack={() => switchMode('signIn')} /></AuthFrame></DesignScreen>;
  }
  const signingUp = a.mode === 'signUp';
  return (
    <DesignScreen testID="auth-v2">
      <AuthFrame copy={a.mode}>
        <View style={{ marginTop: 28 }}>
          {/* Web only: before signing in, how to put Dawnage on the Home Screen (that copy signs in on its own). */}
          {a.mode === 'signIn' ? <InstallCard /> : null}
          {updated && a.mode === 'signIn' ? <AuthNotice text="Your password has been updated." /> : null}
          {/* Web: an expired or used verify-email link opens the app on sign-in with the reason. */}
          {linkError && a.mode === 'signIn' ? <AuthNotice text={linkError} tone="danger" /> : null}
          {signingUp ? (
            <AuthField label="Full name" inputRef={a.nameRef} value={a.fullName} onChangeText={a.updateFullName} error={a.fieldErrors.fullName} placeholder="Your full name"
              autoComplete="name" textContentType="name" autoCapitalize="words" returnKeyType="next" onSubmitEditing={() => a.emailRef.current?.focus()} editable={!a.loading} />
          ) : null}
          <AuthField label="Email" inputRef={a.emailRef} value={a.email} onChangeText={a.updateEmail} error={a.fieldErrors.email} placeholder="name@example.com"
            keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress" editable={!a.loading}
            returnKeyType={a.mode === 'forgot' ? 'send' : 'next'} onSubmitEditing={() => a.mode === 'forgot' ? submit() : a.passwordRef.current?.focus()} />
          {a.mode !== 'forgot' ? (
            <AuthField label="Password" inputRef={a.passwordRef} value={a.password} onChangeText={a.updatePassword} error={a.fieldErrors.password} reveal={reveal}
              hint={signingUp ? 'At least 6 characters' : undefined} placeholder={signingUp ? 'At least 6 characters' : 'Enter your password'} editable={!a.loading}
              autoComplete={signingUp ? 'new-password' : 'current-password'} textContentType={signingUp ? 'newPassword' : 'password'} autoCapitalize="none"
              returnKeyType={signingUp ? 'next' : 'go'} onSubmitEditing={() => signingUp ? confirmRef.current?.focus() : submit()} />
          ) : null}
          {signingUp ? (
            <AuthField label="Confirm password" inputRef={confirmRef} value={confirm} onChangeText={(value) => { setConfirm(value); setConfirmError(null); }} error={confirmError ?? undefined}
              reveal={reveal} autoComplete="new-password" textContentType="newPassword" autoCapitalize="none" returnKeyType="go" onSubmitEditing={signUp} editable={!a.loading} />
          ) : null}
          {a.mode === 'signIn' ? (
            <Pressable onPress={() => switchMode('forgot')} disabled={a.loading} accessibilityRole="button"
              style={{ alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center', marginTop: -8, marginBottom: 4 }}>
              <Text variant="bodyStrong" tone="brandInk">Forgot password?</Text>
            </Pressable>
          ) : null}
          {a.formError ? <AuthNotice text={a.formError} tone="danger" /> : null}
          <View style={{ marginTop: 3 }}>
            <PillButton label={SUBMIT[a.mode][a.loading ? 1 : 0]} disabled={a.loading} onPress={submit} testID="auth-submit" />
          </View>
          {a.mode === 'signIn' ? <AuthLink lead="New to Dawnage?" action="Create an account" onPress={() => switchMode('signUp')} disabled={a.loading} />
            : a.mode === 'signUp' ? <AuthLink lead="Already have an account?" action="Sign in" onPress={() => switchMode('signIn')} disabled={a.loading} />
            : <AuthLink action="Back to sign in" onPress={() => switchMode('signIn')} disabled={a.loading} />}
        </View>
      </AuthFrame>
    </DesignScreen>
  );
}

/** Choosing a new password from the recovery link (Phase 6 Ruling 6). */
export function ResetPasswordV2() {
  const r = useResetPassword();
  const router = useRouter();
  const [shown, setShown] = useState(false);
  const reveal = { shown, onToggle: () => setShown((value) => !value) };
  // v1 has already signed out; sign-in shows the notice.
  useEffect(() => { if (r.complete) router.replace({ pathname: '/(auth)/login', params: { updated: '1' } }); }, [r.complete, router]);
  return (
    <DesignScreen testID="reset-v2">
      <AuthFrame copy="update">
        <View style={{ marginTop: 28 }}>
          {r.linkError ? <AuthNotice text={r.linkError} tone="danger" /> : null}
          <AuthField label="New password" inputRef={r.passwordRef} value={r.password} onChangeText={r.setPassword} error={r.errors.password} reveal={reveal}
            autoComplete="new-password" textContentType="newPassword" autoCapitalize="none" returnKeyType="next" onSubmitEditing={() => r.confirmRef.current?.focus()} editable={!r.loading} />
          <AuthField label="Confirm password" inputRef={r.confirmRef} value={r.confirmPassword} onChangeText={r.setConfirmPassword} error={r.errors.confirmPassword} reveal={reveal}
            autoComplete="new-password" textContentType="newPassword" autoCapitalize="none" returnKeyType="go" onSubmitEditing={() => void r.reset()} editable={!r.loading} />
          <View style={{ marginTop: 3 }}>
            <PillButton label={r.loading ? 'Updating…' : 'Update password'} disabled={r.loading || !r.ready} onPress={() => void r.reset()} testID="reset-submit" />
          </View>
          <AuthLink action="Back to sign in" onPress={() => { void r.signOut().then(() => router.replace('/(auth)/login')); }} />
        </View>
      </AuthFrame>
    </DesignScreen>
  );
}

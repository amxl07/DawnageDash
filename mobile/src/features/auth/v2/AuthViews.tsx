import type { ReactNode, RefObject } from 'react';
import { Pressable, TextInput, View, type TextInputProps } from 'react-native';

import { BrandLogo, Icon, PillButton, Surface, Text, useDesignTheme } from '@/design';
import { designRadius, designType } from '@/theme/tokens';
import { fieldFont } from '@/design/fieldFont';

/** Inventory §1.1 copy per mode. */
export const AUTH_COPY = {
  signIn: ['DAWNAGE DAILY', 'Welcome back.', 'Check in, train, and stay connected to your coach.'],
  signUp: ['YOUR DAWNAGE ACCOUNT', 'Start with clarity.', 'Create your private account. You decide when your program begins.'],
  verify: ['ONE LAST STEP', 'Verify your email', 'Your private Dawnage account is almost ready.'],
  forgot: ['ACCOUNT RECOVERY', 'Reset your password.', 'We’ll send a private reset link to your email.'],
  forgotSent: ['CHECK YOUR INBOX', 'Reset link sent.', 'Use the link in your email to choose a new password.'],
  update: ['ACCOUNT RECOVERY', 'Choose a new password.', 'Use something secure that you can remember.'],
} as const;
export type AuthCopyKey = keyof typeof AUTH_COPY;

export function AuthFrame({ copy, children }: { copy: AuthCopyKey; children: ReactNode }) {
  const [eyebrow, headline, line] = AUTH_COPY[copy];
  return (
    <View>
      <View style={{ height: 48, justifyContent: 'center' }}><BrandLogo height={22} /></View>
      <View style={{ marginTop: 45 }}>
        <Text variant="kicker" tone="brandInk" style={{ marginBottom: 10 }}>{eyebrow}</Text>
        <Text variant="greeting" accessibilityRole="header" style={{ fontSize: 37, lineHeight: 42, letterSpacing: -0.9, marginBottom: 11 }}>{headline}</Text>
        <Text tone="muted" style={{ maxWidth: 320, lineHeight: 19 }}>{line}</Text>
      </View>
      {children}
    </View>
  );
}

export function AuthField({ label, error, hint, inputRef, reveal, ...input }: TextInputProps & {
  label: string; error?: string; hint?: string; inputRef?: RefObject<TextInput | null>;
  /** The password-visibility toggle: whether text is shown, and the switch. */
  reveal?: { shown: boolean; onToggle: () => void };
}) {
  const { colors, shadow } = useDesignTheme();
  return (
    <View style={{ marginBottom: 14 }}>
      <Text variant="label" style={{ marginLeft: 4, marginBottom: 7, letterSpacing: 0 }}>{label}</Text>
      <View style={{ height: 54, borderRadius: designRadius.input, backgroundColor: colors.sunken, boxShadow: shadow.inset, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 15,
        borderWidth: error ? 1 : 0, borderColor: colors.danger }}>
        <TextInput ref={inputRef} accessibilityLabel={label} placeholderTextColor={colors.muted} secureTextEntry={reveal ? !reveal.shown : input.secureTextEntry}
          style={fieldFont({ flex: 1, ...designType.input, color: colors.ink, height: 54 })} {...input} />
        {reveal ? (
          <Pressable onPress={reveal.onToggle} accessibilityRole="button" accessibilityLabel={reveal.shown ? 'Hide password' : 'Show password'}
            style={{ width: 44, height: 44, marginRight: -10, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={reveal.shown ? 'eyeOff' : 'eye'} size={19} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>
      {hint && !error ? <Text variant="label" tone="muted" style={{ margin: 6, marginBottom: 0, letterSpacing: 0 }}>{hint}</Text> : null}
      {error ? <Text tone="danger" accessibilityLiveRegion="polite" style={{ marginTop: 6, marginHorizontal: 4 }}>{error}</Text> : null}
    </View>
  );
}

/** "New to Dawnage? Create an account". */
export function AuthLink({ lead, action, onPress, disabled }: { lead?: string; action: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={lead ? `${lead} ${action}` : action}
      style={{ minHeight: 44, marginTop: 8, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.5 : 1 }}>
      <Text variant="label" tone={lead ? 'muted' : 'brandInk'} style={{ letterSpacing: 0, textAlign: 'center' }}>
        {lead ? <>{`${lead} `}<Text variant="bodyStrong" tone="brandInk">{action}</Text></> : action}
      </Text>
    </Pressable>
  );
}

export function AuthNotice({ text, tone = 'success' }: { text: string; tone?: 'success' | 'danger' }) {
  const { colors } = useDesignTheme();
  const color = tone === 'success' ? colors.success : colors.danger;
  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 }}>
      {tone === 'success' ? <Icon name="check" size={15} color={color} /> : null}
      <Text style={{ color, textAlign: 'center', flexShrink: 1 }}>{text}</Text>
    </View>
  );
}

/** Inventory §1.1 verify, with v1's cooldown and messages. */
export function VerifyPanel({ email, secondsRemaining, resendLoading, resendMessage, busy, onResend, onDifferentEmail, onBack }: {
  email: string; secondsRemaining: number; resendLoading: boolean; resendMessage: string | null; busy: boolean;
  onResend: () => void; onDifferentEmail: () => void; onBack: () => void;
}) {
  const { colors, shadow } = useDesignTheme();
  const steps = ['Open the email from Dawnage', 'Tap the private verification link', 'Return here to finish setup'];
  return (
    <View style={{ marginTop: 26 }}>
      <Text tone="muted" style={{ marginBottom: 17 }}>We sent a verification link to <Text variant="bodyStrong">{email}</Text></Text>
      <Surface variant="raised" style={{ padding: 19, marginBottom: 15 }}>
        <Text variant="kicker" tone="brandInk" style={{ letterSpacing: 0.6 }}>What happens next</Text>
        {steps.map((step, index) => (
          <View key={step} style={{ minHeight: 53, flexDirection: 'row', alignItems: 'center', gap: 11, borderTopWidth: index ? 1 : 0, borderTopColor: colors.line }}>
            <View style={{ width: 27, height: 27, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.sunken, boxShadow: shadow.inset }}>
              <Text variant="bodyStrong">{index + 1}</Text>
            </View>
            <Text style={{ flex: 1 }}>{step}</Text>
          </View>
        ))}
      </Surface>
      {resendMessage ? <AuthNotice text={resendMessage} tone={resendMessage.startsWith('A new') ? 'success' : 'danger'} /> : null}
      <PillButton variant="secondary" label={resendLoading ? 'Sending…' : secondsRemaining > 0 ? `Resend in ${secondsRemaining}s` : 'Resend verification email'}
        disabled={resendLoading || secondsRemaining > 0} onPress={onResend} testID="auth-resend" />
      <AuthLink action="Use a different email" onPress={onDifferentEmail} disabled={busy} />
      <Text tone="muted" style={{ textAlign: 'center' }}>A different email starts a new account request; it won’t change this pending account.</Text>
      <AuthLink action="Back to sign in" onPress={onBack} disabled={busy} />
      <Text variant="note" tone="muted" style={{ textAlign: 'center', marginTop: 8 }}>Still waiting? Check spam or promotions.</Text>
    </View>
  );
}

/** Inventory §1.1 forgotSent, without the prototype's demo "Open reset link". */
export function ResetSentPanel({ email, onBack }: { email: string; onBack: () => void }) {
  const { colors } = useDesignTheme();
  return (
    <View style={{ marginTop: 68, alignItems: 'center' }}>
      <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center', marginBottom: 22 }}>
        <Icon name="check" size={28} color={colors.canvas} />
      </View>
      <Text tone="muted" style={{ maxWidth: 280, textAlign: 'center', lineHeight: 20, marginBottom: 27 }}>
        Reset instructions are on their way to <Text variant="bodyStrong">{email}</Text>. Open the link on this device to choose a new password.
      </Text>
      <View style={{ alignSelf: 'stretch' }}><PillButton label="Back to sign in" onPress={onBack} testID="auth-back" /></View>
      <Text variant="note" tone="muted" style={{ textAlign: 'center', marginTop: 12 }}>Didn’t get it? Check your spam folder.</Text>
    </View>
  );
}

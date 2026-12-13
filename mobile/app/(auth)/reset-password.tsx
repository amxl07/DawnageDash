import { useRouter } from 'expo-router';
import { CheckCircle, Lock } from '@/components/icons/lucide';
import { KeyboardAvoidingView, Platform, View } from 'react-native';

import { useDesign } from '@/design/variant';
import { ResetPasswordV2 } from '@/features/auth/v2/AuthV2';
import { Button, Card, Input, Screen, Text } from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';
import { useResetPassword } from '@/features/auth/useResetPassword';
import { iconSize, spacing, useTheme } from '@/theme';

export default function ResetPasswordRoute() {
  return useDesign('auth') === 'v2' ? <ResetPasswordV2 /> : <ResetPasswordScreen />;
}

function ResetPasswordScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const {
    password, setPassword, confirmPassword, setConfirmPassword, errors, loading, complete, linkError, passwordRef, confirmRef, reset: handleReset, signOut,
  } = useResetPassword();
  const { passwordRecoveryPending } = useAuth();

  if (complete) {
    return (
      <Screen>
        <View style={{ paddingTop: spacing['2xl'], alignItems: 'center', gap: spacing.md }}>
          <CheckCircle size={iconSize.xl} color={colors.success} strokeWidth={2} accessible={false} />
          <Text variant="h1">Password reset</Text>
          <Text variant="bodySm" tone="muted" style={{ textAlign: 'center' }}>
            Sign in with your new password.
          </Text>
          <Button
            label="Back to sign in"
            onPress={() => router.replace('/(auth)/login')}
            style={{ marginTop: spacing.base, alignSelf: 'stretch' }}
          />
        </View>
      </Screen>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <Screen>
        <View style={{ paddingTop: spacing.xl, gap: spacing.xs }}>
          <Text variant="h1">Set a new password</Text>
          <Text variant="bodySm" tone="muted">
            Choose something you haven&apos;t used before.
          </Text>
        </View>

        <Card style={{ marginTop: spacing.lg, gap: spacing.base }}>
          {linkError ? (
            <Text variant="bodySm" tone="primary" accessibilityLiveRegion="polite">
              {linkError}
            </Text>
          ) : null}

          <Input
            ref={passwordRef}
            label="New password"
            icon={Lock}
            password
            value={password}
            onChangeText={setPassword}
            error={errors.password}
            autoComplete="new-password"
            returnKeyType="next"
            onSubmitEditing={() => confirmRef.current?.focus()}
          />
          <Input
            ref={confirmRef}
            label="Confirm new password"
            icon={Lock}
            password
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            error={errors.confirmPassword}
            returnKeyType="go"
            onSubmitEditing={handleReset}
          />
          <Button
            label="Update password"
            onPress={handleReset}
            loading={loading}
            disabled={!passwordRecoveryPending || Boolean(linkError)}
          />
          <Button label="Back to sign in" variant="ghost" onPress={() => { void signOut().then(() => router.replace('/(auth)/login')); }} />
        </Card>
      </Screen>
    </KeyboardAvoidingView>
  );
}

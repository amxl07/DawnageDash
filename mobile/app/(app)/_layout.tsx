import { Redirect, Stack, usePathname } from 'expo-router';
import { ActivityIndicator, Platform, View } from 'react-native';
import { useEffect, useState } from 'react';

import { ClientOnlyGate } from '@/components/auth/ClientOnlyGate';
import { NativeHeaderContext } from '@/components/navigation/NavigationChrome';
import { RestTimerProvider } from '@/components/logger/useRestTimer';
import { useAuth } from '@/contexts/AuthContext';
import { useNotificationRouting } from '@/hooks/useNotificationRouting';
import { useOutboxFlusher } from '@/hooks/useOutboxFlusher';
import { registerPushToken } from '@/lib/push';
import { useOnboarding } from '@/hooks/useOnboarding';
import { useTheme } from '@/theme';
import { Button, Screen, Text } from '@/components/ui';
import { useDesignTheme } from '@/design';
import { useDesign } from '@/design/variant';
import { CoachProvider } from '@/features/coach/CoachProvider';
import { AccessRecoveryV2, BootingV2, ClientOnlyV2 } from '@/features/shell/v2/GateScreens';
import { resolveAppGate } from '@/features/onboarding/routing';
import { setupDestination, hydrateSetup } from '@/features/onboarding/setup-model';
import { useUserProfile } from '@/hooks/usePlans';
import { NativeWorkoutRestBridge } from '@/features/native-surfaces/hooks';
import { useGymReadyPack } from '@/hooks/usePackData';

/** Keeps the gym-ready pack's reads fetched while the client is in the app (see src/lib/gym-pack.ts). */
function GymReadyPack() {
  useGymReadyPack();
  return null;
}

function CompletedSetupRedirect() {
  const profile = useUserProfile();
  if (profile.isLoading) return <Booting />;
  return <Redirect href={setupDestination(hydrateSetup(profile.data?.profile_data, 'UTC').startPreference)} />;
}

function AccessRecovery(props: { role: boolean; retry: () => Promise<unknown>; signOut: () => Promise<void> }) {
  return useDesign('shell') === 'v2' ? <AccessRecoveryV2 {...props} /> : <AccessRecoveryV1 {...props} />;
}

function AccessRecoveryV1({ role, retry, signOut }: { role: boolean; retry: () => Promise<unknown>; signOut: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return <Screen><View style={{ gap: 20, paddingTop: 64 }}>
    <Text variant="h1">{role ? 'Let’s reconnect your account' : 'Your setup is safe'}</Text>
    <Text tone="muted">{role ? 'We couldn’t confirm your account access. Try again to continue.' : 'We couldn’t load your saved setup. Try again when your connection is ready.'}</Text>
    {failed ? <Text tone="destructive" accessibilityLiveRegion="polite">Still unavailable. Try again or sign in again.</Text> : null}
    <Button label="Try again" loading={busy} onPress={() => {
      if (busy) return;
      setBusy(true); setFailed(false);
      void retry().catch(() => setFailed(true)).finally(() => setBusy(false));
    }} />
    <Button label="Sign out" variant="ghost" onPress={() => { void signOut(); }} />
  </View></Screen>;
}

function Booting() {
  return useDesign('shell') === 'v2' ? <BootingV2 /> : <BootingV1 />;
}

function BootingV1() {
  const { colors } = useTheme();
  // The one place a bare spinner is allowed: auth boot, before any UI exists.
  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.background,
      }}
    >
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}

export default function AppLayout() {
  const { session, loading, role, passwordRecoveryPending, retryRole, signOut } = useAuth();
  const { colors } = useTheme();
  const design = useDesignTheme();
  const pathname = usePathname();
  const shellV2 = useDesign('shell') === 'v2';
  // v2 subpages draw their own heading with Back, so their native header is hidden.
  const subpages = { settings: useDesign('settings'), profile: useDesign('profile'), measurements: useDesign('measurements'), media: useDesign('photos'), 'weekly-feedback': useDesign('weekly') };

  // Hooks must run unconditionally; the query itself is gated on user id.
  const { step, isLoading: onboardingLoading, isError: onboardingError, refetch } = useOnboarding();
  const gate = resolveAppGate({ loading, recovery: passwordRecoveryPending, session: Boolean(session), role, setupLoading: onboardingLoading, setupError: onboardingError, step });
  // Only route notifications once the user is actually in the app.
  useNotificationRouting(gate === 'home', pathname);
  useOutboxFlusher(gate === 'home');
  // Server push (coach plan updates) only reaches devices registered on entry; never prompts.
  useEffect(() => { if (gate === 'home') registerPushToken().catch(() => undefined); }, [gate]);

  if (gate === 'loading') return <Booting />;
  if (gate === 'password-recovery') return <Redirect href="/(auth)/reset-password" />;
  if (gate === 'sign-in' || !session) return <Redirect href="/(auth)/login" />;

  // Coaches/admins belong on the web dashboard.
  if (gate === 'client-only') return shellV2 ? <ClientOnlyV2 role={role} signOut={signOut} /> : <ClientOnlyGate />;
  if (gate === 'role-recovery') return <AccessRecovery role retry={retryRole} signOut={signOut} />;
  if (gate === 'setup-recovery') return <AccessRecovery role={false} retry={() => refetch({ throwOnError: true })} signOut={signOut} />;

  const onOnboarding = pathname === '/onboarding';
  if (step < 3 && !onOnboarding) return <Redirect href="/(app)/onboarding" />;
  if (step >= 3 && onOnboarding) return <CompletedSetupRedirect />;

  const nativeHeader = Platform.OS !== 'web' && ['/settings', '/profile', '/measurements', '/media', '/weekly-feedback', '/questionnaire'].includes(pathname);
  return (
    <NativeHeaderContext value={nativeHeader}>
    <RestTimerProvider key={session.user.id} userId={session.user.id}>
      <NativeWorkoutRestBridge userId={session.user.id} />
      <GymReadyPack />
      <CoachProvider>
      <Stack
        screenOptions={{ headerShown: Platform.OS !== 'web', headerTintColor: colors.foreground, headerStyle: { backgroundColor: colors.background }, headerShadowVisible: false, contentStyle: { backgroundColor: shellV2 ? design.colors.canvas : colors.background } }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="onboarding" options={{ gestureEnabled: false, headerShown: false }} />
        {/* The exercise carousel owns horizontal pans, so the interactive
            back-swipe must be off or swiping between exercises pops the screen.
            The header X is the way out. */}
        <Stack.Screen name="daily-check-in" options={{ gestureEnabled: false, headerShown: false }} />
        <Stack.Screen name="logger" options={{ gestureEnabled: false, headerShown: false }} />
        {/* v2 subpages draw their own heading with Back; native back swipe stays on. */}
        <Stack.Screen name="training-day" options={{ headerShown: false }} />
        <Stack.Screen name="run" options={{ headerShown: false }} />
        <Stack.Screen name="meal" options={{ headerShown: false }} />
        <Stack.Screen name="workout-summary" options={{ headerShown: false }} />
        {Object.entries(subpages).map(([name, version]) => <Stack.Screen key={name} name={name} options={version === 'v2' ? { headerShown: false } : {}} />)}
      </Stack>
      </CoachProvider>
    </RestTimerProvider>
    </NativeHeaderContext>
  );
}

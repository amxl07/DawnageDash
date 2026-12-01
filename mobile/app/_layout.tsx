import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Sora_400Regular } from '@expo-google-fonts/sora/400Regular';
import { Sora_500Medium } from '@expo-google-fonts/sora/500Medium';
import { Sora_600SemiBold } from '@expo-google-fonts/sora/600SemiBold';
import { Sora_700Bold } from '@expo-google-fonts/sora/700Bold';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppErrorBoundary } from '@/components/AppErrorBoundary';
import { initializeTelemetry } from '@/lib/telemetry';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { useSignOutCleanup } from '@/features/account/signOutCleanup';
import { isConfigured } from '@/lib/env';
import { packPersistOptions } from '@/lib/gym-pack';
import { createQueryClient, wireOnlineManager } from '@/lib/query-client';
import { ThemeProvider, useTheme } from '@/theme';
import { NativeControlGallery } from '@/testing/NativeControlGallery';
import { DesignGallery } from '@/design/DesignGallery';
import { ScreenGallery } from '@/features/shell/v2/ScreenGallery';
import { MissingConfigScreen } from '@/components/MissingConfigScreen';
import { OfflineNotice } from '@/components/OfflineNotice';
import { ReleaseGate } from '@/components/ReleaseGate';
import { NativeSurfaceBootstrap } from '@/features/native-surfaces/hooks';

initializeTelemetry();

SplashScreen.preventAutoHideAsync().catch(() => {});

wireOnlineManager();
const queryClient = createQueryClient();

function SignOutCleanup() {
  const { user, loading } = useAuth();
  useSignOutCleanup(user?.id ?? null, !loading);
  return null;
}

function RootNavigator() {
  const { colors, isDark } = useTheme();

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(colors.background).catch(() => {});
  }, [colors.background]);

  if (__DEV__ && process.env.EXPO_PUBLIC_UI_GALLERY === 'design') return <DesignGallery />;
  if (__DEV__ && process.env.EXPO_PUBLIC_UI_GALLERY === 'screens') return <ScreenGallery />;
  if (__DEV__ && process.env.EXPO_PUBLIC_UI_GALLERY === '1') return <NativeControlGallery />;
  if (!isConfigured) return <MissingConfigScreen />;

  return (
    <ReleaseGate>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="health-access" />
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(app)" />
      </Stack>
      <OfflineNotice />
    </ReleaseGate>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    // Redesign v2 (design tokens: designFonts)
    Sora_400Regular,
    Sora_500Medium,
    Sora_600SemiBold,
    Sora_700Bold,
  });

  useEffect(() => {
    // Hide on error too — a missing font must not leave the user on a splash.
    if (fontsLoaded || fontError) SplashScreen.hideAsync().catch(() => {});
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <PersistQueryClientProvider client={queryClient} persistOptions={packPersistOptions}>
            <AuthProvider>
              <SignOutCleanup />
              <NativeSurfaceBootstrap />
              <AppErrorBoundary>
                <BottomSheetModalProvider>
                  <RootNavigator />
                </BottomSheetModalProvider>
              </AppErrorBoundary>
            </AuthProvider>
          </PersistQueryClientProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

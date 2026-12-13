import { useState, useSyncExternalStore } from 'react';
import { Pressable, View } from 'react-native';

import { Icon, PillButton, Surface, Text, useDesignTheme } from '@/design';
import { INSTALL_DISMISSED_KEY, installMode, installStore, IOS_INSTALL_COPY, startInstallPromptCapture } from './install-state';

export const startInstallCapture = () => startInstallPromptCapture();

function readDismissed(): boolean {
  try { return localStorage.getItem(INSTALL_DISMISSED_KEY) === '1'; } catch { return false; }
}

function standalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches);
}

/** The dismissible "add to Home Screen" card (W1.8). Renders nothing when installed, dismissed, or not a phone. */
export function InstallCard({ testID = 'install-card' }: { testID?: string }) {
  const { colors } = useDesignTheme();
  useSyncExternalStore(installStore.subscribe, installStore.version, installStore.version);
  const [dismissed, setDismissed] = useState(readDismissed);
  const mode = installStore.installed() || dismissed ? null : installMode({
    userAgent: navigator.userAgent, platform: navigator.platform, maxTouchPoints: navigator.maxTouchPoints,
    standalone: standalone(), canPrompt: installStore.canPrompt(),
  });
  if (!mode) return null;
  const dismiss = () => {
    try { localStorage.setItem(INSTALL_DISMISSED_KEY, '1'); } catch { /* still hidden for this visit */ }
    setDismissed(true);
  };
  return (
    <Surface variant="raised" style={{ padding: 16, marginBottom: 14 }} testID={testID}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text variant="bodyStrong">{mode === 'ios-safari' ? 'Use Dawnage like an app' : 'Install Dawnage'}</Text>
          <Text tone="muted" style={{ lineHeight: 18 }}>
            {mode === 'ios-safari' ? IOS_INSTALL_COPY : 'Add it to your home screen. It opens full screen, like the phone app.'}
          </Text>
        </View>
        <Pressable onPress={dismiss} accessibilityRole="button" accessibilityLabel="Dismiss" testID={`${testID}-dismiss`} hitSlop={8}
          style={{ width: 32, height: 32, marginTop: -6, marginRight: -6, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="close" size={18} color={colors.muted} />
        </Pressable>
      </View>
      {mode === 'android-prompt' ? (
        <View style={{ marginTop: 12 }}>
          <PillButton label="Install" onPress={() => { void installStore.prompt(); }} testID={`${testID}-install`} />
        </View>
      ) : null}
    </Surface>
  );
}

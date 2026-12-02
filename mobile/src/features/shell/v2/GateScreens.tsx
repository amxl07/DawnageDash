import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, View } from 'react-native';

import { BrandLogo, DesignScreen, PillButton, SectionTitle, SubpageHeading, Surface, Text, useDesignTheme } from '@/design';
import { HEALTH_ACCESS_EXPLANATION } from '@/features/health/health-model';

/** Auth boot, before any UI exists: the one place a bare spinner is allowed. */
export function BootingV2() {
  const { colors } = useDesignTheme();
  return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.canvas }}><ActivityIndicator color={colors.muted} /></View>;
}

function GateFrame({ title, message, children }: { title: string; message: string; children: React.ReactNode }) {
  return (
    <DesignScreen>
      <View style={{ height: 48, justifyContent: 'center' }}><BrandLogo height={22} /></View>
      <Text variant="headline" accessibilityRole="header" style={{ marginTop: 45, marginBottom: 11 }}>{title}</Text>
      <Text tone="muted" style={{ marginBottom: 24 }}>{message}</Text>
      {children}
    </DesignScreen>
  );
}

function TextButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={{ minHeight: 44, marginTop: 8, alignItems: 'center', justifyContent: 'center' }}>
      <Text variant="bodyStrong" tone="muted">{label}</Text>
    </Pressable>
  );
}

/** v1's AccessRecovery copy and actions. */
export function AccessRecoveryV2({ role, retry, signOut }: { role: boolean; retry: () => Promise<unknown>; signOut: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <GateFrame title={role ? 'Let’s reconnect your account' : 'Your setup is safe'}
      message={role ? 'We couldn’t confirm your account access. Try again to continue.' : 'We couldn’t load your saved setup. Try again when your connection is ready.'}>
      {failed ? <Text tone="danger" accessibilityLiveRegion="polite" style={{ marginBottom: 12 }}>Still unavailable. Try again or sign in again.</Text> : null}
      <PillButton label={busy ? 'Trying again…' : 'Try again'} disabled={busy} testID="gate-retry" onPress={() => {
        if (busy) return;
        setBusy(true); setFailed(false);
        void retry().catch(() => setFailed(true)).finally(() => setBusy(false));
      }} />
      <TextButton label="Sign out" onPress={() => { void signOut(); }} />
    </GateFrame>
  );
}

/** Coaches and admins use the web dashboard; this app is client-only. */
export function ClientOnlyV2({ role, signOut }: { role: string | null; signOut: () => Promise<void> }) {
  return (
    <GateFrame title="This app is for clients" message={`You’re signed in as a ${role ?? 'team member'}. Coach and admin tools live in the web dashboard.`}>
      <PillButton label="Sign out" onPress={() => { void signOut(); }} />
    </GateFrame>
  );
}

export const manageHealthAccess = (os: string) => os === 'ios' ? 'Apple Health → your profile → Apps → Dawnage.'
  : os === 'android' ? 'Health Connect → App permissions → Dawnage.' : 'Open your device’s health app to manage Dawnage access.';

/** Public by design: Android's permission rationale must work before sign-in. v1's copy. */
export function HealthAccessV2() {
  const router = useRouter();
  const paragraphs = [
    HEALTH_ACCESS_EXPLANATION,
    'Allow only the measurements you want, or enter your check-in manually. Dawnage does not request background access.',
    'Totals cover accessible records for your selected local day; today’s totals are partial. Missing records or declined access stay unanswered. Morning weight needs an observation before local noon. Food calories are intake, not calories burned.',
    'Choose which values to use. Existing entries are replaced only when selected. Unselected entries stay unchanged.',
  ];
  return (
    <DesignScreen testID="health-access-v2">
      <SubpageHeading kicker="HEALTH ACCESS" title="Your health data, your choice" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <Surface variant="raised" style={{ padding: 19, gap: 12 }}>
        {paragraphs.map((text) => <Text key={text} selectable>{text}</Text>)}
      </Surface>
      <SectionTitle title="Change or remove access" />
      <Surface variant="raised" style={{ padding: 19, gap: 12 }}>
        <Text selectable>{`${manageHealthAccess(Platform.OS)} Turn off any measurement or revoke access altogether.`}</Text>
        <Text selectable tone="muted">Revoking health access stops future reads. It does not remove values you previously added to Dawnage check-ins. Review or edit those check-ins separately in Dawnage.</Text>
      </Surface>
    </DesignScreen>
  );
}

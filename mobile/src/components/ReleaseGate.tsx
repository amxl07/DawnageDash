import { useEffect, useState, type ReactNode } from 'react';
import { AppState, Linking, Platform, View } from 'react-native';

import { appBuild, updateRequired, type ReleasePolicy } from '@/lib/app-version';
import { supabase } from '@/lib/supabase';
import { spacing, useTheme } from '@/theme';
import { Button, Card, Screen, Text } from './ui';

export function ReleaseGate({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  const [policy, setPolicy] = useState<ReleasePolicy | null>(null);

  useEffect(() => {
    let active = true;
    const check = () => {
      void supabase.from('app_release_policy').select('min_build,store_url,message').eq('platform', Platform.OS).maybeSingle()
        .then(({ data, error }) => { if (active && !error) setPolicy(data as ReleasePolicy | null); }, () => undefined);
    };
    check();
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') check(); });
    return () => { active = false; subscription.remove(); };
  }, []);

  if (!updateRequired(policy, appBuild)) return children;
  const storeUrl = policy.store_url;
  return (
    <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: 'center' }}>
      <Screen scroll={false}>
        <Card style={{ gap: spacing.md }}>
          <Text variant="h1">Update Dawnage</Text>
          <Text variant="bodySm" tone="muted">
            {policy.message ?? 'This version is no longer supported. Update to keep your check-ins and workouts syncing with your coach.'}
          </Text>
          {storeUrl ? <Button label="Update now" onPress={() => { void Linking.openURL(storeUrl); }} /> : null}
        </Card>
      </Screen>
    </View>
  );
}

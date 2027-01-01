import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Alert } from 'react-native';

import { useAuth } from '@/contexts/AuthContext';
import { DesignScreen } from '@/design';
import { deleteAccount } from '@/features/account/deleteAccount';
import { useExportMyData } from '@/features/account/exportMyData';
import { useCoach } from '@/hooks/useCoach';
import { useUserProfile } from '@/hooks/usePlans';
import { localDateString } from '@/lib/dates';
import { privacyPolicyUrl } from '@/lib/env';
import { programDayLabel } from '../you-model';
import { YouView, type YouRoute } from './YouView';

const ROUTES: Record<YouRoute, string> = {
  'weekly-feedback': '/(app)/weekly-feedback', measurements: '/(app)/measurements', media: '/(app)/media', profile: '/(app)/profile', settings: '/(app)/settings',
};

export function YouScreenV2() {
  const router = useRouter();
  const { signOut } = useAuth();
  const { data: profile } = useUserProfile();
  const { data: coach } = useCoach();
  const { exporting, exportData } = useExportMyData();
  const [deleting, setDeleting] = useState(false);

  const confirmSignOut = () => Alert.alert('Sign out?', 'Your unsent drafts stay on this phone for this account.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
  ]);
  const confirmDelete = () => Alert.alert(
    'Delete your account?',
    'This permanently deletes your profile, check-ins, measurements, workouts, runs, meals, progress photos and meal photos. Your coach will no longer see them. This cannot be undone. Export my data first if you want a copy.',
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete account',
        style: 'destructive',
        onPress: () => {
          setDeleting(true);
          deleteAccount(signOut).catch((error: Error) => {
            setDeleting(false);
            Alert.alert('Account not deleted', error.message);
          });
        },
      },
    ],
  );

  return (
    <DesignScreen root>
      <YouView
        name={profile?.full_name ?? null}
        programLabel={programDayLabel(profile?.package_start_date, localDateString())}
        coachAssigned={coach?.kind === 'assigned'}
        onOpen={(route) => router.push(ROUTES[route] as never)}
        onPrivacyPolicy={privacyPolicyUrl ? () => void WebBrowser.openBrowserAsync(privacyPolicyUrl) : null}
        exporting={exporting}
        onExport={() => void exportData()}
        deleting={deleting}
        onSignOut={confirmSignOut}
        onDelete={confirmDelete}
        version={Constants.expoConfig?.version ?? null}
      />
    </DesignScreen>
  );
}

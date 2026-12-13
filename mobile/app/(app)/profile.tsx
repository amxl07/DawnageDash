import { addMonths, format } from '@/lib/date-fns';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronDown, Clock } from '@/components/icons/lucide';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';

import { CountryPicker, type Country } from '@/components/auth/CountryPicker';
import { TimezonePicker } from '@/components/onboarding/TimezonePicker';
import { CoachBadge } from '@/components/coach/CoachBadge';
import { QuestionnaireWizard } from '@/components/questionnaire';
import type { AssessmentExitGuard } from '@/components/questionnaire/QuestionnaireWizard';
import {
  Button,
  Card,
  ErrorState,
  Input,
  PageHeader,
  Screen,
  SegmentedControl,
  SkeletonCard,
  Text,
} from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';
import { useDesign } from '@/design/variant';
import { ProfileV2 } from '@/features/profile/v2/ProfileV2';
import { useProfileEditor } from '@/features/profile/useProfileEditor';
import { useResponsiveLayout } from '@/hooks/useResponsiveLayout';
import { parseLocalDate } from '@/lib/dates';
import { HIT_SLOP_MIN, iconSize, radius, spacing, useTheme } from '@/theme';

type Tab = 'basic' | 'assessment';
export default function ProfileRoute() {
  return useDesign('profile') === 'v2' ? <ProfileV2 /> : <ProfileScreen />;
}

function ProfileScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ assessment?: string }>();
  const { user } = useAuth();
  const { isCompact } = useResponsiveLayout();
  const [tab, setTab] = useState<Tab>(params.assessment === '1' ? 'assessment' : 'basic');
  const assessmentGuard = useRef<AssessmentExitGuard | null>(null);
  const registerAssessmentGuard = useCallback((guard: AssessmentExitGuard | null) => { assessmentGuard.current = guard; }, []);
  const {
    profile, form, set, save, saving, saveError, dirty, recovery, pendingAssessmentSync, editable,
    requestExit, leave, status, retryLoad, reload, hasRecovery, signOutNow,
  } = useProfileEditor({ guardActive: tab === 'basic' });
  const [countryOpen, setCountryOpen] = useState(false);
  const [tzOpen, setTzOpen] = useState(false);
  useEffect(() => { setCountryOpen(false); setTzOpen(false); }, [user?.id]);
  const changeTab = (next: Tab) => {
    const proceed = () => requestExit(() => {
      if (next === 'basic' && !hasRecovery() && !dirty) reload();
      setTab(next);
    });
    if (assessmentGuard.current) assessmentGuard.current(proceed);
    else proceed();
  };

  if (status === 'error') {
    return <Screen><PageHeader title="Profile" onBack={() => router.back()} />
      <ErrorState title="Couldn't load your profile" message="Your saved details have not been changed. Check your connection and retry."
        onRetry={retryLoad} />
    </Screen>;
  }
  if (status !== 'ready') return <Screen><PageHeader title="Profile" onBack={() => router.back()} /><SkeletonCard lines={4} /></Screen>;

  const startDate = profile?.package_start_date ? parseLocalDate(profile.package_start_date) : null;
  const endDate =
    startDate && profile?.package_duration ? addMonths(startDate, profile.package_duration) : null;

  const headerBar = (
    <View style={{ gap: spacing.base }}>
      <PageHeader
        title="Profile"
        onBack={() => assessmentGuard.current ? assessmentGuard.current(leave) : leave()}
      />

      <SegmentedControl
        label="Profile section"
        showLabel={false}
        value={tab}
        onChange={changeTab}
        segments={[
          { value: 'basic', label: 'Basic details' },
          { value: 'assessment', label: 'Assessment' },
        ]}
      />
    </View>
  );

  if (tab === 'assessment') {
    return <QuestionnaireWizard screenHeader={headerBar} onGuardChange={registerAssessmentGuard} />;
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen>
        <View style={{ gap: spacing.lg }}>
          {headerBar}
          <>
              <Card style={{ gap: spacing.base }}>
                <Input label="Full name" value={form.name} editable={editable} onChangeText={(t) => set('name', t)} autoCapitalize="words" />
                <Input
                  label="Email"
                  value={profile?.email ?? user?.email ?? ''}
                  editable={false}
                  hint="Email can't be changed here."
                />
                <Input
                  label="Phone"
                  value={form.phone}
                  editable={editable}
                  onChangeText={(t) => set('phone', t)}
                  keyboardType="phone-pad"
                />

                <View style={{ gap: spacing.xs }}>
                  <Text variant="label" tone="muted">
                    Country
                  </Text>
                  <Pressable
                    disabled={!editable}
                    onPress={() => setCountryOpen(true)}
                    accessibilityRole="button"
                    accessibilityLabel="Select country"
                    accessibilityValue={{ text: form.country || 'None selected' }}
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      minHeight: HIT_SLOP_MIN + 4,
                      paddingHorizontal: spacing.md,
                      borderRadius: radius.md,
                      borderWidth: 1,
                      borderColor: colors.borderStrong,
                      backgroundColor: pressed ? colors.pressed : colors.elevated,
                    })}
                  >
                    <Text style={{ flex: 1 }} tone={form.country ? 'default' : 'muted'}>
                      {form.country || 'Select your country…'}
                    </Text>
                    <ChevronDown size={iconSize.md} color={colors.mutedForeground} strokeWidth={2} accessible={false} />
                  </Pressable>
                </View>

                <View style={{ gap: spacing.xs }}>
                  <Text variant="label" tone="muted">
                    Timezone
                  </Text>
                  <Pressable
                    disabled={!editable}
                    onPress={() => setTzOpen(true)}
                    accessibilityRole="button"
                    accessibilityLabel="Select timezone"
                    accessibilityValue={{ text: form.timezone }}
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: spacing.sm,
                      minHeight: HIT_SLOP_MIN + 4,
                      paddingHorizontal: spacing.md,
                      borderRadius: radius.md,
                      borderWidth: 1,
                      borderColor: colors.borderStrong,
                      backgroundColor: pressed ? colors.pressed : colors.elevated,
                    })}
                  >
                    <Clock size={iconSize.md} color={colors.mutedForeground} strokeWidth={2} accessible={false} />
                    <Text style={{ flex: 1 }}>{form.timezone.replace(/_/g, ' ')}</Text>
                    <ChevronDown size={iconSize.md} color={colors.mutedForeground} strokeWidth={2} accessible={false} />
                  </Pressable>
                </View>
              </Card>

              <CoachBadge variant="card" fallback="status" />

              <Card style={{ gap: spacing.base }}>
                <Text variant="h2">About you</Text>
                <Input label="Goal" value={form.goal} editable={editable} onChangeText={(t) => set('goal', t)} multiline numberOfLines={3} inputStyle={{ minHeight: 72, textAlignVertical: 'top' }} />
                <Input label="Injuries" value={form.injuries} editable={editable} onChangeText={(t) => set('injuries', t)} multiline numberOfLines={3} inputStyle={{ minHeight: 72, textAlignVertical: 'top' }} />
                <Input label="Food allergies" value={form.allergies} editable={editable} onChangeText={(t) => set('allergies', t)} />
                <Input label="Workout days per week" value={form.workoutDays} editable={editable} onChangeText={(t) => set('workoutDays', t)} hint="e.g. 3-4 days" />
                <Input label="Medical conditions" value={form.medicalCondition} editable={editable} onChangeText={(t) => set('medicalCondition', t)} />
              </Card>

              {startDate ? (
                <Card style={{ gap: spacing.sm }}>
                  <Text variant="h2">Program</Text>
                  <View
                    testID="program-start-row"
                    style={{
                      flexDirection: isCompact ? 'column' : 'row',
                      alignItems: isCompact ? 'flex-start' : 'center',
                      justifyContent: isCompact ? undefined : 'space-between',
                      gap: isCompact ? spacing.xs : spacing.md,
                    }}
                  >
                    <Text variant="bodySm" tone="muted">
                      Start
                    </Text>
                    <Text variant="bodySm" numeric>
                      {format(startDate, 'dd-MM-yyyy')}
                    </Text>
                  </View>
                  {endDate ? (
                    <View
                      testID="program-end-row"
                      style={{
                        flexDirection: isCompact ? 'column' : 'row',
                        alignItems: isCompact ? 'flex-start' : 'center',
                        justifyContent: isCompact ? undefined : 'space-between',
                        gap: isCompact ? spacing.xs : spacing.md,
                      }}
                    >
                      <Text variant="bodySm" tone="muted">
                        End
                      </Text>
                      <Text variant="bodySm" numeric>
                        {format(endDate, 'dd-MM-yyyy')}
                      </Text>
                    </View>
                  ) : null}
                </Card>
              ) : null}

              {saveError ? (
                <Text variant="bodySm" tone="primary" accessibilityLiveRegion="polite">
                  {saveError}
                </Text>
              ) : null}

              <Button
                label={pendingAssessmentSync ? 'Retry assessment sync' : 'Save changes'}
                onPress={save}
                loading={saving}
                disabled={saving || (!dirty && !recovery)}
              />

              <Button
                label="Sign out"
                variant="secondary"
                onPress={() => requestExit(() => {
                  Alert.alert('Sign out?', "You'll need to sign in again.", [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Sign out', style: 'destructive', onPress: () => {
                      signOutNow();
                    } },
                  ]);
                })}
              />
          </>
        </View>
      </Screen>

      <CountryPicker
        visible={countryOpen}
        onClose={() => setCountryOpen(false)}
        selected={null}
        onSelect={(c: Country) => set('country', c.country)}
      />
      <TimezonePicker
        visible={tzOpen}
        onClose={() => setTzOpen(false)}
        selected={form.timezone}
        onSelect={(z) => set('timezone', z)}
      />
    </KeyboardAvoidingView>
  );
}

import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, View, type ScrollView } from 'react-native';

import { DesignScreen, PillButton, Skeleton, Text } from '@/design';
import { TimezonePickerV2 } from '@/features/pickers/v2/Pickers';
import { CheckInGuideSheet } from '@/features/program/CheckInGuideSheet';
import { focusHeader } from '@/lib/focusHeader';
import { setupDestination } from '../setup-model';
import { useSetupController } from '../useSetupController';
import { GoalOptions, SetupFooter, SetupHeader, SetupRhythm, StartChoices } from './SetupViews';

/** First-run setup in the new design over `useSetupController` (Phase 6 Rulings 7–10). */
export function SetupV2() {
  const setup = useSetupController();
  const router = useRouter();
  const scrollRef = useRef<ScrollView>(null);
  const titleRef = useRef<View>(null);
  const timezoneRef = useRef<View>(null);
  const guideRef = useRef<View>(null);
  const [timezoneOpen, setTimezoneOpen] = useState(false);
  const [guide, setGuide] = useState(false);
  useEffect(() => { setGuide(false); }, [setup.stage]);
  useLayoutEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    focusHeader(titleRef.current);
  }, [setup.stage]);
  // v1: the practice guide closes when the app leaves the foreground.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => { if (state !== 'active') setGuide(false); });
    return () => subscription.remove();
  }, []);

  const { stage, values } = setup;
  const next = async () => {
    const finalStage = stage === 2;
    if (await setup.continue() && finalStage) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      AccessibilityInfo.announceForAccessibility(values.startPreference === 'start_now' ? 'Setup saved. Let’s begin your first check-in.' : 'Setup saved. You can wait for your coach on Home.');
      router.replace(setupDestination(values.startPreference));
    }
  };
  const label = stage < 2 ? 'Continue'
    : values.startPreference === 'start_now' ? 'Start my first check-in' : values.startPreference === 'wait_for_coach' ? 'Go to my Home' : 'Choose how to begin';
  const blocked = setup.loading || setup.loadError || !values.primaryGoal || (stage === 2 && !values.startPreference);

  return (
    <DesignScreen testID="setup-v2" scrollRef={scrollRef} footer={(
      <SetupFooter stage={stage} label={label} disabled={blocked} saving={setup.isSaving} error={setup.error}
        hint={stage === 0 && !setup.loading && !setup.loadError && !values.primaryGoal} onBack={setup.back} onPrimary={() => { void next(); }} />
    )}>
      <SetupHeader stage={stage} titleRef={titleRef} />
      {setup.loadError ? (
        <View style={{ gap: 12 }}>
          <Text tone="muted">We couldn’t load your saved choices.</Text>
          <PillButton variant="secondary" label="Try again" onPress={setup.retry} />
        </View>
      ) : setup.loading ? <Skeleton height={380} radius="list" />
        : stage === 0 ? <GoalOptions value={values.primaryGoal} disabled={setup.isSaving} onChange={setup.setGoal} />
        : stage === 1 ? <SetupRhythm onGuide={() => setGuide(true)} guideRef={guideRef} />
        : <StartChoices value={values.startPreference} timezone={values.timezone} disabled={setup.isSaving} onChange={setup.setStartPreference} onTimezone={() => setTimezoneOpen(true)} timezoneRef={timezoneRef} />}
      <TimezonePickerV2 visible={timezoneOpen} onClose={() => setTimezoneOpen(false)} selected={values.timezone} onSelect={setup.setTimezone} />
      <CheckInGuideSheet visible={guide} onClose={() => setGuide(false)} returnFocusRef={guideRef} />
    </DesignScreen>
  );
}

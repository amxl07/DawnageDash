import type { RefObject } from 'react';
import { Pressable, View } from 'react-native';

import { BrandLogo, Icon, PillButton, ProgressTrack, Surface, Text, useDesignTheme, type IconName } from '@/design';
import { GOAL_LABELS, type PrimaryGoal, type StartPreference } from '../setup-model';

/** v1's titles and subtitles, which already match inventory §1.2. */
export const SETUP_COPY = [
  ['Make this\nyour beginning.', 'Choose a focus. Your coach will help shape the plan.'],
  ['A little each day.\nA clearer way forward.', 'Two simple habits, with your coach alongside you.'],
  ['Your Day 1.\nWhen you’re ready.', 'Your first submitted check-in starts your program. You choose when to begin.'],
] as const;

const GOALS: { value: PrimaryGoal; icon: IconName; detail: string }[] = [
  { value: 'fat_loss', icon: 'flame', detail: 'Build habits that support sustainable change.' },
  { value: 'muscle_gain', icon: 'training', detail: 'Get stronger with purposeful training.' },
  { value: 'performance', icon: 'chart', detail: 'Train for what you want to do better.' },
  { value: 'consistency', icon: 'calendar', detail: 'Find a routine that fits your life.' },
];
const RHYTHM = [
  ['01', 'Check in with your day', 'Share how you felt, slept, trained and ate.'],
  ['02', 'Log as you train', 'Open a workout, record the weight and reps you actually did, then complete the set. We’ll guide you through the rest.'],
  ['03', 'Connect with your coach', 'Your coach will connect with your account and assign workout and meal plans. You can begin check-ins before then, or wait.'],
] as const;
const STARTS: { value: StartPreference; title: string; detail: string }[] = [
  { value: 'start_now', title: 'Start with a check-in', detail: 'Your first submission starts Day 1 on the check-in date, even before your coach connects. Drafts do not start your program.' },
  { value: 'wait_for_coach', title: 'Wait for my coach', detail: 'Explore your Home and learn how check-ins work. Your program stays unstarted until your first submission.' },
];

function Check() {
  const { colors } = useDesignTheme();
  return <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}><Icon name="check" size={17} color={colors.canvas} /></View>;
}

export function SetupHeader({ stage, titleRef }: { stage: number; titleRef?: RefObject<View | null> }) {
  const [title, subtitle] = SETUP_COPY[stage];
  return (
    <View>
      <View style={{ height: 48, justifyContent: 'center' }}><BrandLogo height={22} /></View>
      <View style={{ marginTop: 25, marginBottom: 30 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text variant="label" tone="muted">SETUP</Text>
          <Text variant="bodyStrong">{`Step ${stage + 1} of 3`}</Text>
        </View>
        <View style={{ marginTop: 9 }}><ProgressTrack value={(stage + 1) / 3} accessibilityLabel={`Setup, step ${stage + 1} of 3`} /></View>
      </View>
      <View ref={titleRef} accessible focusable accessibilityRole="header" accessibilityLabel={title.replace('\n', ' ')} testID="setup-stage-title">
        <Text variant="greeting" style={{ fontSize: 32, lineHeight: 38, letterSpacing: -0.8, marginBottom: 10 }}>{title}</Text>
      </View>
      <Text tone="muted" style={{ maxWidth: 330, marginBottom: 23 }}>{subtitle}</Text>
    </View>
  );
}

/** Step 1 (Ruling 8). */
export function GoalOptions({ value, disabled, onChange }: { value: PrimaryGoal | null; disabled: boolean; onChange: (goal: PrimaryGoal) => void }) {
  const { colors, shadow } = useDesignTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Your focus" style={{ gap: 10 }}>
      {GOALS.map((goal) => {
        const selected = value === goal.value;
        return (
          <Pressable key={goal.value} testID={`setup-goal-${goal.value}`} onPress={() => onChange(goal.value)} disabled={disabled} accessibilityRole="radio"
            accessibilityLabel={`${GOAL_LABELS[goal.value]}. ${goal.detail}`} accessibilityState={{ selected, disabled }}
            style={{ minHeight: 91, borderRadius: 24, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12,
              backgroundColor: selected ? colors.raised : colors.sunken, boxShadow: selected ? shadow.raised : shadow.inset }}>
            <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: selected ? colors.ink : colors.raised, boxShadow: selected ? undefined : shadow.raised }}>
              <Icon name={goal.icon} size={22} color={selected ? colors.canvas : colors.ink} />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="list">{GOAL_LABELS[goal.value]}</Text>
              <Text tone="muted" style={{ marginTop: 4 }}>{goal.detail}</Text>
            </View>
            <View style={{ width: 30, alignItems: 'flex-end' }}>{selected ? <Check /> : null}</View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Step 2 (Ruling 9). */
export function SetupRhythm({ onGuide, guideRef }: { onGuide: () => void; guideRef?: RefObject<View | null> }) {
  const { colors, shadow } = useDesignTheme();
  return (
    <View>
      <Surface variant="raised" style={{ paddingVertical: 5, paddingHorizontal: 18 }}>
        {RHYTHM.map(([number, title, detail], index) => (
          <View key={number} style={{ minHeight: 102, flexDirection: 'row', gap: 13, paddingVertical: 18, borderTopWidth: index ? 1 : 0, borderTopColor: colors.line }}>
            <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.sunken, boxShadow: shadow.inset }}>
              <Text variant="kicker" tone="brandInk" style={{ letterSpacing: 0 }}>{number}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">{title}</Text>
              <Text tone="muted">{detail}</Text>
            </View>
          </View>
        ))}
      </Surface>
      <Text variant="label" tone="muted" style={{ textAlign: 'center', marginVertical: 20, letterSpacing: 0 }}>No perfect days required. Just a clearer picture of you.</Text>
      <Pressable ref={guideRef} onPress={onGuide} accessibilityRole="button" style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
        <Text variant="bodyStrong" tone="brandInk">Try a practice check-in</Text>
      </Pressable>
    </View>
  );
}

/** Step 3 (Ruling 10). */
export function StartChoices({ value, timezone, disabled, onChange, onTimezone, timezoneRef }: {
  value: StartPreference | null; timezone: string; disabled: boolean; onChange: (value: StartPreference) => void; onTimezone: () => void; timezoneRef?: RefObject<View | null>;
}) {
  const { colors, shadow } = useDesignTheme();
  return (
    <View>
      <View accessibilityRole="radiogroup" accessibilityLabel="When would you like to begin?" style={{ gap: 11 }}>
        {STARTS.map((start) => {
          const selected = value === start.value;
          return (
            <Pressable key={start.value} testID={`setup-start-${start.value}`} onPress={() => onChange(start.value)} disabled={disabled} accessibilityRole="radio"
              accessibilityLabel={`${start.title}. ${start.detail}`} accessibilityState={{ selected, checked: selected, disabled }}
              style={{ minHeight: 142, borderRadius: 25, padding: 19, flexDirection: 'row', gap: 12, backgroundColor: selected ? colors.raised : colors.sunken, boxShadow: selected ? shadow.raised : shadow.inset }}>
              <View style={{ flex: 1 }}>
                <Text variant="list" style={{ fontSize: 14 }}>{start.title}</Text>
                <Text tone="muted" style={{ marginTop: 7 }}>{start.detail}</Text>
              </View>
              <View style={{ width: 30, alignItems: 'flex-end' }}>{selected ? <Check /> : null}</View>
            </Pressable>
          );
        })}
      </View>
      <Pressable ref={timezoneRef} onPress={onTimezone} disabled={disabled} accessibilityRole="button" accessibilityLabel={`Change your timezone: ${timezone.replace(/_/g, ' ')}`}
        style={{ minHeight: 68, marginTop: 12, borderRadius: 20, paddingVertical: 13, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.raised, boxShadow: shadow.raised }}>
        <View style={{ flex: 1 }}>
          <Text variant="label" tone="muted" style={{ letterSpacing: 0 }}>Your timezone</Text>
          <Text variant="bodyStrong">{timezone.replace(/_/g, ' ')}</Text>
        </View>
        <Text variant="bodyStrong" tone="brandInk">Change</Text>
      </Pressable>
    </View>
  );
}

export function SetupFooter({ stage, label, disabled, saving, hint, error, onBack, onPrimary }: {
  stage: number; label: string; disabled: boolean; saving: boolean; hint: boolean; error: string | null; onBack: () => void; onPrimary: () => void;
}) {
  return (
    <View>
      {error ? <Text tone="danger" accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ marginBottom: 8 }}>{error}</Text> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
        <Pressable onPress={onBack} disabled={stage === 0 || saving} accessibilityRole="button" accessibilityState={{ disabled: stage === 0 || saving }}
          style={{ width: 72, height: 52, alignItems: 'center', justifyContent: 'center', opacity: stage === 0 ? 0.35 : 1 }}>
          <Text tone="muted">Back</Text>
        </Pressable>
        <View style={{ flex: 1 }}><PillButton label={saving ? 'Saving…' : label} disabled={disabled || saving} onPress={onPrimary} testID="setup-continue" /></View>
      </View>
      {hint ? <Text variant="label" tone="muted" style={{ textAlign: 'center', marginTop: 4, marginLeft: 81, letterSpacing: 0 }}>Choose a focus to continue.</Text> : null}
    </View>
  );
}

import { format } from '@/lib/date-fns';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronLeft, ChevronRight, X } from '@/components/icons/lucide';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { ExerciseSlide } from '@/components/logger/ExerciseSlide';
import { PlanDayButton } from '@/components/logger/PlanDayButton';
import { RestDock, WorkoutRestFooter } from '@/components/logger/RestDock';
import { SwipeableSlide } from '@/components/logger/SwipeableSlide';
import { WorkoutOverviewSheet } from '@/components/logger/WorkoutOverviewSheet';
import { WorkoutRecovery } from '@/components/logger/WorkoutRecovery';
import { WorkoutSummary } from '@/components/logger/WorkoutSummary';
import { Button, Card, Input, RecordStatus, Screen, SkeletonCard, Text } from '@/components/ui';
import { DisclosureChevron } from '@/components/ui/DisclosureChevron';
import { MotionReveal } from '@/components/ui/MotionReveal';
import { useAuth } from '@/contexts/AuthContext';
import { useDesign } from '@/design/variant';
import { useLoggerController } from '@/features/workout/useLoggerController';
import { LoggerNoticeV2, LoggerScreenV2 } from '@/features/workout/v2/LoggerScreenV2';
import { isDateKeyStrict, localDateString, parseLocalDate } from '@/lib/dates';
import { HIT_SLOP_MIN, iconSize, radius, spacing, useTheme } from '@/theme';

export default function LoggerScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ date?: string; day?: string; logId?: string; outboxId?: string }>();
  const frozenToday = useRef(localDateString()).current;
  const v2 = useDesign('logger') === 'v2';
  const date = params.date ?? frozenToday;
  if (typeof date !== 'string' || !isDateKeyStrict(date) || date > localDateString()) {
    if (v2) return <LoggerNoticeV2 title="This workout date is unavailable" message="Open a workout for today or a previous reporting date." actionLabel="Back to history" onAction={() => router.replace('/(app)/logs')} />;
    return <Screen><Text variant="h1">This workout date is unavailable</Text><Text variant="bodySm" tone="muted">Open a workout for today or a previous reporting date.</Text><Button label="Back to history" onPress={() => router.replace('/(app)/logs')} /></Screen>;
  }
  if (!user?.id) return v2 ? <LoggerNoticeV2 title="Sign in to open your workout." /> : <Screen><Text>Sign in to open your workout.</Text></Screen>;
  const logId = typeof params.logId === 'string' && params.logId ? params.logId : null;
  const outboxId = typeof params.outboxId === 'string' && params.outboxId ? params.outboxId : undefined;
  const key = `${user.id}:${date}:${logId ?? ''}:${outboxId ?? ''}`;
  const scope = { userId: user.id, date, logId, outboxId, initialDay: Number(params.day) || undefined };
  return v2 ? <LoggerScreenV2 key={key} {...scope} /> : <WorkoutEditor key={key} {...scope} />;
}

function WorkoutEditor({ userId, date, logId, outboxId, initialDay }: { userId: string; date: string; logId: string | null; outboxId?: string; initialDay?: number }) {
  const { colors } = useTheme();
  const router = useRouter();
  const {
    session, state, edit, status, rest, index, setIndex, current, prescription, history, exerciseSuggestions, localStatus, localError,
    newExercise, setNewExercise, overview, setOverview, sessionDetails, setSessionDetails, review, setReview, submittedReview, receiptRevision, result,
    addExercise, chooseDay, finish, continueLabel, continueWorkout, save, activity, updateSet, completeSet, toggleSet, addSet, removeSet, restoreSet, substitute,
  } = useLoggerController({ userId, date, logId, outboxId, initialDay });
  const [footerHeight, setFooterHeight] = useState(0);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const overviewTrigger = useRef<View>(null);
  const { width, height, fontScale } = useWindowDimensions();
  const compactHeader = width < 360 || fontScale > 1.3;
  const inlineFooter = keyboardVisible || height < 650 || fontScale > 1.3;
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  if (session.recovery) return <WorkoutRecovery {...session.recovery} sending={status === 'sending'} error={session.error} onClose={() => router.back()} onReload={session.retry} onRetry={(id) => { void session.recoverSavedVersions(id).then((target) => { if (target) router.setParams({ logId: target.logId, outboxId: target.outboxId ?? '' }); }); }} />;

  if (session.entry.kind !== 'ready') return <Screen>
    <Button label="Close workout" variant="ghost" onPress={() => router.back()} />
    {session.entry.kind === 'loading' ? <SkeletonCard lines={4} /> : session.entry.kind === 'choose-log' ? <View style={{ gap: spacing.base }}>
      <Text variant="h1">Choose your workout</Text><Text variant="bodySm" tone="muted">{outboxId ? 'Choose which saved workout should receive the recovered content. Review it before retrying the save.' : session.entry.reason === 'offline-conflict' ? 'This day already has a saved workout. Choose the one that should receive what you logged offline, then review it before saving.' : 'There is more than one saved workout for this date.'}</Text>
      {session.entry.ids.map((id) => <Button key={id} label={session.records?.find((row) => row.id === id)?.title || 'Open workout'} variant="secondary" onPress={() => { void session.selectLog(id).then((target) => { if (target) router.setParams({ logId: target.logId, outboxId: target.outboxId ?? '' }); }); }} />)}
      {session.error ? <Text variant="bodySm" tone="destructive" accessibilityLiveRegion="polite">{session.error}</Text> : null}
    </View> : <View style={{ gap: spacing.base }}><Text variant="h1">Couldn’t open this workout</Text><Text variant="bodySm" tone="muted">{session.entry.reason === 'missing-log' ? 'This workout is missing or no longer available to your account. Choose a record from Training History.' : session.entry.reason === 'draft-unreadable' ? 'Your saved local workout could not be read. Retry without replacing it.' : session.entry.reason === 'needs-connection' ? 'Today’s workout is already saved. Connect to the internet to open it.' : 'Workout data is unavailable. Your saved work has not been replaced.'}</Text><Button label="Retry loading workout" onPress={session.retry} /><Button label="Back to history" variant="secondary" onPress={() => router.replace('/(app)/logs')} /></View>}
  </Screen>;

  if (session.legacyText !== undefined) return <Screen><Button label="Close workout" variant="ghost" onPress={() => router.back()} /><Text variant="h1">{state.title}</Text><Card><Text>{session.legacyText}</Text><Text variant="bodySm" tone="muted">This historical note is preserved in Training history. Structured set editing is unavailable for this note.</Text></Card></Screen>;

  if (review) return <Screen><WorkoutSummary result={result} syncStatus={!submittedReview || status === 'idle' ? 'review' : status} receiptRevision={receiptRevision} error={session.error} onEdit={() => { activity.resume(); setReview(false); }} onSave={() => void save()} onDone={() => router.back()} /></Screen>;
  const dock = <RestDock prescribedSeconds={prescription?.restSeconds} preference={rest.preference} onPreferenceChange={rest.change} preferenceError={rest.error} />;
  return <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <Screen archetype={inlineFooter ? 'child' : 'editor'} footerHeight={inlineFooter ? 0 : footerHeight}>
      <View style={{ gap: spacing.base }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm }}>
          <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Close workout logger" style={({ pressed }) => ({ minHeight: HIT_SLOP_MIN, minWidth: HIT_SLOP_MIN, justifyContent: 'center', alignItems: 'center', borderRadius: 999, backgroundColor: pressed ? colors.pressed : 'transparent' })}><X size={iconSize.lg} color={colors.foreground} /></Pressable>
          <View style={{ flex: 1, minWidth: 100 }}><Text variant="h2">{format(parseLocalDate(date), 'EEE d MMM')}</Text></View>
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: spacing.xs, ...(compactHeader ? { width: '100%' as const } : {}) }}>
          <Pressable ref={overviewTrigger} testID="workout-overview" accessibilityRole="button" accessibilityLabel="Open workout overview" onPress={() => setOverview(true)} style={({ pressed }) => ({ minHeight: HIT_SLOP_MIN, justifyContent: 'center', paddingHorizontal: spacing.sm, borderRadius: radius.sm, backgroundColor: pressed ? colors.primarySoft : 'transparent' })}><Text variant="bodySm" tone="primary">Overview</Text></Pressable>
          {state.exercises.length > 0 ? <Pressable testID="logger-finish-visible" accessibilityRole="button" accessibilityLabel="Finish workout" accessibilityHint="Review completed and incomplete sets before saving." onPress={finish} style={({ pressed }) => ({ minHeight: HIT_SLOP_MIN, justifyContent: 'center', paddingHorizontal: spacing.sm, borderRadius: radius.sm, backgroundColor: pressed ? colors.primarySoft : 'transparent' })}><Text variant="bodySm" tone="primary">Finish</Text></Pressable> : null}
          </View>
        </View>
        {localStatus ? <Text variant="bodySm" tone="muted" accessibilityLiveRegion="polite">{localStatus}</Text> : null}
        {state.isDirty && session.draftState === 'error' ? <Text variant="bodySm" tone="destructive">Couldn’t save. Keep this screen open and retry.</Text> : !state.isDirty && (status === 'queued' || status === 'blocked' || status === 'synced') ? <RecordStatus value={status} /> : null}
        <Pressable accessibilityRole="button" accessibilityLabel={'Edit session details. ' + (state.title || 'Untitled workout')} accessibilityState={{ expanded: sessionDetails }}
          onPress={() => { if (sessionDetails) Keyboard.dismiss(); setSessionDetails((open) => !open); }}
          style={({ pressed }) => ({ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: pressed ? colors.pressed : 'transparent' })}>
          <Text variant="bodySm" tone="muted" style={{ flex: 1 }}>{state.title || 'Untitled workout'}</Text>
          <Text variant="caption" tone="muted">{sessionDetails ? 'Close details' : 'Session details'}</Text>
          <DisclosureChevron expanded={sessionDetails} size={16} color={colors.mutedForeground} />
        </Pressable>
        <MotionReveal revision={sessionDetails ? 1 : 0}>
        {sessionDetails ? <View style={{ gap: spacing.base }}>
          <Input label="Workout title" value={state.title} onChangeText={(value) => edit({ type: 'SET_TITLE', payload: value })} />
          {session.plan?.days.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>{session.plan.days.map((entry) => <PlanDayButton key={entry.id} dayNumber={entry.day_number} focus={entry.focus} active={entry.day_number === state.selectedDay} onPress={() => chooseDay(entry.day_number)} />)}</ScrollView> : null}
        </View> : null}
        </MotionReveal>
        {current ? <>
          <Text variant="label" tone="muted">EXERCISE {index + 1} OF {state.exercises.length}</Text>
          <SwipeableSlide canPrev={index > 0} canNext={index < state.exercises.length - 1} onPrev={() => setIndex((value) => Math.max(0, value - 1))} onNext={() => setIndex((value) => Math.min(state.exercises.length - 1, value + 1))}>
            <ExerciseSlide exercise={current} prescription={prescription} targetReps={prescription?.reps} targetDuration={prescription?.duration} history={history}
              onUpdateSet={updateSet}
              onCompleteSet={completeSet}
              onToggleSet={toggleSet}
              onAddSet={addSet}
              onRemoveSet={removeSet}
              onRestoreSet={restoreSet}
              onContinue={continueWorkout}
              continueLabel={continueLabel}
              onSubstitute={substitute} />
          </SwipeableSlide>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: spacing.sm }}>
            <Button label="Previous exercise" icon={<ChevronLeft size={iconSize.sm} color={colors.primary} />} variant="ghost" disabled={index === 0} onPress={() => setIndex((value) => value - 1)} />
            <Button label="Next exercise" icon={<ChevronRight size={iconSize.sm} color={colors.primary} />} variant="ghost" disabled={index >= state.exercises.length - 1} onPress={() => setIndex((value) => value + 1)} />
          </View>
        </> : <Card style={{ gap: spacing.base }}><Text variant="bodySm" tone="muted">No assigned workout is available yet. Add an exercise to start your session.</Text><Button testID="workout-empty-add" label="Add your first exercise" onPress={() => setOverview(true)} /></Card>}
        {keyboardVisible ? <Button label="Done with keyboard" variant="secondary" onPress={Keyboard.dismiss} /> : null}
        {inlineFooter ? <View testID="workout-rest-footer" style={{ gap: spacing.sm }}>{dock}{session.error || localError ? <Text variant="bodySm" tone="destructive">{session.error ?? localError}</Text> : null}</View> : null}
      </View>
    </Screen>
    {!inlineFooter ? <WorkoutRestFooter onHeightChange={setFooterHeight}>{dock}{session.error || localError ? <Text variant="bodySm" tone="destructive">{session.error ?? localError}</Text> : null}</WorkoutRestFooter> : null}
    <WorkoutOverviewSheet visible={overview} exercises={state.exercises} activeIndex={index} onClose={() => setOverview(false)} onSelect={setIndex}
      onFinish={() => { setOverview(false); finish(); }} newExerciseName={newExercise} onNewExerciseNameChange={setNewExercise} onAddExercise={addExercise} exerciseSuggestions={exerciseSuggestions} returnFocusRef={overviewTrigger} />
  </KeyboardAvoidingView>;
}

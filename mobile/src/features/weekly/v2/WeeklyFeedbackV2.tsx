import { addDays, format } from '@/lib/date-fns';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { WEEKLY_STEPS, type WeeklyField } from '@/components/weekly/steps';
import { DesignScreen, PillButton, Skeleton, StateCard, SubpageHeading, Surface, Text } from '@/design';
import { useCoach } from '@/hooks/useCoach';
import { localDateString, parseLocalDate } from '@/lib/dates';
import { weeklyAnswer, type WeeklyCheckIn, type WeeklyFeedbackForm } from '@/lib/weekly-feedback';
import { reportingWindowLabel, weeklyObservationHint } from '../selectors';
import { useWeeklyFeedbackController } from '../useWeeklyFeedbackController';
import { WeeklyAnswersSheet, WeeklyFooter, WeeklyLanding, WeeklyReview, WeeklySent, WeeklyStep, type WeeklyReviewSection } from './WeeklyViews';

/** Every step's questions with their answers (units as v1's history); `answeredOnly` drops blank ones. */
export function weeklySections(answers: WeeklyCheckIn | WeeklyFeedbackForm, answeredOnly: boolean): WeeklyReviewSection[] {
  return WEEKLY_STEPS.map((section, step) => ({
    step,
    title: section.title,
    rows: section.fields.map((field) => {
      const value = weeklyAnswer(answers, field.key)?.trim();
      return { question: field.label, answer: value ? (field.unit ? `${value} ${field.unit}` : value) : null };
    }).filter((row) => !answeredOnly || row.answer !== null),
  })).filter((section) => section.rows.length > 0);
}

export function weekLabel(entry: Pick<WeeklyCheckIn, 'week_start_date' | 'created_at'>): string {
  if (entry.week_start_date) return reportingWindowLabel({ from: entry.week_start_date, to: localDateString(addDays(parseLocalDate(entry.week_start_date), 6)) });
  return entry.created_at ? format(new Date(entry.created_at), 'd MMM yyyy') : 'Date unavailable';
}

/** v1's StatusPill copy. */
const DRAFT_STATUS = { idle: null, saving: 'Saving…', saved: 'Draft saved on this device.', error: 'Couldn’t save' } as const;

/** Weekly feedback in the new design over `useWeeklyFeedbackController` (Phase 5a). Dialogs and recovery keep v1's copy. */
export function WeeklyFeedbackV2() {
  const router = useRouter();
  const c = useWeeklyFeedbackController();
  const { data: coach } = useCoach();
  const coachName = coach?.kind === 'assigned' ? coach.coach.full_name?.trim().split(/\s+/)[0] || null : null;
  const [reviewing, setReviewing] = useState(false);
  const [fromReview, setFromReview] = useState(false);
  const [openWeek, setOpenWeek] = useState<string | null>(null);
  const back = () => router.back();
  const last = WEEKLY_STEPS.length - 1;

  if (c.submitted) {
    return (
      <DesignScreen>
        <WeeklySent coachName={coachName} weekLabel={c.report.label} onDone={back}
          onMeasurements={() => router.replace('/(app)/measurements')} onPhotos={() => router.replace('/(app)/media')} />
      </DesignScreen>
    );
  }
  if (c.isLoading || !c.restored || Boolean(c.user?.id && !c.ownsCurrentForm)) {
    return (
      <DesignScreen>
        <SubpageHeading kicker="COACHING" title="Weekly feedback" onBack={back} />
        <View testID="progress-skeleton" accessible accessibilityRole="progressbar" accessibilityLabel="Loading weekly check-in" accessibilityState={{ busy: true }} style={{ gap: 12 }}>
          <Skeleton height={58} /><Skeleton height={220} radius="list" />
        </View>
      </DesignScreen>
    );
  }
  if (c.conflictingReport) {
    const conflict = c.conflictingReport;
    return (
      <DesignScreen>
        <SubpageHeading kicker="COACHING" title="Review saved draft" onBack={back} />
        <Surface variant="raised" style={{ padding: 18, gap: 10 }}>
          <Text>A report for this reporting week was already submitted. This draft has different answers, so sending it again is paused. Your saved answers have been kept.</Text>
          <Text tone="muted">{c.report.label}</Text>
          {c.inferredReportDate ? <Text tone="muted">This older draft did not store its original reporting dates. Review the displayed week; your answers are unchanged.</Text> : null}
          <PillButton label="Keep draft and exit" variant="secondary" onPress={back} />
          <PillButton label="Discard saved draft" variant="secondary" onPress={c.discardConflictingDraft} />
          {c.draftStatus === 'error' ? <>
            <Text tone="danger">Newer answers could not be saved on this device. Keep this screen open and retry saving the draft.</Text>
            <PillButton label="Retry saving draft" onPress={() => void c.saveCurrentDraft()} />
          </> : null}
          {c.exitError ? <Text tone="danger" accessibilityRole="alert">{c.exitError}</Text> : null}
        </Surface>
        <WeeklyAnswersBlock title="Saved draft answers" sections={weeklySections(c.form, true)} />
        <WeeklyAnswersBlock title="Submitted answers" sections={weeklySections(conflict.form, true)} />
      </DesignScreen>
    );
  }
  if (c.submissionCommitted) {
    return (
      <DesignScreen footer={<PillButton label={c.submitting ? 'Removing saved draft…' : 'Retry'} disabled={c.submitting} onPress={() => void c.retryCleanup()} />}>
        <SubpageHeading kicker="COACHING" title="Check-in sent" onBack={back} />
        <Text tone="danger" accessibilityRole="alert" accessibilityLiveRegion="polite">
          {c.exitError ?? c.submitError ?? 'We couldn’t remove the saved draft from this device. Retrying won’t send it again.'}
        </Text>
      </DesignScreen>
    );
  }

  const history = c.history ?? [];
  if (!c.started) {
    const week = history.find((entry) => entry.id === openWeek);
    return (
      <DesignScreen>
        <WeeklyLanding coachName={coachName} reportLabel={c.report.label} history={c.isError ? 'error' : 'ready'}
          weeks={history.map((entry) => ({ id: entry.id, label: weekLabel(entry), detail: `Shared with ${coachName ?? 'your coach'}` }))}
          onStart={() => { setReviewing(false); setFromReview(false); c.start(); }} onOpenWeek={setOpenWeek} onRetryHistory={() => void c.refetch()} onBack={back} />
        <WeeklyAnswersSheet week={week ? { label: weekLabel(week), sections: weeklySections(week, true) } : null} onClose={() => setOpenWeek(null)} />
      </DesignScreen>
    );
  }

  const notices = (
    <>
      {c.inferredReportDate ? <Text tone="muted" style={{ marginBottom: 12 }}>This older draft did not store its original reporting dates. Review the displayed week before submitting; your answers are unchanged.</Text> : null}
      {!c.historyReady ? <StateCard kind="local" icon="clipboard" title="Check submitted reports before sending" message="You can keep editing. Retry history before sending to avoid submitting this report twice." actionLabel="Retry submitted history" onAction={() => void c.refetch()} /> : null}
      {c.dailyRecordsError ? <StateCard kind="local" icon="clipboard" title="Daily records couldn’t refresh" message="Your answers are still here. Review them or retry your daily records." actionLabel="Try again" onAction={() => void c.retryDailyRecords()} /> : null}
    </>
  );
  const errorText = c.submitError ?? c.exitError ?? null;

  if (reviewing) {
    return (
      <DesignScreen scrollRef={c.scrollRef}>
        <WeeklyReview sections={weeklySections(c.form, false)} sending={c.submitting} error={errorText} notices={notices}
          onBack={() => { setReviewing(false); c.moveToStep(last); }}
          onEdit={(step) => { setReviewing(false); setFromReview(true); c.moveToStep(step); }}
          onSend={() => void c.submit()} />
      </DesignScreen>
    );
  }

  const current = WEEKLY_STEPS[c.step];
  // Back skips validation, so it also drops the shortcut: the edited step is checked again on the way forward.
  const toReview = () => { if (c.validateCurrentStep()) { setFromReview(false); setReviewing(true); } };
  const hint = (field: WeeklyField) => field.type === 'scale' || field.prefill ? weeklyObservationHint(c.report, field.key) : undefined;
  return (
    <DesignScreen scrollRef={c.scrollRef} footer={(
      <WeeklyFooter status={DRAFT_STATUS[c.draftStatus]} backLabel={c.step > 0 ? 'Back' : null} onBack={() => { setFromReview(false); c.moveToStep(c.step - 1); }}
        primaryLabel={c.step === last ? 'Review answers' : 'Continue'} onPrimary={c.step === last ? toReview : c.continueForward} />
    )}>
      <WeeklyStep step={c.step} total={WEEKLY_STEPS.length} title={current.title} fields={current.fields} form={c.form} errors={c.errors}
        hint={hint} onChange={c.updateField} onClose={back} notices={notices} backToReview={fromReview ? toReview : null}
        errorSummaryRef={c.errorSummaryRef} stepTitleRef={c.stepTitleRef} />
      {errorText ? <Text tone="danger" accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ marginTop: 16 }}>{errorText}</Text> : null}
    </DesignScreen>
  );
}

function WeeklyAnswersBlock({ title, sections }: { title: string; sections: WeeklyReviewSection[] }) {
  return (
    <Surface variant="raised" style={{ padding: 18, gap: 8, marginTop: 12 }}>
      <Text variant="list">{title}</Text>
      {sections.flatMap((section) => section.rows.map((row) => (
        <View key={`${section.step}:${row.question}`}>
          <Text tone="muted">{row.question}</Text>
          <Text selectable>{row.answer ?? ''}</Text>
        </View>
      )))}
    </Surface>
  );
}

import { addDays, format } from '@/lib/date-fns';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useFocusEffect, useNavigation, usePreventRemove } from 'expo-router/react-navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, AppState, KeyboardAvoidingView, Platform, Pressable, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { DesignScreen, PillButton, ProgressTrack, Skeleton, StateCard, Text } from '@/design';
import { resolveProgramStatus } from '@/features/program/program-status';
import { findPreviousCheckIn } from '@/hooks/useCheckInMutation';
import { useAuth } from '@/contexts/AuthContext';
import { HealthImportV2 } from '@/features/health/v2/HealthImportV2';
import { useUserProfile } from '@/hooks/usePlans';
import { useMotion } from '@/theme';
import { validateCheckIn } from '@/lib/checkin-validation';
import { isDateKeyStrict, localDateString, parseLocalDate } from '@/lib/dates';
import { registerCheckInExitGuard } from '../checkInExitGuard';
import { fromRow, prefillFrom, type FormState } from '../model';
import { useCheckInEditor } from '../useCheckInEditor';
import { CHECK_IN_NUMBERS, firstUnanswered, V2_OPTIONAL, visibleQuestions, type ChoiceQuestion, type NumberRow } from './checkin-questions';
import { Link, RecordedSummary } from './CheckInHubView';
import { CheckInReview, type ReviewTarget } from './CheckInReview';
import { NumberSheet } from './NumberSheet';
import { NumbersCard } from './NumbersCard';
import { QuestionCard } from './QuestionCard';
import { useNumbersFromMeals } from './useNumbersFromMeals';

const CONFIRM_MS = 400;
const ENCOURAGEMENT = ['A quick honest check-in is enough.', 'Notice what is true today.', 'Consistency builds a clearer picture.'];
const DRAFT_PROBLEM = 'Changes could not be saved on this device. Retry to stay safe, or discard this draft deliberately.';
const numbersComplete = (form: FormState) => CHECK_IN_NUMBERS.every((row) => row.macro || form[row.id] !== null);

/**
 * Decision 15: the full-screen, one-question-at-a-time check-in (inventory §1.4), over the same
 * useCheckInEditor as v1: drafts, the outbox, receipts, blocked delivery and the leave guard all behave the same.
 */
export function CheckInFlowV2() {
  const { user } = useAuth();
  const params = useLocalSearchParams<{ date?: string | string[]; edit?: string; meals?: string }>();
  const router = useRouter();
  const navigation = useNavigation();
  const today = localDateString();
  const requested = params.date;
  const dateProblem = requested !== undefined && (typeof requested !== 'string' || !isDateKeyStrict(requested))
    ? 'This reporting date is not valid. Use a calendar date written as YYYY-MM-DD.'
    : typeof requested === 'string' && requested > today ? 'Future days are not available. A check-in records a day you have lived.' : null;
  const initialDate = useRef(typeof requested === 'string' && !dateProblem ? requested : today).current;
  const editor = useCheckInEditor(initialDate, { optional: V2_OPTIONAL });
  const editorRef = useRef(editor);
  editorRef.current = editor;
  const profile = useUserProfile();
  const { reduced } = useMotion();
  const program = resolveProgramStatus({
    today, startDate: profile.data?.package_start_date,
    checkInDates: [...(editor.checkIns?.map((row) => row.date) ?? []), ...(editor.receipt?.status === 'synced' ? [editor.receipt.date] : [])],
    pendingDates: editor.localRecords?.map((row) => row.date) ?? [],
    ready: profile.data !== undefined && profile.data !== null && !profile.isError && editor.checkIns !== undefined && !editor.historyIsStale && editor.loadState === 'ready',
  });

  const [editing, setEditing] = useState(params.edit === '1');
  const [step, setStep] = useState(0);
  const [confirming, setConfirming] = useState<ChoiceQuestion['id'] | null>(null);
  const [sheet, setSheet] = useState<NumberRow['id'] | null>(null);
  const [showMacros, setShowMacros] = useState(false);
  const [problem, setProblem] = useState<{ message: string; retry: 'exit' | 'submit' | 'draft' } | null>(null);
  const [justSubmitted, setJustSubmitted] = useState(false);
  const [ignoredParam, setIgnoredParam] = useState<typeof requested | null>(null);
  const [discarding, setDiscarding] = useState(false);
  /** The day whose step was chosen. Until then `step` is still that of the day before. */
  const [placed, setPlaced] = useState<string | null>(null);
  const pendingExit = useRef<(() => void) | null>(null);
  const returnToReview = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; if (timer.current) clearTimeout(timer.current); }; }, []);

  const questions = useMemo(() => visibleQuestions(editor.form), [editor.form]);
  const numbersIndex = questions.length;
  const reviewIndex = questions.length + 1;
  const showReceipt = !!editor.receipt && !editing && !editor.hasEdits && editor.deliveryState !== 'blocked';
  const previous = useMemo(() => findPreviousCheckIn(editor.checkIns, editor.date), [editor.checkIns, editor.date]);
  const last = useMemo(() => (previous ? fromRow(previous) : null), [previous]);

  // Where the flow opens, once per loaded day: review for an edit or a blocked record, the first unanswered
  // step for a draft, otherwise the first question.
  useEffect(() => {
    if (editor.loadState !== 'ready' || placed === editor.date) return;
    setPlaced(editor.date);
    const form = editor.form;
    const count = visibleQuestions(form).length;
    const resume = firstUnanswered(form);
    setStep(params.edit === '1' || editor.deliveryState === 'blocked' || (editor.receipt && editor.hasEdits) ? count + 1
      : editor.hasEdits ? (resume === count && numbersComplete(form) ? count + 1 : resume) : 0);
  }, [editor.loadState, editor.date, editor.form, editor.deliveryState, editor.receipt, editor.hasEdits, params.edit, placed]);
  // `?meals=1`: Nutrition offered to add the day's meals to this check-in; `?meals=replace`: to put them in place of its numbers. It leaves the
  // address once that was done, or the check-in was sent without.
  const { fromMeals, offer, touch, beforeSending, startAgain: forgetMeals } = useNumbersFromMeals(editor, {
    isOpen: placed === editor.date && step === numbersIndex && !showReceipt, asked: params.meals === '1' ? 'add' : params.meals === 'replace' ? 'replace' : null, onDone: useCallback(() => router.setParams({ meals: undefined }), [router]),
  });

  const flush = useCallback(async () => {
    if (editorRef.current.loadState !== 'ready') return true;
    const saved = await editorRef.current.flushDraft();
    if (mounted.current && !saved) setProblem({ message: DRAFT_PROBLEM, retry: 'draft' });
    return saved;
  }, []);
  const exit = useCallback(async (action: () => void) => {
    if (editorRef.current.loadState !== 'ready') { action(); return true; }
    if (!await editorRef.current.flushDraft()) {
      if (mounted.current) { pendingExit.current = action; setProblem({ message: DRAFT_PROBLEM, retry: 'exit' }); }
      return false;
    }
    pendingExit.current = null;
    if (mounted.current) setProblem(null);
    action();
    return true;
  }, []);

  usePreventRemove(editor.loadState === 'ready' && !showReceipt, ({ data }) => { void exit(() => navigation.dispatch(data.action)); });
  useFocusEffect(useCallback(() => {
    void editorRef.current.refreshDelivery();
    if (editor.loadState !== 'ready') return;
    const unregister = registerCheckInExitGuard((replay) => exit(replay));
    return () => { unregister(); void flush(); };
  }, [editor.loadState, exit, flush]));
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => { if (state !== 'active') void flush(); });
    return () => subscription.remove();
  }, [flush]);

  // Switching days keeps this draft safe first; the flow then re-places itself on the new day.
  const changeDate = useCallback((date: string, edit: boolean) => {
    void editorRef.current.requestDateChange(date).then((changed) => {
      if (!mounted.current) return;
      if (changed) { setPlaced(null); setEditing(edit); setJustSubmitted(false); setProblem(null); }
      else setProblem({ message: 'This day is still open because the draft could not be saved. Retry before changing dates.', retry: 'draft' });
    });
  }, []);
  // A new date while open (a notification or a link).
  const previousParam = useRef(requested);
  useEffect(() => {
    if (requested === previousParam.current || editor.loadState !== 'ready') return;
    previousParam.current = requested;
    if (dateProblem || typeof requested !== 'string') return;
    changeDate(requested, params.edit === '1');
  }, [requested, dateProblem, editor.loadState, params.edit, changeDate]);

  const stopConfirm = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; setConfirming(null); };
  const back = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    returnToReview.current = false;
    setConfirming(null);
    setStep((current) => Math.max(0, current - 1));
  }, []);
  // From a review chip, leave without answering again: an untouched older value stays as it was (Ruling 1).
  const backToReview = () => {
    stopConfirm();
    returnToReview.current = false;
    setStep(visibleQuestions(editorRef.current.form).length + 1);
  };
  const swipeBack = useMemo(() => Gesture.Pan().runOnJS(true).activeOffsetX(20).failOffsetY([-15, 15])
    .onEnd((event) => { if (event.translationX > 70) back(); }), [back]);

  const choose = (id: ChoiceQuestion['id'], value: number | string) => {
    editor.setField(id, value as never);
    if (timer.current) clearTimeout(timer.current);
    setConfirming(id);
    timer.current = setTimeout(() => {
      if (!mounted.current) return;
      setConfirming(null);
      const form = editorRef.current.form;
      const list = visibleQuestions(form);
      const resume = firstUnanswered(form);
      if (returnToReview.current) {
        if (resume < list.length) { setStep(resume); return; }
        returnToReview.current = false;
        setStep(list.length + (numbersComplete(form) ? 1 : 0));
        return;
      }
      setStep(list.findIndex((question) => question.id === id) + 1);
    }, CONFIRM_MS);
  };

  const sameAsLast = previous ? () => {
    const prefill = prefillFrom(previous);
    editor.updateForm((form) => {
      const next = { ...form };
      for (const row of CHECK_IN_NUMBERS) {
        const value = prefill[row.id];
        if (next[row.id] === null && typeof value === 'number') next[row.id] = value;
      }
      return next;
    });
    setStep(reviewIndex);
  } : null;
  const continueNumbers = () => {
    const form = editorRef.current.form;
    const missing = CHECK_IN_NUMBERS.find((row) => !row.macro && form[row.id] === null);
    const errors = validateCheckIn(form, V2_OPTIONAL).errors;
    const invalid = missing ?? CHECK_IN_NUMBERS.find((row) => errors[row.id]);
    if (invalid) { setSheet(invalid.id); return; }
    returnToReview.current = false;
    setStep(reviewIndex);
  };
  const jump = (target: ReviewTarget) => {
    stopConfirm();
    returnToReview.current = true;
    setStep(target === 'numbers' ? numbersIndex : questions.findIndex((question) => question.id === target));
  };

  const submit = async () => {
    const scope = editorRef.current.getSnapshot;
    beforeSending();
    const result = await editorRef.current.submit();
    if (!mounted.current || editorRef.current.getSnapshot !== scope) return;
    if (result === 'storage-error') setProblem({ message: 'Your check-in could not be saved on this device. Your answers are still here. Retry saving.', retry: 'submit' });
    if (result === 'invalid') {
      AccessibilityInfo.announceForAccessibility('Please answer the highlighted question.');
      const form = editorRef.current.getSnapshot();
      const errors = validateCheckIn(form, V2_OPTIONAL).errors;
      const question = visibleQuestions(form).findIndex((entry) => errors[entry.id]);
      if (question >= 0) { returnToReview.current = true; setStep(question); return; }
      const row = CHECK_IN_NUMBERS.find((entry) => errors[entry.id]);
      setStep(numbersIndex);
      if (row) setSheet(row.id);
    }
    if (result === 'queued' || result === 'synced') {
      setProblem(null);
      setEditing(false);
      setJustSubmitted(true);
      AccessibilityInfo.announceForAccessibility(result === 'synced' ? 'Check-in saved and synced.' : 'Check-in saved on this device. Waiting to sync.');
    }
  };
  const retryProblem = () => {
    if (problem?.retry === 'exit' && pendingExit.current) void exit(pendingExit.current);
    else if (problem?.retry === 'submit') void submit();
    else void flush().then((saved) => { if (saved && mounted.current) setProblem(null); });
  };
  const discard = async () => {
    setDiscarding(true);
    try {
      if (!await editorRef.current.discardDraft() || !mounted.current) return;
      setProblem(null);
      forgetMeals();
      const action = pendingExit.current;
      pendingExit.current = null;
      if (action) action();
      else { setPlaced(null); setEditing(false); }
    } finally { if (mounted.current) setDiscarding(false); }
  };
  const startAgain = () => Alert.alert('Start again?', 'This clears the answers saved on this device for this day.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Start again', style: 'destructive', onPress: () => { void discard(); } },
  ]);
  const close = () => { void exit(() => (router.canGoBack() ? router.back() : router.replace('/(app)/(tabs)/check-in'))); };

  const dateLabel = format(parseLocalDate(editor.date), 'EEEE, d MMMM');
  const closeBar = (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, marginBottom: 4 }}>
      <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Close check-in" testID="checkin-close" hitSlop={4} style={{ minHeight: 44, minWidth: 44, justifyContent: 'center' }}>
        <Text variant="bodyStrong" tone="brandInk">Close</Text>
      </Pressable>
      <Text tone="muted" style={{ flex: 1, textAlign: 'center', marginRight: 44 }}>{dateLabel}</Text>
    </View>
  );

  if (dateProblem && ignoredParam !== requested) {
    return (
      <DesignScreen>
        {closeBar}
        <StateCard kind="local" icon="calendar" title="Choose a reporting day" message={dateProblem} actionLabel="Return to today"
          onAction={() => { setIgnoredParam(requested); router.setParams({ date: undefined }); changeDate(today, false); }} />
      </DesignScreen>
    );
  }
  if (editor.loadState === 'loading') return <DesignScreen>{closeBar}<Skeleton height={430} /></DesignScreen>;
  if (editor.loadState === 'error') {
    return (
      <DesignScreen>
        {closeBar}
        <StateCard kind="local" icon="clock" title="Your record needs recovery" message={editor.recoveryMessage ?? undefined} actionLabel="Retry" onAction={editor.retryLoad} />
        {editor.canStartLocal ? <PillButton label="Start a local record for this day" variant="secondary" onPress={editor.startLocalDraft} /> : null}
        {editor.localRecords?.length ? <Link label="Choose a saved day" onPress={() => router.replace('/(app)/(tabs)/check-in')} /> : null}
      </DesignScreen>
    );
  }

  const problemCard = problem || editor.draftState === 'error' ? (
    <View style={{ marginTop: 12 }}>
      <StateCard kind="local" icon="clock" title="Not saved yet" message={problem?.message ?? DRAFT_PROBLEM} actionLabel="Retry saving" onAction={retryProblem} />
      <Link label={discarding ? 'Discarding…' : 'Discard draft'} onPress={() => { if (!discarding && !editor.isSubmitting) void discard(); }} />
    </View>
  ) : null;

  if (showReceipt && editor.receipt) {
    const recorded = new Set([...(editor.checkIns?.map((row) => row.date) ?? []), ...(editor.localRecords?.map((row) => row.date) ?? []), editor.date]);
    const monday = parseLocalDate(today);
    monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
    const week = editor.date === today ? Array.from({ length: 7 }, (_, index) => {
      const date = addDays(monday, index);
      const key = format(date, 'yyyy-MM-dd');
      return { letter: format(date, 'EEEEE'), date: date.getDate(), done: recorded.has(key), today: key === today };
    }) : null;
    const dayNumber = editor.date === today && program.kind === 'active' ? program.day : null;
    return (
      <DesignScreen>
        {closeBar}
        <RecordedSummary
          title={editor.date !== today ? `${dateLabel} is recorded.` : justSubmitted && dayNumber ? `Day ${dayNumber} recorded` : 'Today is recorded.'}
          message={editor.receipt.status === 'queued' ? 'Saved on this device. It sends when you’re back online.' : justSubmitted ? 'A clear picture of today, saved.' : 'Your check-in is ready for your coach.'}
          dayNumber={dayNumber}
          week={week}
          blocked={null}
          celebrate={justSubmitted && !reduced}
        >
          <PillButton label="Back to Home" onPress={() => router.navigate('/(app)/(tabs)')} />
          {editor.date === today ? <PillButton label="Start today’s session" variant="secondary" onPress={() => router.navigate({ pathname: '/(app)/(tabs)/plans', params: { view: 'plan' } })} /> : null}
          <Link label={editor.date === today ? 'Edit today’s check-in' : 'Edit this check-in'} onPress={() => { setEditing(true); setJustSubmitted(false); setStep(reviewIndex); }} />
        </RecordedSummary>
        {editor.recoveryMessage ? <Text accessibilityRole="alert" style={{ marginTop: 12 }}>{editor.recoveryMessage}</Text> : null}
      </DesignScreen>
    );
  }

  const isReview = step >= reviewIndex;
  const question = step < numbersIndex ? questions[step] : undefined;
  const primaryLabel = editor.existing || editor.receipt ? 'Save changes' : program.kind === 'not-started' ? 'Save check-in & start Day 1' : editor.date === today ? 'Submit check-in' : 'Submit for this day';
  const blockedCopy = editor.failure?.kind === 'auth' ? 'Your session needs to be refreshed. Retry to sign in again and send the preserved record.'
    : editor.failure?.kind === 'permission' ? 'This account does not currently have permission to sync the record. Your values are preserved. Retry after access is restored.'
      : editor.failure?.kind === 'conflict' ? 'Another record conflicts with this save. Your values are preserved. Review the selected date before retrying.'
        : 'This record needs a correction before it can sync. Review the values and retry.';
  const footer = isReview ? (
    <View style={{ gap: 6 }}>
      <PillButton label={primaryLabel} onPress={() => { void submit(); }} disabled={editor.isSubmitting || discarding} testID="checkin-save" />
      <Text tone="muted" style={{ textAlign: 'center' }}>{editor.draftState === 'saved' || editor.draftState === 'writing' ? 'Saved on this device' : editor.receipt?.status === 'synced' ? 'Synced' : ' '}</Text>
    </View>
  ) : undefined;
  const sheetRow = CHECK_IN_NUMBERS.find((row) => row.id === sheet) ?? null;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <DesignScreen footer={footer}>
        {closeBar}
        {editor.date !== today ? (
          <View style={{ alignItems: 'center', marginBottom: 8 }}>
            <Text tone="muted">{editor.existing ? 'Editing a past record.' : 'Recording a past day.'}</Text>
            <Link label="Return to today" onPress={() => changeDate(today, false)} />
          </View>
        ) : null}
        {!isReview ? (
          <View style={{ marginBottom: 8 }}>
            <Text tone="muted" style={{ textAlign: 'center', marginBottom: 12 }}>{ENCOURAGEMENT[step % 3]}</Text>
            <Text variant="bodyStrong" style={{ textAlign: 'right', fontWeight: '700' }}>{`${step + 1} of ${questions.length + 1}`}</Text>
            <View style={{ marginTop: 8 }}><ProgressTrack value={(step + 1) / (questions.length + 1)} accessibilityLabel={`Step ${step + 1} of ${questions.length + 1}`} /></View>
          </View>
        ) : null}
        <GestureDetector gesture={swipeBack}>
          <View>
            {question ? <QuestionCard key={question.id} question={question} value={editor.form[question.id]} confirming={confirming === question.id} onChoose={(value) => choose(question.id, value)} />
              : !isReview ? (
                <NumbersCard
                  form={editor.form}
                  last={last ?? {}}
                  fromMeals={fromMeals}
                  mealsOffer={offer}
                  showMacros={showMacros}
                  onShowMacros={() => setShowMacros(true)}
                  onOpen={setSheet}
                  onSameAsLast={sameAsLast}
                  onContinue={continueNumbers}
                />
              ) : (
                <CheckInReview form={editor.form} onJump={jump} onNote={(notes) => editor.setField('notes', notes)} />
              )}
          </View>
        </GestureDetector>
        {!isReview && step === numbersIndex && user?.id ? (
          <HealthImportV2 key={`${user.id}:${editor.date}`} editor={editor} accountId={user.id} beforeOpen={() => true} onApplied={() => undefined} disabled={editor.isSubmitting || discarding} />
        ) : null}
        {!isReview && returnToReview.current ? <Link label="Back to review" onPress={backToReview} />
          : step > 0 ? <Link label="Back" onPress={back} />
            : editor.hasEdits && !editor.receipt ? <Link label="Start again" onPress={startAgain} /> : null}
        {editor.deliveryState === 'blocked' && isReview ? (
          <View style={{ marginTop: 12 }}>
            <StateCard kind="local" icon="bell" title="Not sent yet" message={blockedCopy} actionLabel="Retry sync" onAction={() => { void submit(); }} />
          </View>
        ) : null}
        {problemCard}
        {editor.recoveryMessage && !problem ? <Text accessibilityRole="alert" style={{ marginTop: 12 }}>{editor.recoveryMessage}</Text> : null}
      </DesignScreen>
      <NumberSheet
        row={sheetRow}
        value={sheetRow ? editor.form[sheetRow.id] : null}
        last={sheetRow && last ? last[sheetRow.id] : null}
        onUse={(value) => { if (sheetRow) { editor.setField(sheetRow.id, value); touch(sheetRow.id); } setSheet(null); }}
        onClose={() => setSheet(null)}
      />
    </KeyboardAvoidingView>
  );
}

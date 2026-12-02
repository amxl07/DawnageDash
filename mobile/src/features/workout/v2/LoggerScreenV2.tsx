import { useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Linking, Pressable, View } from 'react-native';

import { useRestTimer } from '@/components/logger/useRestTimer';
import { DesignScreen, Icon, PillButton, Skeleton, StateCard, Surface, Text, useDesignTheme } from '@/design';
import { useUserProfile } from '@/hooks/usePlans';
import type { SetEffort } from '@/lib/workout-content';
import { parseWorkoutContent } from '@/lib/workout-content';
import { useLoggerController, type LoggerScope } from '../useLoggerController';
import { reviewWorkout } from '../workout-review';
import type { WorkoutExercise, WorkoutSet } from '../workoutReducer';
import { normalizeExerciseName, type HistoricalExercise } from '../workoutSuggestions';
import { LoggerReview, LoggerSaved, LoggerSummary } from './LoggerFinish';
import { elapsedSeconds, formatClock, lastTimeText, setViews, targetText, type LoggerSetView } from './loggerModel';
import { AddExerciseSheet, NotesSheet, OptionsSheet, OverviewSheet, PlatesSheet, ReplaceSheet } from './LoggerSheets';
import { LoggerDock, LoggerView, type LoggerDockProps, type SetField } from './LoggerView';
import { SetEditorSheet } from './SetEditorSheet';

const ADVANCE_MS = 650;
const UNDO_MS = 5000;
type Sheet = 'add' | 'notes' | 'plates' | 'options' | 'replace' | null;

function Close({ onPress, label = 'Close workout' }: { onPress: () => void; label?: string }) {
  const { colors, shadow } = useDesignTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.raised, boxShadow: shadow.raised, marginBottom: 20 }}>
      <Icon name="close" size={20} />
    </Pressable>
  );
}

function Page({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  return <DesignScreen><Close onPress={onClose} />{children}</DesignScreen>;
}

/** The route's own notices (bad date, signed out) in the new design. Copy as v1. */
export function LoggerNoticeV2({ title, message, actionLabel, onAction }: { title: string; message?: string; actionLabel?: string; onAction?: () => void }) {
  return <DesignScreen><StateCard icon="training" title={title} message={message} actionLabel={actionLabel} onAction={onAction} kind="local" /></DesignScreen>;
}

const totalOf = (exercise: WorkoutExercise) => ({ name: exercise.name, done: exercise.sets.filter((set) => set.completed).length, total: exercise.sets.length });
const valueOf = (text: string) => (text.trim() && Number.isFinite(Number(text)) ? Number(text) : null);
const setDetail = (exercise: WorkoutExercise, set: WorkoutSet) => exercise.tracking === 'duration' ? `${set.duration} s`
  : `${set.weight.trim() ? `${set.weight.trim()} kg` : 'BW'} × ${set.reps}`;

/** Decision 6 over `useLoggerController`: the same session, dialogs and saves as v1, in the new design (Phase 4c). */
export function LoggerScreenV2(scope: LoggerScope) {
  const router = useRouter();
  const c = useLoggerController(scope);
  const { session, state, edit, status, index, setIndex, current, prescription, history } = c;
  const timer = useRestTimer();
  const { data: profile } = useUserProfile();
  const [now, setNow] = useState(() => Date.now());
  const [sheet, setSheet] = useState<Sheet>(null);
  const [editing, setEditing] = useState<{ setId: string; field: SetField } | null>(null);
  const [removed, setRemoved] = useState<{ set: WorkoutSet; position: number; exerciseIndex: number } | null>(null);
  const [lastCompleted, setLastCompleted] = useState<{ exerciseIndex: number; setId: string } | null>(null);
  const [timing, setTiming] = useState<{ setId: string; startedAt: number } | null>(null);
  const [stage, setStage] = useState<'review' | 'summary'>('review');
  const advance = useRef<ReturnType<typeof setTimeout> | null>(null);
  const undo = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navigated = useRef(false);
  const startedAt = state.session.startedAt;

  useEffect(() => {
    if ((!startedAt && !timing) || c.review) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [startedAt, timing, c.review]);
  useEffect(() => () => { if (advance.current) clearTimeout(advance.current); if (undo.current) clearTimeout(undo.current); }, []);

  // A synced save opens the saved workout (Phase 3's summary); editing a saved log returns to where it was opened.
  const savedId = state.existingLogId;
  const synced = c.review && c.submittedReview && status === 'synced' && !state.isDirty && !session.error && Boolean(savedId);
  useEffect(() => {
    if (!synced || navigated.current || !savedId) return;
    navigated.current = true;
    if (scope.logId) router.back();
    else router.replace({ pathname: '/(app)/workout-summary', params: { logId: savedId } });
  }, [synced, savedId, scope.logId, router]);

  const close = () => router.back();
  if (session.recovery) {
    const recovery = session.recovery;
    return (
      <Page onClose={close}>
        <Text variant="headline" accessibilityRole="header">Recover saved versions</Text>
        <Text tone="muted" style={{ marginVertical: 12 }}>These versions are saved on this device. Retry the earlier version first, then the later version for the selected workout. Your newer edits stay open separately.</Text>
        <RecoveryBody recovery={recovery} sending={status === 'sending'} error={session.error}
          onRetry={(id) => { void session.recoverSavedVersions(id).then((target) => { if (target) router.setParams({ logId: target.logId, outboxId: target.outboxId ?? '' }); }); }}
          onReload={session.retry} />
      </Page>
    );
  }
  if (session.entry.kind !== 'ready') {
    const entry = session.entry;
    if (entry.kind === 'loading') return <Page onClose={close}><View style={{ gap: 12 }}><Skeleton height={120} /><Skeleton height={300} /></View></Page>;
    if (entry.kind === 'choose-log') {
      return (
        <Page onClose={close}>
          <Text variant="headline" accessibilityRole="header">Choose your workout</Text>
          <Text tone="muted" style={{ marginVertical: 12 }}>{scope.outboxId ? 'Choose which saved workout should receive the recovered content. Review it before retrying the save.' : entry.reason === 'offline-conflict' ? 'This day already has a saved workout. Choose the one that should receive what you logged offline, then review it before saving.' : 'There is more than one saved workout for this date.'}</Text>
          <View style={{ gap: 10 }}>
            {entry.ids.map((id) => <PillButton key={id} variant="secondary" label={session.records?.find((row) => row.id === id)?.title || 'Open workout'}
              onPress={() => { void session.selectLog(id).then((target) => { if (target) router.setParams({ logId: target.logId, outboxId: target.outboxId ?? '' }); }); }} />)}
          </View>
          {session.error ? <Text tone="danger" accessibilityLiveRegion="polite" style={{ marginTop: 12 }}>{session.error}</Text> : null}
        </Page>
      );
    }
    const message = entry.reason === 'missing-log' ? 'This workout is missing or no longer available to your account. Choose a record from Training History.'
      : entry.reason === 'draft-unreadable' ? 'Your saved local workout could not be read. Retry without replacing it.'
        : entry.reason === 'needs-connection' ? 'Today’s workout is already saved. Connect to the internet to open it.' : 'Workout data is unavailable. Your saved work has not been replaced.';
    return (
      <Page onClose={close}>
        <StateCard icon="training" title="Couldn’t open this workout" message={message} actionLabel="Retry loading workout" onAction={session.retry} />
        <PillButton label="Back to history" variant="secondary" onPress={() => router.replace('/(app)/logs')} />
      </Page>
    );
  }
  if (session.legacyText !== undefined) {
    return (
      <Page onClose={close}>
        <Text variant="headline" accessibilityRole="header">{state.title}</Text>
        <Surface variant="raised" style={{ padding: 18, gap: 10, marginTop: 12 }}>
          <Text>{session.legacyText}</Text>
          <Text tone="muted">This historical note is preserved in Training history. Structured set editing is unavailable for this note.</Text>
        </Surface>
      </Page>
    );
  }

  const error = session.error ?? c.localError;
  const exercises = state.exercises.map(totalOf);
  const live = reviewWorkout(state);
  const clock = (end: number) => { const seconds = elapsedSeconds(startedAt, end); return seconds === null ? null : formatClock(seconds); };
  const backToWorkout = () => { c.activity.resume(); c.setReview(false); setStage('review'); };

  if (c.review) {
    // A queued save that syncs in the background has no new log id to open, so it stays here as "saved and synced".
    if (c.submittedReview && (status === 'queued' || status === 'blocked' || (status === 'synced' && !synced && !state.isDirty && !error))) {
      const finished = state.session.finishedAt ? Date.parse(state.session.finishedAt) : NaN;
      return (
        <DesignScreen>
          <LoggerSaved status={status} dayLabel={state.title} error={error}
            summary={`${live.sets} ${live.sets === 1 ? 'set' : 'sets'}${live.volume ? ` · ${live.volume.toLocaleString('en-US')} kg volume` : ''}`}
            time={Number.isFinite(finished) ? clock(finished) : null}
            onDone={() => router.back()} onRetry={() => void c.save()} onEdit={backToWorkout} />
        </DesignScreen>
      );
    }
    if (stage === 'review' && !c.submittedReview) {
      return (
        <DesignScreen>
          <LoggerReview exercises={exercises} onBack={backToWorkout} onContinue={() => setStage('summary')}
            onJump={(position) => { backToWorkout(); setIndex(position); }} />
        </DesignScreen>
      );
    }
    const best = sessionBest(state.exercises, c.previous?.byName);
    return (
      <DesignScreen>
        <LoggerSummary firstName={profile?.full_name?.trim().split(/\s+/)[0] || null}
          elapsed={clock(state.session.finishedAt ? Date.parse(state.session.finishedAt) : Date.now())}
          sets={live.sets} volume={live.volume} best={best} incompleteSets={live.incompleteSets} excludedSets={live.excludedSets}
          effort={state.session.sessionEffort ?? null} sending={status === 'sending'} error={error}
          onEffort={(value) => edit({ type: 'SET_SESSION_EFFORT', payload: { value } })}
          onSave={() => void c.save()}
          onSkip={() => { edit({ type: 'SET_SESSION_EFFORT', payload: { value: null } }); void c.save(); }}
          onBack={backToWorkout} />
      </DesignScreen>
    );
  }

  const views: LoggerSetView[] = current ? setViews(current, history, prescription) : [];
  const currentView = views.find((view) => view.current);
  const nameOf = (view: LoggerSetView) => (view.warmup ? 'warm-up' : `set ${view.label}`);
  const goTo = (position: number) => { if (advance.current) clearTimeout(advance.current); setTiming(null); setIndex(position); };

  const afterComplete = (setId: string) => {
    setLastCompleted({ exerciseIndex: index, setId });
    const wasLast = current?.sets.every((set) => set.completed || set.id === setId);
    if (wasLast && c.nextUnfinishedIndex >= 0) {
      const next = c.nextUnfinishedIndex;
      if (advance.current) clearTimeout(advance.current);
      advance.current = setTimeout(() => setIndex(next), ADVANCE_MS);
    }
  };
  const check = (setId: string) => {
    const view = views.find((candidate) => candidate.id === setId);
    if (!view || !current) return;
    if (view.completed) {
      if (advance.current) clearTimeout(advance.current);
      c.toggleSet(setId);
      if (lastCompleted?.setId === setId) setLastCompleted(null);
      return;
    }
    if (c.completeSet(setId, view.suggestion)) afterComplete(setId);
    else setEditing({ setId, field: current.tracking === 'duration' ? 'duration' : 'reps' });
  };
  const remove = (setId: string) => {
    if (!current || current.sets.length <= 1) return;
    const position = current.sets.findIndex((set) => set.id === setId);
    if (position < 0) return;
    c.removeSet(position);
    if (lastCompleted?.setId === setId) setLastCompleted(null);
    if (timing?.setId === setId) setTiming(null);
    setRemoved({ set: current.sets[position], position, exerciseIndex: index });
    if (undo.current) clearTimeout(undo.current);
    undo.current = setTimeout(() => setRemoved(null), UNDO_MS);
  };
  const runTimer = () => {
    if (!currentView) return;
    if (!timing) { setTiming({ setId: currentView.id, startedAt: Date.now() }); return; }
    const seconds = Math.max(1, Math.round((Date.now() - timing.startedAt) / 1000));
    c.updateSet(timing.setId, 'duration', String(seconds));
    if (c.completeSet(timing.setId, {})) afterComplete(timing.setId);
    setTiming(null);
  };

  // The effort chips belong to the set just completed, wherever the view has moved since (Ruling 3).
  const rated = lastCompleted ? state.exercises[lastCompleted.exerciseIndex] : undefined;
  const ratedPosition = rated?.sets.findIndex((set) => set.id === lastCompleted?.setId) ?? -1;
  const ratedSet = ratedPosition >= 0 ? rated?.sets[ratedPosition] : undefined;
  const ratedName = rated && ratedSet ? (ratedSet.kind === 'warmup' ? 'warm-up' : `set ${rated.sets.slice(0, ratedPosition + 1).filter((set) => set.kind !== 'warmup').length}`) : '';
  const resting = timer.running || timer.paused || timer.complete;
  const dock: LoggerDockProps = {
    effort: ratedSet?.completed ? { setLabel: ratedName, value: ratedSet.effort ?? null } : null,
    rest: resting ? { clock: formatClock(timer.remaining), paused: timer.paused, ready: timer.complete, nextSet: currentView ? nameOf(currentView) : null } : null,
    undo: removed !== null,
    onEffort: (effort: SetEffort) => {
      if (!lastCompleted || ratedPosition < 0) return;
      edit({ type: 'SET_EFFORT', payload: { exerciseIndex: lastCompleted.exerciseIndex, setIndex: ratedPosition, effort: ratedSet?.effort === effort ? null : effort } });
    },
    onRestToggle: timer.toggle,
    onRestLess: () => timer.extend(-15),
    onRestMore: () => timer.extend(15),
    onRestSkip: () => { timer.skip(); setLastCompleted(null); },
    onUndo: () => {
      if (!removed) return;
      edit({ type: 'RESTORE_SET', payload: { exerciseIndex: removed.exerciseIndex, index: removed.position, set: removed.set } });
      setRemoved(null);
    },
  };
  const showDock = Boolean(dock.effort || dock.rest || dock.undo);

  const editingSet = editing && current ? current.sets.find((set) => set.id === editing.setId) : undefined;
  const editingView = editing ? views.find((view) => view.id === editing.setId) : undefined;
  const plateSet = currentView ?? views[views.length - 1];
  const plateStart = plateSet ? valueOf(current?.sets.find((set) => set.id === plateSet.id)?.weight ?? '') ?? valueOf(plateSet.suggestion.weight ?? '') ?? 20 : 20;
  const target = currentView ? valueOf(currentView.suggestion.duration ?? '') : null;
  const video = prescription?.videoLink && /^https?:\/\//i.test(prescription.videoLink) ? prescription.videoLink : null;
  const statusLine = error ? { text: error, danger: true }
    : state.isDirty && session.draftState === 'error' ? { text: 'Couldn’t save. Keep this screen open and retry.', danger: true }
      : c.localStatus ? { text: c.localStatus, danger: false }
        : status === 'queued' ? { text: 'Saved on this device. Waiting to sync.', danger: false }
          : status === 'blocked' ? { text: 'Couldn’t sync. Your work is kept on this device.', danger: true } : null;

  return (
    <>
      <DesignScreen footer={showDock ? <LoggerDock {...dock} /> : undefined} testID="logger-v2">
        <LoggerView
          title={state.title}
          elapsed={clock(now)}
          exerciseNumber={index + 1}
          exerciseCount={state.exercises.length}
          doneSets={exercises.reduce((sum, exercise) => sum + exercise.done, 0)}
          totalSets={exercises.reduce((sum, exercise) => sum + exercise.total, 0)}
          exercise={current ? {
            name: current.name, target: targetText(prescription), lastTime: lastTimeText(history), timed: current.tracking === 'duration',
            notes: Boolean(prescription?.notes), demo: video !== null,
          } : null}
          sets={views}
          status={statusLine}
          timer={current?.tracking === 'duration' && currentView ? {
            label: timing ? `Stop timer · ${formatClock((now - timing.startedAt) / 1000)}` : target ? `Start ${target} s timer` : 'Start timer',
            running: timing !== null,
          } : null}
          canPrev={index > 0}
          canNext={index < state.exercises.length - 1}
          onClose={close}
          onOverview={() => c.setOverview(true)}
          onAddExercise={() => setSheet('add')}
          onPrev={() => goTo(Math.max(0, index - 1))}
          onNext={() => goTo(Math.min(state.exercises.length - 1, index + 1))}
          onEdit={(setId, field) => setEditing({ setId, field })}
          onCheck={check}
          onAddSet={c.addSet}
          onRemoveSet={remove}
          onPlates={() => setSheet('plates')}
          onOptions={() => setSheet('options')}
          onNotes={() => setSheet('notes')}
          onDemo={() => { if (video) void Linking.openURL(video); }}
          onTimer={runTimer}
          onFinish={() => { if (advance.current) clearTimeout(advance.current); c.finish(); }}
        />
      </DesignScreen>
      <SetEditorSheet
        target={editing && editingSet && editingView ? {
          setId: editing.setId, field: editing.field, setName: editingView.warmup ? 'Warm-up' : `Set ${editingView.label}`,
          value: valueOf(editingSet[editing.field]),
          last: valueOf((editing.field === 'weight' ? editingView.suggestion.weight : editing.field === 'reps' ? editingView.suggestion.reps : editingView.suggestion.duration) ?? ''),
          canRemove: (current?.sets.length ?? 0) > 1,
        } : null}
        onUse={(value) => { if (editing) c.updateSet(editing.setId, editing.field, value === null ? '' : String(value)); setEditing(null); }}
        onBodyweight={() => { if (editing) c.updateSet(editing.setId, 'weight', ''); setEditing(null); }}
        onRemove={() => { if (editing) remove(editing.setId); setEditing(null); }}
        onClose={() => setEditing(null)}
      />
      <OverviewSheet visible={c.overview} exercises={exercises} activeIndex={index} title={state.title}
        days={(session.plan?.days ?? []).map((day) => ({ dayNumber: day.day_number, label: day.focus ? `Day ${day.day_number} — ${day.focus}` : `Day ${day.day_number}` }))}
        selectedDay={state.selectedDay} onClose={() => c.setOverview(false)} onSelect={goTo}
        onAdd={() => { c.setOverview(false); setSheet('add'); }}
        onTitle={(title) => edit({ type: 'SET_TITLE', payload: title })}
        onDay={(day) => { c.setOverview(false); c.chooseDay(day); }}
        onFinish={state.exercises.length ? () => { c.setOverview(false); c.finish(); } : null} />
      <AddExerciseSheet visible={sheet === 'add'} name={c.newExercise} suggestions={c.exerciseSuggestions.filter((name) => !state.exercises.some((exercise) => normalizeExerciseName(exercise.name) === normalizeExerciseName(name)))}
        onName={c.setNewExercise} onAdd={(name) => { c.addExercise(name); setSheet(null); }} onClose={() => setSheet(null)} />
      <NotesSheet notes={sheet === 'notes' ? prescription?.notes ?? null : null} onClose={() => setSheet(null)} />
      <PlatesSheet visible={sheet === 'plates'} initialKg={plateStart} onClose={() => setSheet(null)}
        onUse={(kg) => { if (plateSet) c.updateSet(plateSet.id, 'weight', String(kg)); setSheet(null); }} />
      <OptionsSheet visible={sheet === 'options'} autoStart={c.rest.preference.autoStart} restError={c.rest.error}
        canReplace={(prescription?.substitutions.length ?? 0) > 0}
        onAutoStart={(autoStart) => void c.rest.change({ ...c.rest.preference, autoStart })}
        onReplace={() => setSheet('replace')} onClose={() => setSheet(null)} />
      <ReplaceSheet visible={sheet === 'replace'} options={prescription?.substitutions ?? []} onChoose={c.substitute} onClose={() => setSheet(null)} />
    </>
  );
}

/** The best completed set of the session, by the same rule as the row tag (Ruling 5), with the gain over last time. */
function sessionBest(exercises: WorkoutExercise[], byName: Record<string, HistoricalExercise[]> | undefined) {
  for (const exercise of exercises) {
    const history = byName?.[normalizeExerciseName(exercise.name)];
    const bests = setViews(exercise, history, undefined).filter((view) => view.best);
    const view = bests[bests.length - 1];
    const set = view && exercise.sets.find((candidate) => candidate.id === view.id);
    if (!set) continue;
    const lastTop = Math.max(...(history?.[0]?.sets.filter((old) => old.completed && old.kind !== 'warmup').map((old) => Number(old.weight) || 0) ?? [0]));
    const gain = exercise.tracking !== 'duration' && Number(set.weight) > lastTop && lastTop > 0 ? Number(set.weight) - lastTop : 0;
    return { name: exercise.name, detail: setDetail(exercise, set), gain: gain ? `${gain} kg above your last session.` : null };
  }
  return null;
}

function RecoveryBody({ recovery, sending, error, onRetry, onReload }: {
  recovery: NonNullable<ReturnType<typeof useLoggerController>['session']['recovery']>;
  sending: boolean; error: string | null; onRetry: (logId: string) => void; onReload: () => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const { targets, versions, canRetry } = recovery;
  const chosen = targets.some((row) => row.id === selected) ? selected : targets.length === 1 ? targets[0].id : null;
  return (
    <View style={{ gap: 12 }}>
      {versions.map((version, position) => {
        const content = parseWorkoutContent(version.content);
        return (
          <Surface key={version.id} variant="raised" style={{ padding: 16, gap: 4 }}>
            <Text tone="muted">{position === 0 ? 'Earlier saved version' : 'Later saved version'}</Text>
            <Text variant="section">{version.title || 'Untitled workout'}</Text>
            <Text tone="muted">{content.kind === 'text' ? content.text : content.exercises.map((exercise) => exercise.name).join(', ') || 'No exercises recorded'}</Text>
          </Surface>
        );
      })}
      {targets.length === 1 ? <Text>{`Workout: ${targets[0].title || 'Saved workout'}`}</Text>
        : targets.map((row) => <PillButton key={row.id} variant="secondary" disabled={sending} label={`${chosen === row.id ? 'Selected: ' : ''}${row.title || 'Saved workout'}`} onPress={() => setSelected(row.id)} />)}
      {!canRetry ? <Text tone="muted">Reconnect and reload to verify the saved workout before retrying.</Text> : null}
      {error ? <Text tone="danger" accessibilityLiveRegion="polite">{error}</Text> : null}
      <PillButton label={sending ? 'Retrying…' : 'Retry saved versions'} disabled={!canRetry || !chosen || sending} onPress={() => { if (chosen) onRetry(chosen); }} />
      <PillButton label="Reload saved versions" variant="secondary" disabled={sending} onPress={onReload} />
    </View>
  );
}

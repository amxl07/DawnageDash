import NetInfo from '@react-native-community/netinfo';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigation } from 'expo-router';
import { usePreventRemove, type NavigationAction } from 'expo-router/react-navigation';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, Keyboard } from 'react-native';

import { useRestPreference } from './useRestPreference';
import { useRestTimerActions } from '@/components/logger/useRestTimer';
import { useWorkoutActivity } from '@/features/native-surfaces/hooks';
import { workoutIsLive } from '@/features/native-surfaces/model';
import { historyFromLastSets } from '@/features/offline/pack-model';
import { useLastSets } from '@/hooks/usePackData';
import type { PlanExercise } from '@/hooks/usePlans';
import { rereadAfterWorkout } from '@/lib/after-workout';
import { localDateString } from '@/lib/dates';
import { flushOutbox } from '@/lib/outbox';
import { supabase } from '@/lib/supabase';
import { useWorkoutSession } from './useWorkoutSession';
import { reviewWorkout } from './workout-review';
import { createDraftExerciseFromPlan, type WorkoutSet, type WorkoutSetField } from './workoutReducer';
import { buildExerciseHistory, collectPlanExerciseNames, normalizeExerciseName, type SetSuggestionValues } from './workoutSuggestions';

function findPrescription(exercises: PlanExercise[], name: string): PlanExercise | undefined {
  for (const exercise of exercises) {
    if (normalizeExerciseName(exercise.name) === normalizeExerciseName(name)) return exercise;
    const match = findPrescription(exercise.substitutions, name); if (match) return match;
  }
}

const unfinished = (exercise: { sets: { completed: boolean }[] }) =>
  exercise.sets.length === 0 || exercise.sets.some((set) => !set.completed);

function findNextUnfinishedExerciseIndex(exercises: { sets: { completed: boolean }[] }[], currentIndex: number) {
  for (let index = currentIndex + 1; index < exercises.length; index += 1) {
    if (unfinished(exercises[index])) return index;
  }
  for (let index = 0; index < currentIndex; index += 1) {
    if (unfinished(exercises[index])) return index;
  }
  return -1;
}

export type LoggerScope = { userId: string; date: string; logId: string | null; outboxId?: string; initialDay?: number };

/**
 * Everything the workout logger does, shared by the v1 and v2 views (Phase 4c): the session, the exercise in
 * view, "Last time", the leave and day-replace dialogs, rest auto-start, review and save. Views only lay it out.
 */
export function useLoggerController({ userId, date, logId, outboxId, initialDay }: LoggerScope) {
  const navigation = useNavigation();
  const queryClient = useQueryClient();
  const session = useWorkoutSession({ userId, date, logId }, { initialDay, outboxId });
  const { state, edit } = session;
  const restActions = useRestTimerActions();
  const rest = useRestPreference(userId);
  const [index, setIndex] = useState(0);
  const activity = useWorkoutActivity({ userId, date, exerciseIndex: index, exercises: state.exercises, eligible: workoutIsLive({ date, today: localDateString(), ready: session.entry.kind === 'ready' && !session.recovery, existingLogId: state.existingLogId, outboxId, delivery: session.deliveryState, source: session.entry.kind === 'ready' ? session.entry.source : null }) });
  const [newExercise, setNewExercise] = useState('');
  const [overview, setOverview] = useState(false);
  const [sessionDetails, setSessionDetails] = useState(false);
  const [review, setReview] = useState(false);
  const [submittedReview, setSubmittedReview] = useState(false);
  const [receiptRevision, setReceiptRevision] = useState(0);
  const [result, setResult] = useState(() => reviewWorkout(state));
  const [allowExit, setAllowExit] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const pendingNavigation = useRef<NavigationAction | null>(null);
  const showingExit = useRef(false);
  const { data: fullPrevious } = useQuery({
    queryKey: ['previousWorkoutData', userId, date],
    queryFn: async () => {
      const { data, error } = await supabase.from('workout_logs').select('date, content').eq('user_id', userId).lt('date', date).order('date', { ascending: false }).limit(10);
      if (error) throw error;
      return buildExerciseHistory(data ?? []);
    }, retry: false,
  });
  // Without signal, "Last time" comes from the gym-ready pack's last set per plan exercise.
  const { data: lastSets } = useLastSets();
  const previous = fullPrevious ?? (lastSets ? historyFromLastSets(lastSets) : undefined);

  useEffect(() => {
    let active = true;
    const unsubscribe = NetInfo.addEventListener((connection) => {
      if (!connection.isConnected) return;
      void flushOutbox(userId).then((count) => {
        if (active && count > 0) rereadAfterWorkout(queryClient, userId, true);
      }).catch(() => {});
    });
    return () => { active = false; unsubscribe(); };
  }, [userId, queryClient]);
  const current = state.exercises[Math.min(index, Math.max(0, state.exercises.length - 1))];
  const day = session.plan?.days.find((entry) => entry.day_number === state.selectedDay);
  const prescription = current ? findPrescription(day?.exercises ?? [], current.name) : undefined;
  const history = current ? previous?.byName[normalizeExerciseName(current.name)] : undefined;
  const exerciseSuggestions = [...collectPlanExerciseNames(session.plan?.days ?? []), ...(previous?.names ?? [])];
  const localStatus = state.isDirty && session.draftState !== 'error'
    ? session.draftState === 'writing' ? 'Saving on this device…'
      : session.draftState === 'saved' ? 'Draft saved on this device.' : 'Unsaved local changes'
    : null;
  const currentName = current?.name;
  useEffect(() => { if (currentName) AccessibilityInfo.announceForAccessibility(`Exercise ${index + 1} of ${state.exercises.length}: ${currentName}`); }, [currentName, index, state.exercises.length]);

  const leave = (action: NavigationAction) => { pendingNavigation.current = action; setAllowExit(true); };
  useEffect(() => { if (allowExit && pendingNavigation.current) navigation.dispatch(pendingNavigation.current); }, [allowExit, navigation]);
  usePreventRemove(!allowExit && (state.isDirty || Boolean(newExercise.trim()) || session.deliveryState === 'sending'), ({ data }) => {
    if (showingExit.current) return;
    showingExit.current = true;
    Alert.alert('Leave this workout?', 'Save your local changes to continue later, or discard only these local changes. Saved workouts stay in your history.', [
      { text: 'Keep editing', style: 'cancel', onPress: () => { showingExit.current = false; } },
      { text: 'Discard local changes', style: 'destructive', onPress: async () => {
        showingExit.current = false;
        if (session.deliveryState === 'sending') { setLocalError('Wait for the current save before discarding local changes.'); return; }
        if (await session.discardDraft()) { activity.end(); restActions.reset(); leave(data.action); }
      } },
      { text: 'Save draft & exit', onPress: async () => {
        showingExit.current = false;
        if (newExercise.trim()) { edit({ type: 'ADD_EXERCISE', payload: { name: newExercise.trim() } }); setNewExercise(''); }
        if (await session.flushDraft()) leave(data.action);
      } },
    ], { cancelable: true, onDismiss: () => { showingExit.current = false; } });
  });

  const addExercise = (suggestedName?: string) => {
    const name = suggestedName?.trim() || newExercise.trim();
    if (!name) return;
    edit({ type: 'ADD_EXERCISE', payload: { name } }); setNewExercise(''); setIndex(state.exercises.length); setOverview(false); Keyboard.dismiss();
  };
  const chooseDay = (dayNumber: number) => {
    const next = session.plan?.days.find((entry) => entry.day_number === dayNumber); if (!next || dayNumber === state.selectedDay) return;
    Alert.alert('Replace this session’s exercises?', 'Keep this draft to continue it later, or deliberately discard local entries and use this day. The saved server record is not deleted.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Keep current draft', onPress: () => { void session.flushDraft(); } },
      { text: 'Replace local entries', style: 'destructive', onPress: async () => {
        if (!(await session.discardDraft())) return;
        activity.replace(); restActions.reset();
        edit({ type: 'LOAD_DEFAULT_PLAN', payload: { day: next.day_number, title: next.focus ? `Day ${next.day_number} — ${next.focus}` : `Day ${next.day_number}`, exercises: next.exercises.map(createDraftExerciseFromPlan) } }); setIndex(0); setSessionDetails(false);
      } },
    ]);
  };
  const finish = () => { activity.end(); restActions.reset(); Keyboard.dismiss(); setResult(reviewWorkout(state)); setSubmittedReview(false); setReview(true); };
  const nextUnfinishedIndex = current ? findNextUnfinishedExerciseIndex(state.exercises, index) : -1;
  const continueLabel = nextUnfinishedIndex >= 0 ? `Continue to ${state.exercises[nextUnfinishedIndex].name}` : 'Review workout';
  const continueWorkout = () => {
    Keyboard.dismiss();
    if (nextUnfinishedIndex >= 0) setIndex(nextUnfinishedIndex);
    else finish();
  };
  const save = async () => {
    activity.end(); restActions.reset();
    setSubmittedReview(true);
    setResult(reviewWorkout(state));
    setReceiptRevision((revision) => revision + 1);
    return session.save();
  };
  const status = session.deliveryState;


  const positionOf = (setId: string) => current ? current.sets.findIndex((set) => set.id === setId) : -1;
  const updateSet = (setId: string, field: WorkoutSetField, value: string) => {
    const position = positionOf(setId);
    if (position >= 0) edit({ type: 'UPDATE_SET', payload: { exerciseIndex: index, setIndex: position, field, value } });
  };
  const completeSet = (setId: string, suggestion: SetSuggestionValues) => {
    const position = positionOf(setId);
    if (position < 0) return false;
    const accepted = edit({ type: 'COMPLETE_SET', payload: { exerciseIndex: index, setIndex: position, suggestion, at: new Date().toISOString() } });
    if (!accepted) return false;
    Keyboard.dismiss();
    const seconds = prescription?.restSeconds ?? rest.preference.seconds;
    if (rest.preference.autoStart && seconds && seconds > 0) restActions.start(seconds, { haptic: false });
    return true;
  };
  const toggleSet = (setId: string) => {
    const position = positionOf(setId);
    if (position < 0) return;
    edit({ type: 'TOGGLE_SET', payload: { exerciseIndex: index, setIndex: position, at: new Date().toISOString() } });
    Keyboard.dismiss();
  };
  const addSet = () => edit({ type: 'ADD_SET', payload: { exerciseIndex: index } });
  const removeSet = (position: number) => edit({ type: 'REMOVE_SET', payload: { exerciseIndex: index, setIndex: position } });
  const restoreSet = (set: WorkoutSet, position: number) => edit({ type: 'RESTORE_SET', payload: { exerciseIndex: index, index: position, set } });
  const substitute = (replacement: PlanExercise) => {
    if (!current) return;
    Alert.alert(`Use ${replacement.name}?`, `Replace entered sets for ${current.name} in this session?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Replace exercise', style: 'destructive', onPress: () => edit({ type: 'REPLACE_EXERCISE', payload: { exerciseIndex: index, exercise: createDraftExerciseFromPlan(replacement, index) } }) },
    ]);
  };

  return {
    session, state, edit, status, restActions, rest, activity, day, previous,
    index, setIndex, current, prescription, history, exerciseSuggestions, localStatus, localError,
    newExercise, setNewExercise, overview, setOverview, sessionDetails, setSessionDetails,
    review, setReview, submittedReview, receiptRevision, result,
    addExercise, chooseDay, finish, continueLabel, continueWorkout, nextUnfinishedIndex, save,
    updateSet, completeSet, toggleSet, addSet, removeSet, restoreSet, substitute,
  };
}

export type LoggerController = ReturnType<typeof useLoggerController>;

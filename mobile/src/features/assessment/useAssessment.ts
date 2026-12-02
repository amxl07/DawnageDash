import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation, usePreventRemove } from 'expo-router/react-navigation';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AccessibilityInfo, findNodeHandle, Platform, type ScrollView, type View } from 'react-native';

import { useAuth } from '@/contexts/AuthContext';
import { saveAssessment } from '../../../../shared/assessment-save';
import { questionnaireSections, parseAnswers, parseCompletedSections, changedAnswers, missingRequired, validCompletedSections, suggestProfileAnswers, type Answers } from '@/lib/questionnaire-data';
import { supabase } from '@/lib/supabase';
import { useMotion } from '@/theme';

export type AssessmentExitGuard = (exit: () => void) => void;
type FocusTarget = View & { focus?: () => void };

export function focusAssessmentTitle(target: FocusTarget | null) {
  if (!target) return;
  if (Platform.OS === 'web') {
    if (typeof target.focus === 'function') target.focus();
    return;
  }
  try {
    const handle = findNodeHandle(target);
    if (handle !== null) AccessibilityInfo.setAccessibilityFocus(handle);
  } catch {
    // The section may be replaced while a save or exit decision resolves.
  }
}

/**
 * The coaching assessment's load, answers, section saves and exit guard, shared by the v1 wizard and the
 * v2 screens (Phase 5c). Saves are additive patches against the last acknowledged answers.
 */
export function useAssessment({ onGuardChange }: { onGuardChange?: (guard: AssessmentExitGuard | null) => void } = {}) {
  const { user } = useAuth();
  const navigation = useNavigation();
  const cache = useQueryClient();
  const motion = useMotion();
  const scrollRef = useRef<ScrollView>(null);
  const sectionTitleRef = useRef<View>(null);

  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Answers>({});
  const [completed, setCompleted] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showSummary, setShowSummary] = useState(false);
  const [overview, setOverview] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [pendingExit, setPendingExit] = useState<(() => void) | null>(null);
  const acknowledged = useRef<Answers>({});
  const identity = useRef(user?.id);
  identity.current = user?.id;
  const loadGeneration = useRef(0);
  const saveLock = useRef(false);
  const positionWrites = useRef<Promise<void>>(Promise.resolve());

  const rememberSection = (target: number, userId: string) => {
    const write = positionWrites.current.catch(() => {}).then(() => AsyncStorage.setItem('assessment-section:' + userId, questionnaireSections[target].id));
    positionWrites.current = write;
    return write;
  };
  const showSection = (target: number) => {
    if (!user?.id) return;
    const userId = user.id;
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    setIndex(target);
    void rememberSection(target, userId).catch(() => {
      if (identity.current === userId) setSaveError('Your section position couldn’t be saved on this device. Your saved answers are safe.');
    });
  };

  const section = questionnaireSections[index];
  const total = questionnaireSections.length;

  useLayoutEffect(() => {
    if (loading || loadError || showSummary) return;
    focusAssessmentTitle(sectionTitleRef.current as FocusTarget | null);
  }, [index, loadError, loading, showSummary]);

  const load = useCallback(async () => {
    if (!user?.id) return;
    const userId = user.id;
    const generation = ++loadGeneration.current;
    setLoading(true);
    setShowSummary(false); setSaving(false); saveLock.current = false; setPendingExit(null); setOverview(false); setErrors({}); setSaveError(null); setDirty(false);
    setLoadError(false);
    try {
      const { data, error } = await supabase
        .from('onboarding_questionnaire')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle();
      if (error) throw error;
      if (identity.current !== userId || generation !== loadGeneration.current) return;
      const { data: profile, error: profileError } = await supabase.from('users').select('full_name, phone_number, profile_data').eq('id', userId).maybeSingle();
      if (identity.current !== userId || generation !== loadGeneration.current) return;
      if (profileError) throw profileError;
      const position = await AsyncStorage.getItem('assessment-section:' + userId).catch(() => null);
      if (identity.current !== userId || generation !== loadGeneration.current) return;
      const remembered = questionnaireSections.findIndex((entry) => entry.id === position);

      if (data) {
        const parsedAnswers = parseAnswers(data.answers);
        const parsedCompleted = parseCompletedSections(data.completed_sections);
        setAnswers(suggestProfileAnswers(parsedAnswers, profile));
        acknowledged.current = parsedAnswers;
        setDirty(false);
        setCompleted(parsedCompleted);
        if (validCompletedSections(parsedAnswers, parsedCompleted, questionnaireSections).length === total) {
          setShowSummary(true);
        } else {
          // Resume at the first section they haven't finished.
          const firstIncomplete = questionnaireSections.findIndex(
            (s) => !parsedCompleted.includes(s.id),
          );
          setIndex(remembered >= 0 ? remembered : firstIncomplete === -1 ? 0 : firstIncomplete);
        }
      } else {
        setAnswers(suggestProfileAnswers({}, profile)); acknowledged.current = {}; setCompleted([]); setIndex(remembered >= 0 ? remembered : 0); setShowSummary(false); setDirty(false);
      }
    } catch {
      if (identity.current === userId && generation === loadGeneration.current) setLoadError(true);
    } finally {
      if (identity.current === userId && generation === loadGeneration.current) setLoading(false);
    }
  }, [user?.id, total]);

  useEffect(() => {
    void load();
    return () => { loadGeneration.current += 1; };
  }, [load]);

  const persist = useCallback(async (patch: Answers, history: string[], active: () => boolean) => {
    if (!user?.id) throw new Error('Sign in to save.');
    return saveAssessment(supabase, user.id, patch, history, active, { sections: questionnaireSections });
  }, [user?.id]);

  const save = async (advance: boolean): Promise<boolean> => {
    if (saveLock.current || !user?.id) return false;
    if (advance) {
      const missing = missingRequired(section, answers);
      if (missing.length) {
        setErrors(Object.fromEntries(missing.map((q) => [q.id, 'This question is required.'])));
        scrollRef.current?.scrollTo({ y: 0, animated: motion.enabled });
        AccessibilityInfo.announceForAccessibility(
          `${missing.length} required question${missing.length > 1 ? 's' : ''} still need an answer.`,
        );
        return false;
      }
    }
    setErrors({});
    saveLock.current = true;
    setSaving(true);
    setSaveError(null);
    const userId = user.id;
    const generation = loadGeneration.current;
    try {
      const nextCompleted = advance
        ? Array.from(new Set([...completed, section.id]))
        : completed;
      const answerPatch = changedAnswers(acknowledged.current, answers);
      const active = () => identity.current === userId && generation === loadGeneration.current;
      const persisted = await persist(answerPatch, nextCompleted, active);
      if (identity.current !== userId) return false;
      if (persisted) {
        setAnswers(persisted.answers);
        setCompleted(persisted.completed);
        acknowledged.current = persisted.answers;
        setDirty(false);
        void cache.invalidateQueries({ queryKey: ['homeAssessment', userId] });
      }
      const nextIndex = advance && index < total - 1 ? index + 1 : index;
      try { await rememberSection(nextIndex, userId); }
      catch { if (identity.current === userId && generation === loadGeneration.current) setSaveError('Answers saved. Your section position couldn’t be saved on this device.'); }
      if (identity.current !== userId || generation !== loadGeneration.current) return false;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

      if (!advance) {
        AccessibilityInfo.announceForAccessibility('Draft saved.');
      } else if (index < total - 1) {
        scrollRef.current?.scrollTo({ y: 0, animated: false });
        setIndex(index + 1);
      } else {
        setShowSummary(persisted?.status === 'completed');
        if (persisted?.status !== 'completed') setSaveError('Draft saved. Complete the remaining required sections before finishing.');
      }
      return true;
    } catch {
      if (identity.current === userId && generation === loadGeneration.current) setSaveError("Couldn't save your answers. They are still here. Check your connection and try again.");
      return false;
    } finally {
      if (identity.current === userId && generation === loadGeneration.current) { saveLock.current = false; setSaving(false); }
    }
  };

  const requestExit = useCallback<AssessmentExitGuard>((exit) => {
    if (saveLock.current) return;
    if (!dirty) exit();
    else setPendingExit(() => exit);
  }, [dirty]);
  useEffect(() => { onGuardChange?.(requestExit); return () => onGuardChange?.(null); }, [onGuardChange, requestExit]);
  usePreventRemove(dirty, ({ data }) => requestExit(() => navigation.dispatch(data.action)));
  useEffect(() => {
    if (!dirty && pendingExit) { setPendingExit(null); pendingExit(); }
  }, [dirty, pendingExit]);

  const setAnswer = (id: string, value: unknown) => {
    if (saveLock.current) return;
    setAnswers((prev) => ({ ...prev, [id]: value }));
    setDirty(true);
    setErrors((prev) => ({ ...prev, [id]: '' }));
  };
  /** The leave sheet's "Discard changes": back to the last saved answers, then the pending exit runs. */
  const discard = () => { setAnswers(acknowledged.current); setDirty(false); setSaveError(null); };

  return {
    scrollRef, sectionTitleRef, index, section, total, answers, saved: acknowledged.current, completed, loading, loadError, saving, saveError, errors,
    showSummary, setShowSummary, overview, setOverview, dirty, pendingExit, setPendingExit,
    load, save, requestExit, showSection, setAnswer, discard,
  };
}

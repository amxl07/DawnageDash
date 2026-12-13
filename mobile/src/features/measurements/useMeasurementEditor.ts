import * as Haptics from '@/lib/haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { useMeasurementMutation } from '@/hooks/useMeasurements';
import { localDateString } from '@/lib/dates';
import {
  EMPTY_MEASUREMENT_DRAFT,
  parseMeasurementDraft,
  validateMeasurementValue,
  type MeasurementDraft,
  type MeasurementErrors,
  type MeasurementField,
} from '@/lib/measurement-validation';
import { num, type BodyMeasurement } from '@/types/db';

export type MeasurementEditorInput = {
  visible: boolean;
  /** Row being edited; null = new entry for today. */
  editing: BodyMeasurement | null;
  /** Most recent entry, used to prefill so the user edits deltas. */
  previous: BodyMeasurement | null;
  onSaved: (payoff: string) => void;
  onClose: () => void;
};

/**
 * The measurement sheet's state and save, shared by the v1 and v2 sheets (Phase 5a): one opened entry at a time,
 * so background refetches never replace what is being edited; an edit during a save is reported, not lost.
 */
export function useMeasurementEditor({ visible, editing, previous, onSaved, onClose }: MeasurementEditorInput) {
  const mutation = useMeasurementMutation();
  const [draft, setDraft] = useState<MeasurementDraft>(EMPTY_MEASUREMENT_DRAFT);
  const [errors, setErrors] = useState<MeasurementErrors>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const draftRef = useRef(draft);
  const inFlightRef = useRef(false);
  const [date, setDate] = useState(localDateString);
  const [comparison, setComparison] = useState<BodyMeasurement | null>(null);
  const openSession = useRef<{ key: string; revision: number; saving: boolean } | null>(null);

  useEffect(() => () => { openSession.current = null; }, []);

  useEffect(() => {
    if (!visible) {
      openSession.current = null;
      return;
    }
    const key = editing?.id ?? 'new';
    // Background refetches may replace either row object while this form is open.
    // Initialize once per opened entry, including its date and comparison value.
    if (openSession.current?.key === key) return;
    openSession.current = { key, revision: 0, saving: false };
    setDate(editing?.date ?? localDateString());
    setComparison(previous);
    const source = editing ?? previous;
    const initialDraft = source ? {
      chest: source.chest ? String(num(source.chest)) : '',
      waist: source.waist ? String(num(source.waist)) : '',
      hips: source.hips ? String(num(source.hips)) : '',
      thighs: source.thighs ? String(num(source.thighs)) : '',
      arms: source.arms ? String(num(source.arms)) : '',
    } : EMPTY_MEASUREMENT_DRAFT;
    draftRef.current = initialDraft;
    setDraft(initialDraft);
    setErrors({});
    setSaveError(null);
  }, [visible, editing, previous]);

  const setField = (key: MeasurementField, value: string) => {
    const session = openSession.current;
    if (!session) return;
    session.revision += 1;
    draftRef.current = { ...draftRef.current, [key]: value };
    setDraft(draftRef.current);
    setErrors((current) => ({ ...current, [key]: undefined }));
    setSaveError(null);
  };
  const checkField = (key: MeasurementField) => setErrors((current) => ({ ...current, [key]: validateMeasurementValue(draftRef.current[key]) }));

  const save = async () => {
    const savingSession = openSession.current;
    if (!visible || !savingSession || savingSession.saving || inFlightRef.current) return;
    const { values, errors: next } = parseMeasurementDraft(draftRef.current);
    setErrors(next);
    if (Object.keys(next).length) return;

    setSaveError(null);
    savingSession.saving = true;
    inFlightRef.current = true;
    const savedRevision = savingSession.revision;
    try {
      await mutation.mutateAsync({ date, ...values });
      if (openSession.current !== savingSession) return;
      if (savingSession.revision !== savedRevision) {
        setSaveError('Earlier values saved. Your latest changes still need saving.');
        return;
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

      // Delta payoff against the previous entry.
      let payoff = 'Measurements saved.';
      if (comparison && num(comparison.waist) > 0 && values.waist !== null) {
        const delta = num(comparison.waist) - values.waist;
        if (Math.abs(delta) >= 0.1) {
          payoff = `Waist ${delta > 0 ? '−' : '+'}${Math.abs(delta).toFixed(1)} cm since last time`;
        }
      }
      AccessibilityInfo.announceForAccessibility(payoff);
      onSaved(payoff);
      onClose();
    } catch {
      if (openSession.current !== savingSession) return;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setSaveError("Couldn't save. Check your connection and try again.");
    } finally {
      savingSession.saving = false;
      inFlightRef.current = false;
    }
  };

  const hintFor = useMemo(
    () => (key: MeasurementField) => {
      if (!comparison || editing) return undefined;
      const value = num(comparison[key]);
      return value > 0 ? `last: ${value} cm` : undefined;
    },
    [comparison, editing],
  );

  return { date, draft, errors, saveError, saving: mutation.isPending, comparison, hintFor, setField, checkField, save };
}

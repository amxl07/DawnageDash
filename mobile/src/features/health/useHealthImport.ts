import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState } from 'react-native';

import type { CheckInEditor } from '@/features/checkin/useCheckInEditor';
import { useNumericCommits } from '@/features/checkin/components/NumericCommitProvider';
import { currentTimezone, sameReviewScope, type HealthReviewScope } from './health-model';
import { createHealthReview, type HealthReviewState } from './health-review';
import { readHealthDay } from './health-service';

export type HealthImportProps = { editor: CheckInEditor; accountId: string; beforeOpen: () => boolean; onApplied: () => void; disabled?: boolean };

/**
 * The health review for one account and date, shared by the v1 and v2 check-ins (Phase 7). It reads,
 * shows and applies only the values the user selects; it never persists or submits native data.
 */
export function useHealthImport({ editor, accountId, beforeOpen, onApplied, disabled = false }: HealthImportProps) {
  const commits = useNumericCommits();
  const live = useRef({ editor, accountId, beforeOpen, onApplied, disabled });
  live.current = { editor, accountId, beforeOpen, onApplied, disabled };
  const mounted = useRef(true);
  const [state, setState] = useState<HealthReviewState>({ stage: 'closed', scope: null, result: null, selected: [], error: null });
  const [review] = useState(() => {
    const capture = (): HealthReviewScope | null => {
      const current = live.current;
      if (!mounted.current || current.disabled || current.editor.loadState !== 'ready' || current.editor.isSubmitting || commits?.hasPending()) return null;
      return { identity: current.editor.getSnapshot, accountId: current.accountId, date: current.editor.date, timezone: currentTimezone(), revision: current.editor.getRevision(), form: current.editor.getSnapshot() };
    };
    return createHealthReview({
      capture,
      flush: () => live.current.beforeOpen(),
      read: readHealthDay,
      onChange: next => { if (mounted.current) setState(next); },
      apply: (expected, values) => {
        let applied = false;
        live.current.editor.updateForm(previous => {
          // updateForm invokes this synchronously against the current editor scope.
          if (!sameReviewScope(expected, capture())) return previous;
          applied = true;
          return { ...previous, ...values };
        });
        if (applied) {
          live.current.onApplied();
          AccessibilityInfo.announceForAccessibility('Selected health values added. Review and complete your check-in before submitting.');
        }
        return applied;
      },
    });
  });
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; review.close(); };
  }, [review]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', next => {
      const scope = review.getState().scope;
      if (next === 'active' && scope && scope.timezone !== currentTimezone()) review.close();
    });
    return () => subscription.remove();
  }, [review]);
  return { state, review };
}
